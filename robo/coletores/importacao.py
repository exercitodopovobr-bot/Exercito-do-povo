"""Importação de cada robô de esfera para a API do app (endpoints admin).

Endpoints existentes no worker (cloudflare/worker.js, lidos só para
compatibilidade — este módulo não muda o worker):
- POST /api/admin/pautas       {pautas: [1..500]}    header x-admin-secret
  cada pauta: id_oficial, esfera, titulo, fonte, data_fonte obrigatórios;
  uf obrigatória na estadual; uf+municipio na municipal; texto, prazo,
  tema, fonte_url (https), data_prevista, situacao (enum), ativa opcionais.
  Upsert por esfera+id_oficial (votos nunca são apagados).
- POST /api/admin/observatorio {contratos: [1..500]} header x-admin-secret
  cada contrato: uf, municipio, objeto, valor, fonte, data_fonte
  obrigatórios; chave_externa, orgao, unidade, categoria, area,
  fornecedor, data_contrato e fonte_url (https) opcionais (unidade/
  categoria/area alimentam o filtro por áreas da tela; sem a migração
  de áreas no banco, o worker guarda a unidade junto do órgão e
  classifica na leitura). Upsert por chave_externa.

- POST /api/admin/dados        {itens: [{chave, conteudo}]} idem
  agregados públicos da tela Dinheiro, das fichas dos políticos
  exibidos e dos votos nominais estadual/municipal (chaves
  "emendas", "empresas", "fichas", "votos-estadual" e
  "votos-municipal"), só com dado coletado e fonte/data dentro do
  conteúdo. Sem migração: dados_publicos já existe.

A explicação em linguagem simples da pauta viaja dentro do campo
texto já existente, com o marcador EDP_EXPLICACAO_V1: + JSON
(explicação + ementa oficial completa); o worker separa e devolve
explicacao/codigo_oficial/autor. Título importado é o título comum;
o código oficial vai dentro da explicação.

Quem importa o quê:
- robô federal   -> pautas federais + agregados da tela Dinheiro
- robô estadual  -> pautas estaduais (uf da Assembleia cadastrada)
                    + votos nominais dos deputados estaduais
- robô municipal -> pautas municipais + votos nominais dos vereadores
                    + contratos do Observatório
  (licitação do Observatório NÃO entra: o endpoint é de contratos e
  valor de licitação é estimado — fica só no resumo-municipal.json)

Regras: lote vazio não é enviado (o endpoint exige 1..500); item sem os
campos obrigatórios é pulado e contado, nunca completado por chute;
situacao só vai se a fonte deu um valor do enum do worker (senão o
worker assume "aberta"); segredo só no header, nunca em log/erro.
Configuração por ambiente: EXERCITO_API_BASE_URL e ADMIN_SECRET
(no GitHub Actions, ADMIN_SECRET vem de secrets.ADMIN_SECRET).
"""

from __future__ import annotations

import json
import re
import urllib.error
import urllib.request

from .base import USER_AGENT, Banco, numero_br
from .esferas import UFS_BRASIL, municipios_cadastrados, status_assembleias
from .pautas import gerar_pautas
from .fichas import agregar_fichas
from .observatorio import AREA_ROTULOS, classificar_area
from .resumo import _emendas_agregadas, _empresas_ranking
from .votos_politicos import agregar_votos_estadual, agregar_votos_municipal

TAMANHO_LOTE = 100  # endpoint aceita até 500; 100 mantém o corpo < 1 MB
SITUACOES = {"aberta", "encerrada", "adiada", "aprovada", "rejeitada",
             "arquivada"}
_ISO_DATA = re.compile(r"^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}.*)?$")


class ErroImportacao(Exception):
    """A importação para a API falhou (status/corpo registrados, sem segredo)."""


def _texto(valor, limite):
    texto = str(valor or "").strip()
    return texto[:limite] if texto else None


def _https(valor):
    texto = str(valor or "").strip()
    return texto[:500] if texto.startswith("https://") else None


def _uf_da_pauta(pauta, env):
    """UF da pauta estadual/municipal a partir da configuração cadastrada
    (local da pauta = estado ou município). Sem cadastro que confira,
    devolve None e a pauta é pulada — nunca chuta UF."""
    local = pauta.get("local")
    if pauta.get("esfera") == "estadual":
        for uf, fonte in status_assembleias(env).items():
            if fonte.get("estado") == local and fonte.get("coletor"):
                return uf
        for uf, estado in UFS_BRASIL.items():
            if estado == local:
                return uf
        return None
    if pauta.get("esfera") == "municipal":
        for config in municipios_cadastrados(env):
            if config["municipio"] == local and config.get("uf"):
                return config["uf"]
        return None
    return None


MARCADOR_EXPLICACAO = "EDP_EXPLICACAO_V1:"


def _situacao_importacao(pauta):
    """Enum do worker a partir do que a fonte disse. Resultado oficial
    manda; arquivada/encerrada só quando a fonte diz; em tramitação
    confirmado = aberta. Sem sinal, devolve None e o worker assume
    aberta (comportamento anterior, nunca fecha pauta por chute)."""
    resultado = str(pauta.get("resultadoOficial") or "").strip().lower()
    if resultado.startswith("aprovad"):
        return "aprovada"
    if resultado.startswith("rejeitad"):
        return "rejeitada"
    oficial = str(pauta.get("situacaoOficial") or pauta.get("situacao")
                  or "").strip().lower()
    if oficial in SITUACOES:
        return oficial
    if "arquiv" in oficial:
        return "arquivada"
    if "rejeit" in oficial:
        return "rejeitada"
    if "aprov" in oficial or "sancion" in oficial or "promulg" in oficial:
        return "aprovada"
    if "adiad" in oficial:
        return "adiada"
    if "encerr" in oficial or "conclu" in oficial:
        return "encerrada"
    if pauta.get("emTramitacao") is True or "tramit" in oficial:
        return "aberta"
    if pauta.get("emTramitacao") is False:
        return "encerrada"
    return None


def _texto_pauta(pauta):
    """Texto importado: explicação estruturada + ementa oficial.

    O campo texto do worker aceita até 4.000 caracteres; a ementa é
    cortada por último e o corte fica dito dentro da explicação —
    nunca some em silêncio."""
    explicacao = pauta.get("explicacao")
    ementa = str(pauta.get("ementa") or "").strip()
    if not isinstance(explicacao, dict):
        return ementa[:4000]
    bloco = dict(explicacao)
    bloco["ementaOficial"] = ementa
    texto = MARCADOR_EXPLICACAO + json.dumps(bloco, ensure_ascii=False)
    if len(texto) <= 4000:
        return texto
    # Encurta só a ementa repetida dentro do bloco.
    excesso = len(texto) - 4000
    corte = max(0, len(ementa) - excesso - 80)
    bloco["ementaOficial"] = (ementa[:corte].rstrip() +
                              " […ementa cortada na importação; "
                              "texto completo na fonte oficial]")
    texto = MARCADOR_EXPLICACAO + json.dumps(bloco, ensure_ascii=False)
    return texto[:4000]


def payload_pautas(banco: Banco, esfera: str, env=None):
    """Pautas da esfera no formato de POST /api/admin/pautas.
    Devolve (itens, puladas) — pulada = sem título/fonte/data ou sem
    UF/município conferível; o motivo fica contado, nada é inventado."""
    itens, puladas = [], 0
    for pauta in gerar_pautas(banco, esfera)["itens"]:
        titulo = _texto(pauta.get("tituloComum") or pauta.get("titulo"), 300)
        fonte = _texto(pauta.get("casa") or pauta.get("fonte"), 300)
        data_fonte = _texto(pauta.get("coletadoEm"), 30)
        id_oficial = _texto(pauta.get("id"), 100)
        if not (titulo and fonte and data_fonte and id_oficial):
            puladas += 1
            continue
        item = {
            "id_oficial": id_oficial,
            "esfera": esfera,
            "titulo": titulo,
            "texto": _texto_pauta(pauta),
            "fonte": fonte,
            "data_fonte": data_fonte,
        }
        if esfera in ("estadual", "municipal"):
            uf = _uf_da_pauta(pauta, env)
            if not uf:
                puladas += 1
                continue
            item["uf"] = uf
        if esfera == "municipal":
            municipio = _texto(pauta.get("local"), 200)
            if not municipio:
                puladas += 1
                continue
            item["municipio"] = municipio
        tema = _texto(pauta.get("tema"), 120)
        if tema:
            item["tema"] = tema
        fonte_url = _https(pauta.get("linkOficial"))
        if fonte_url:
            item["fonte_url"] = fonte_url
        prevista = str(pauta.get("dataVotacaoPrevista") or "").strip()
        if prevista and _ISO_DATA.match(prevista):
            item["data_prevista"] = prevista[:30]
        situacao = _situacao_importacao(pauta)
        if situacao:
            item["situacao"] = situacao
        itens.append(item)
    return itens, puladas


def payload_observatorio(banco: Banco):
    """Contratos das prefeituras no formato de POST /api/admin/observatorio.
    Só contrato (licitação é valor estimado e não entra). Devolve
    (itens, pulados)."""
    itens, pulados = [], 0
    for registro in banco.buscar("observatorio", "contrato_prefeitura",
                                 limite=100_000):
        dados = registro["dados"]
        valor = numero_br(dados.get("valor"))
        objeto = _texto(dados.get("objeto"), 500)
        fonte = _texto(dados.get("fonte"), 200)
        data_fonte = _texto(dados.get("dataColeta")
                            or registro.get("coletado_em"), 30)
        municipio = _texto(dados.get("municipio"), 200)
        uf = _texto(dados.get("uf"), 2)
        if (not objeto or not fonte or not data_fonte or not municipio
                or not uf or valor is None or valor < 0):
            pulados += 1
            continue
        # Área: a gravada na coleta; registro antigo sem área é
        # classificado aqui pela mesma regra (unidade/categoria/objeto).
        area = dados.get("area") if dados.get("area") in AREA_ROTULOS else \
            classificar_area(dados.get("unidade"), dados.get("orgao"),
                             dados.get("categoria"), objeto)[0]
        item = {
            "chave_externa": _texto(
                dados.get("numeroControlePNCP") or registro.get("chave"), 200),
            "municipio": municipio,
            "uf": uf.upper(),
            "orgao": _texto(dados.get("orgao") or dados.get("prefeitura"), 200),
            "unidade": _texto(dados.get("unidade"), 200),
            "categoria": _texto(dados.get("categoria"), 100),
            "area": area,
            "fornecedor": _texto(dados.get("fornecedor"), 200),
            "objeto": objeto,
            "valor": valor,
            "data_contrato": _texto(dados.get("data"), 30),
            "fonte": fonte,
            "data_fonte": data_fonte,
        }
        fonte_url = _https(dados.get("linkOficial"))
        if fonte_url:
            item["fonte_url"] = fonte_url
        itens.append(item)
    return itens, pulados


def payload_dinheiro(banco: Banco):
    """Agregados da tela Dinheiro para POST /api/admin/dados (robô
    federal): emendas (total, maiores autores/emendas, fonte/data) e
    ranking de empresas por fonte e fichas dos políticos exibidos
    (emendas do autor, votos/cota da Câmara, situação TSE). Só entra
    bloco com dado coletado — sem coleta, nada é enviado e o app
    mostra o vazio honesto."""
    itens = []
    emendas = _emendas_agregadas(banco)
    if emendas.get("totalNaBase"):
        itens.append({"chave": "emendas", "conteudo": {
            "totalNaBase": emendas["totalNaBase"],
            "totalPago": emendas["totalPago"],
            "totalEmpenhado": emendas["totalEmpenhado"],
            "anosNaBase": emendas["anosNaBase"],
            "fonte": emendas["fonte"],
            "coletadoEm": emendas["coletadoEm"],
            "observacao": emendas["observacao"],
            "porAutor": emendas["porAutor"][:10],
            "porPolitico": emendas.get("porPolitico", [])[:50],
            "porComissaoBancada":
                emendas.get("porComissaoBancada", [])[:20],
            "maioresEmendas": emendas["maioresEmendas"],
        }})
    empresas = _empresas_ranking(banco)
    if any(empresas[bloco].get("itens")
           for bloco in ("contratosPncp", "emendasFavorecido",
                         "renunciasFiscais")):
        itens.append({"chave": "empresas", "conteudo": empresas})
    fichas = agregar_fichas(banco)
    if any(f["emendas"].get("localizadas") or f["votosCamara"].get("coletados")
           or f["cota"].get("documentos") or f["tse"].get("consultada")
           for f in fichas["fichas"].values()):
        itens.append({"chave": "fichas", "conteudo": fichas})
    return itens


def payload_votos_politicos(banco: Banco, esfera: str):
    """Bloco de votos nominais da esfera para POST /api/admin/dados.

    Estadual = deputados estaduais do Paraná (ALEP); municipal =
    vereadores de Maringá (SAPL). Sem coleta, lista vazia e nada é
    enviado — o app mostra o vazio honesto da região da pessoa."""
    if esfera == "estadual":
        bloco = agregar_votos_estadual(banco)
        chave = "votos-estadual"
    elif esfera == "municipal":
        bloco = agregar_votos_municipal(banco)
        chave = "votos-municipal"
    else:
        return []
    return [{"chave": chave, "conteudo": bloco}] if bloco else []


def enviar_http(url, corpo: dict, segredo: str, timeout: float = 30.0) -> dict:
    """POST JSON com o segredo só no header x-admin-secret."""
    pedido = urllib.request.Request(
        url,
        data=json.dumps(corpo, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json",
                 "User-Agent": USER_AGENT,
                 "x-admin-secret": segredo},
        method="POST",
    )
    try:
        with urllib.request.urlopen(pedido, timeout=timeout) as resposta:
            texto = resposta.read(100_000).decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        trecho = ""
        try:
            trecho = e.read(500).decode("utf-8", "replace").strip()
        except Exception:
            pass
        raise ErroImportacao(
            f"POST {url} respondeu HTTP {e.code} {e.reason}"
            + (f" — {trecho[:300]}" if trecho else ""))
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise ErroImportacao(f"POST {url} sem resposta: {e}")
    try:
        return json.loads(texto) if texto.strip() else {}
    except json.JSONDecodeError:
        return {"resposta": texto[:300]}


def enviar_lotes(base_url, caminho, chave, itens, segredo, enviar=None,
                 timeout: float = 30.0) -> dict:
    """Envia em lotes de TAMANHO_LOTE. Lote vazio não chama a API
    (o endpoint exige de 1 a 500 itens por vez)."""
    enviar = enviar or enviar_http
    url = base_url.rstrip("/") + caminho
    if not itens:
        return {"status": "sem_itens", "enviados": 0, "lotes": 0,
                "respostas": []}
    respostas = []
    for inicio in range(0, len(itens), TAMANHO_LOTE):
        lote = itens[inicio:inicio + TAMANHO_LOTE]
        respostas.append(enviar(url, {chave: lote}, segredo, timeout))
    return {"status": "ok", "enviados": len(itens),
            "lotes": len(respostas), "respostas": respostas}


def importar_esfera(banco: Banco, esfera: str, base_url, segredo,
                    enviar=None, env=None, timeout: float = 30.0) -> dict:
    """Importação própria do robô da esfera. Sem base/segredo configurado,
    não chama nada e explica (status nao_configurado) — a coleta e o
    resumo não dependem disto."""
    if esfera not in ("federal", "estadual", "municipal"):
        raise ValueError(f"esfera desconhecida: {esfera!r}")
    if not (base_url or "").strip() or not (segredo or "").strip():
        return {
            "esfera": esfera,
            "status": "nao_configurado",
            "mensagem": ("importação não configurada: definir "
                         "EXERCITO_API_BASE_URL e ADMIN_SECRET "
                         "(no GitHub: variável EXERCITO_API_BASE_URL e "
                         "secret ADMIN_SECRET). Nada foi enviado."),
        }
    pautas, pautas_puladas = payload_pautas(banco, esfera, env)
    resultado = {
        "esfera": esfera,
        "status": "ok",
        "pautas": {**enviar_lotes(base_url, "/api/admin/pautas", "pautas",
                                  pautas, segredo, enviar, timeout),
                   "puladas": pautas_puladas},
    }
    if esfera == "federal":
        resultado["dinheiro"] = enviar_lotes(
            base_url, "/api/admin/dados", "itens",
            payload_dinheiro(banco), segredo, enviar, timeout)
    if esfera in ("estadual", "municipal"):
        resultado["votosPoliticos"] = enviar_lotes(
            base_url, "/api/admin/dados", "itens",
            payload_votos_politicos(banco, esfera), segredo, enviar,
            timeout)
    if esfera == "municipal":
        contratos, contratos_pulados = payload_observatorio(banco)
        resultado["observatorio"] = {
            **enviar_lotes(base_url, "/api/admin/observatorio", "contratos",
                           contratos, segredo, enviar, timeout),
            "pulados": contratos_pulados,
        }
    return resultado
