"""Observatório de gastos por prefeituras — Maringá e Paiçandu (primeiro).

Fonte: PNCP — Portal Nacional de Contratações Públicas, API pública de
consulta (sem chave): https://pncp.gov.br/api/consulta
Documentação: https://pncp.gov.br/api/consulta/swagger-ui/index.html

Como filtra cada prefeitura (sem inventar CNPJ):
- Contratos: GET /v1/contratos?dataInicial&dataFinal&cnpjOrgao=<cnpj>
  (filtro por CNPJ do órgão; janela máxima de 365 dias na fonte;
  HTTP 204/corpo vazio = zero contratos do órgão no período).
- Licitações: GET /v1/contratacoes/publicacao?dataInicial&dataFinal&
  codigoModalidadeContratacao=<modalidade>&cnpj=<cnpj>&uf=PR
  (a modalidade é obrigatória nesse endpoint; por isso varremos as
  modalidades principais e rotulamos a limitação).
- Defesa em profundidade: mesmo com o filtro na URL, cada item da
  resposta é conferido aqui. Se o item traz CNPJ do órgão, ele precisa
  ser exatamente o da prefeitura. Se não traz, só entra se o nome do
  órgão contém o município E a unidade traz município+UF iguais — e o
  registro é rotulado com esse critério mais fraco ("filtro").

CNPJs confirmados em fonte oficial em 28/12/2026:
- Maringá: 76.282.656/0001-06 — documentos oficiais em maringa.pr.gov.br
  (ex.: edital/contrato da Prefeitura do Município de Maringá) e CNES.
- Paiçandu: 76.282.664/0001-52 — editais da Prefeitura Municipal de
  Paiçandu publicados no próprio PNCP e no Diário Oficial dos
  Municípios do Paraná; também em acórdão do TCE-PR/MPC-PR.

Limitações honestas (pesquisa web em 28/12/2026):
- PNCP cobre contratações da Lei 14.133/2021 publicadas no portal;
  contrato antigo (Lei 8.666/1993) ou não publicado no PNCP não
  aparece. Zero no período NÃO é zero de gasto da prefeitura.
- Licitações: só as modalidades varridas (OBSERVATORIO_MODALIDADES,
  padrão pregão eletrônico=6, dispensa=8, inexigibilidade=9) e até o
  teto de páginas — pode haver licitação de outra modalidade fora.
- Valor de licitação é ESTIMADO (valorTotalEstimado); valor de contrato
  é o publicado (valorGlobal, ou valorInicial se o global faltar).
  Os dois nunca são somados juntos nos agregados.
- TCE-PR: existe dado aberto municipal (Portal Informação para Todos,
  painel "Download de Dados": arquivos por ano com TODOS os municípios,
  temas como licitações/contratos/despesas, gerados semanalmente —
  https://pit.tce.pr.gov.br/Dados/DadosConsulta/Consolidado). Na
  pesquisa de 28/12/2026 nenhuma API REST pública do TCE-PR com filtro
  por município foi confirmada, e o download consolidado anual é
  pesado e sem recorte confirmado por prefeitura. Por isso o TCE-PR
  NÃO é coletado nesta versão e nenhum endpoint dele é inventado aqui;
  quando houver API ou arquivo por município confirmado, entra como
  fonte complementar (despesa/empenho, que o PNCP não mostra).
- Portais municipais de transparência (Maringá/Paiçandu): nenhuma API
  de dados abertos de contratos foi confirmada na mesma pesquisa
  (a busca devolveu o portal estadual transparencia.pr.gov.br, que é
  do Governo do Paraná, não das prefeituras). Nada é raspado de HTML.

PNCP é lento (medido em 28/12/2026: página de contratos de Maringá
levou ~20-30 s; janela de 365 dias estourou 30 s): este coletor pede
timeout de 60 s por chamada e tenta de novo uma vez — com o timeout
geral de 20 s a coleta municipal voltava vazia ("sem_itens") mesmo
havendo 377 contratos de Maringá e 6 de Paiçandu em 90 dias.

Ajustes por ambiente:
    OBSERVATORIO_TIMEOUT      segundos por chamada ao PNCP (padrão 60)
    OBSERVATORIO_DIAS         janela em dias (padrão 90, teto 365)
    OBSERVATORIO_PAGINAS      páginas de 50 por prefeitura/tipo (padrão 5)
    OBSERVATORIO_MODALIDADES  modalidades de licitação (padrão "6,8,9")
    OBSERVATORIO_LICITACOES   "0" desliga as licitações (só contratos)
"""

from __future__ import annotations

import re
import unicodedata
from collections import defaultdict
from datetime import timedelta

from .base import (Coletor, Contexto, ErroFonte, Registro, Resultado,
                   agora_iso, hoje_brasilia, numero_br)
from .esferas import prefeituras_cadastradas
from .pncp import BASE

FONTE = "PNCP — Portal Nacional de Contratações Públicas (api/consulta)"

# Prefeituras com CNPJ oficial confirmado, na configuração por município
# (coletores/esferas.py — MUNICIPIOS). A coleta respeita os municípios
# cadastrados (ROBO_MUNICIPIOS_CADASTRADOS); esta lista é o padrão
# (Maringá e Paiçandu) e o formato que resumo/testes consomem.
PREFEITURAS = prefeituras_cadastradas({})

LIMITACOES = [
    ("PNCP cobre contratações da Lei 14.133/2021 publicadas no portal; "
     "contrato antigo ou não publicado não aparece — zero no período "
     "não é zero de gasto da prefeitura."),
    ("Licitações: só as modalidades varridas (padrão pregão eletrônico, "
     "dispensa e inexigibilidade) e até o teto de páginas por rodada."),
    ("Valor de licitação é estimado; valor de contrato é o publicado no "
     "PNCP. Nunca somados juntos."),
    ("TCE-PR tem download de dados municipais por ano (todos os "
     "municípios, semanal) no Portal Informação para Todos, mas nenhuma "
     "API com filtro por município foi confirmada em 28/12/2026 — não "
     "coletado nesta versão, nenhum endpoint inventado."),
    ("Portais municipais de transparência: nenhuma API de contratos "
     "confirmada em 28/12/2026 — nada raspado de HTML."),
]


def _digitos(valor) -> str:
    return re.sub(r"\D", "", str(valor or ""))


def _sem_acento(texto) -> str:
    normalizado = unicodedata.normalize("NFKD", str(texto or ""))
    return "".join(c for c in normalizado if not unicodedata.combining(c)).lower()


def _itens(resposta, url):
    """Lista 'data' da resposta; corpo vazio/204 do PNCP = zero itens."""
    if resposta is None:
        return []
    if isinstance(resposta, dict) and isinstance(resposta.get("data"), list):
        return resposta["data"]
    raise ErroFonte("resposta do PNCP sem a lista 'data' esperada", url)


def criterio_prefeitura(item, prefeitura):
    """'cnpj' se o CNPJ do órgão é o da prefeitura; 'nome_municipio_uf'
    se o item não traz CNPJ mas nome+município+UF conferem; None se o
    item não é desta prefeitura (inclusive CNPJ de outro órgão)."""
    orgao = item.get("orgaoEntidade") or {}
    cnpj_item = _digitos(orgao.get("cnpj"))
    if cnpj_item:
        return "cnpj" if cnpj_item == prefeitura["cnpj"] else None
    unidade = item.get("unidadeOrgao") or {}
    nome_orgao = _sem_acento(orgao.get("razaoSocial") or orgao.get("nome"))
    municipio_item = _sem_acento(unidade.get("municipioNome"))
    uf_item = str(unidade.get("ufSigla") or "").upper()
    if (_sem_acento(prefeitura["municipio"]) in nome_orgao
            and municipio_item == _sem_acento(prefeitura["municipio"])
            and uf_item == prefeitura["uf"]):
        return "nome_municipio_uf"
    return None


def _base_dados(prefeitura, item, url, filtro, coletado_em):
    orgao = item.get("orgaoEntidade") or {}
    unidade = item.get("unidadeOrgao") or {}
    return {
        "prefeitura": prefeitura["prefeitura"],
        "municipio": prefeitura["municipio"],
        "uf": prefeitura["uf"],
        "orgao": orgao.get("razaoSocial") or orgao.get("nome"),
        "orgaoCnpj": orgao.get("cnpj"),
        "unidade": unidade.get("nomeUnidade"),
        "numeroControlePNCP": item.get("numeroControlePNCP"),
        "filtro": filtro,
        "fonte": FONTE,
        "linkOficial": item.get("linkSistemaOrigem") or url,
        "urlConsultada": url,
        "dataColeta": coletado_em,
    }


def parse_contratos_prefeitura(resposta, url, prefeitura, coletado_em=None):
    """Contratos do PNCP -> registros do Observatório (só da prefeitura)."""
    coletado_em = coletado_em or agora_iso()
    registros = []
    for item in _itens(resposta, url):
        chave = item.get("numeroControlePNCP")
        if not chave:
            continue
        filtro = criterio_prefeitura(item, prefeitura)
        if filtro is None:
            continue
        valor_global = numero_br(item.get("valorGlobal"))
        valor_inicial = numero_br(item.get("valorInicial"))
        if valor_global is not None:
            valor, valor_campo = valor_global, "valorGlobal"
        else:
            valor, valor_campo = valor_inicial, "valorInicial"
        dados = _base_dados(prefeitura, item, url, filtro, coletado_em)
        dados.update({
            "tipoDocumento": "contrato",
            "fornecedor": item.get("nomeRazaoSocialFornecedor"),
            "fornecedorDocumento": item.get("niFornecedor"),
            "objeto": item.get("objetoContrato"),
            "valor": valor,
            "valorCampo": valor_campo if valor is not None else None,
            "valorInicial": valor_inicial,
            "valorGlobal": valor_global,
            "data": item.get("dataAssinatura") or item.get("dataPublicacaoPncp"),
            "dataAssinatura": item.get("dataAssinatura"),
            "dataVigenciaInicio": item.get("dataVigenciaInicio"),
            "dataVigenciaFim": item.get("dataVigenciaFim"),
            "numeroContratoEmpenho": item.get("numeroContratoEmpenho"),
        })
        registros.append(Registro("contrato_prefeitura", str(chave), dados, url))
    return registros


def parse_licitacoes_prefeitura(resposta, url, prefeitura, coletado_em=None):
    """Licitações do PNCP -> registros do Observatório (só da prefeitura)."""
    coletado_em = coletado_em or agora_iso()
    registros = []
    for item in _itens(resposta, url):
        chave = item.get("numeroControlePNCP")
        if not chave:
            continue
        filtro = criterio_prefeitura(item, prefeitura)
        if filtro is None:
            continue
        valor = numero_br(item.get("valorTotalEstimado"))
        dados = _base_dados(prefeitura, item, url, filtro, coletado_em)
        dados.update({
            "tipoDocumento": "licitacao",
            "fornecedor": None,  # licitação ainda não tem fornecedor
            "fornecedorDocumento": None,
            "objeto": item.get("objetoCompra"),
            "valor": valor,
            "valorCampo": "valorTotalEstimado" if valor is not None else None,
            "modalidade": item.get("modalidadeNome"),
            "situacao": item.get("situacaoCompraNome"),
            "data": item.get("dataPublicacaoPncp"),
            "dataAberturaProposta": item.get("dataAberturaProposta"),
        })
        registros.append(Registro("licitacao_prefeitura", str(chave), dados, url))
    return registros


def _mes(data):
    texto = str(data or "")
    return texto[:7] if re.fullmatch(r"\d{4}-\d{2}.*", texto) else None


def agregar_observatorio(dados_lista):
    """Agregados calculados SÓ dos registros coletados (lista de dicts
    `dados`). Contrato e licitação nunca somados juntos; registro sem
    valor/data é contado à parte, nunca estimado."""
    contratos = [d for d in dados_lista if d.get("tipoDocumento") == "contrato"]
    licitacoes = [d for d in dados_lista if d.get("tipoDocumento") == "licitacao"]

    def soma(itens):
        return round(sum(numero_br(d.get("valor")) or 0.0 for d in itens), 2)

    maiores_contratos = sorted(
        (d for d in contratos if numero_br(d.get("valor")) is not None),
        key=lambda d: numero_br(d["valor"]), reverse=True)[:10]

    por_fornecedor = defaultdict(lambda: {"contratos": 0, "totalContratado": 0.0})
    for d in contratos:
        nome = d.get("fornecedor") or "fornecedor não informado"
        agregado = por_fornecedor[str(nome)]
        agregado["contratos"] += 1
        agregado["totalContratado"] = round(
            agregado["totalContratado"] + (numero_br(d.get("valor")) or 0.0), 2)
    maiores_fornecedores = [
        {"fornecedor": nome, **valores}
        for nome, valores in por_fornecedor.items()]
    maiores_fornecedores.sort(key=lambda x: x["totalContratado"], reverse=True)

    por_mes = defaultdict(lambda: {"contratos": 0, "totalContratado": 0.0})
    for d in contratos:
        mes = _mes(d.get("data"))
        if not mes:
            continue
        por_mes[mes]["contratos"] += 1
        por_mes[mes]["totalContratado"] = round(
            por_mes[mes]["totalContratado"] + (numero_br(d.get("valor")) or 0.0), 2)
    evolucao = [{"mes": mes, **por_mes[mes]} for mes in sorted(por_mes)]

    datas = sorted(str(d["data"])[:10] for d in dados_lista if _mes(d.get("data")))
    return {
        "observacao": ("Soma apenas dos registros já coletados nesta base "
                       "(janela e tetos da coleta — ver limitações). "
                       "Licitação é valor estimado, fora do total contratado."),
        "periodo": ({"inicio": datas[0], "fim": datas[-1]} if datas else None),
        "qtdContratos": len(contratos),
        "qtdLicitacoes": len(licitacoes),
        "totalContratado": soma(contratos),
        "valorEstimadoLicitacoes": soma(licitacoes),
        "contratosSemValor": sum(
            1 for d in contratos if numero_br(d.get("valor")) is None),
        "contratosSemData": sum(1 for d in contratos if not _mes(d.get("data"))),
        "maioresContratos": [{
            "prefeitura": d.get("prefeitura"),
            "fornecedor": d.get("fornecedor"),
            "objeto": d.get("objeto"),
            "valor": numero_br(d.get("valor")),
            "data": d.get("data"),
            "numeroControlePNCP": d.get("numeroControlePNCP"),
            "linkOficial": d.get("linkOficial"),
            "fonte": d.get("fonte"),
            "dataColeta": d.get("dataColeta"),
        } for d in maiores_contratos],
        "maioresFornecedores": maiores_fornecedores[:10],
        "evolucaoMensal": evolucao,
    }


def _baixar_pncp(ctx, url, timeout):
    """PNCP lento: timeout próprio e uma nova tentativa antes de
    declarar falha (a falha continua registrada, nunca escondida)."""
    try:
        return ctx.baixar_json(url, timeout=timeout)
    except ErroFonte:
        return ctx.baixar_json(url, timeout=timeout)


class ColetorObservatorio(Coletor):
    nome = "observatorio"
    titulo = "Observatório de gastos das prefeituras (Maringá e Paiçandu)"
    fonte_oficial = f"PNCP — {BASE} (contratos e licitações por CNPJ da prefeitura)"
    frequencia = "diária"

    def coletar(self, ctx: Contexto) -> Resultado:
        resultado = Resultado()
        falhas = []
        dias = min(int(ctx.env.get("OBSERVATORIO_DIAS") or 90), 365)
        paginas = max(1, int(ctx.env.get("OBSERVATORIO_PAGINAS") or 5))
        modalidades = [m.strip() for m in
                       (ctx.env.get("OBSERVATORIO_MODALIDADES") or "6,8,9").split(",")
                       if m.strip()]
        coletar_licitacoes = ctx.env.get("OBSERVATORIO_LICITACOES", "1") != "0"
        timeout = float(ctx.env.get("OBSERVATORIO_TIMEOUT") or 60)
        fim = hoje_brasilia()
        inicio = fim - timedelta(days=dias)
        coletado_em = agora_iso()
        # Só prefeituras de municípios cadastrados com CNPJ confirmado;
        # município cadastrado sem isso fica sem_fonte no resumo.
        prefeituras = prefeituras_cadastradas(ctx.env)
        if not prefeituras:
            return Resultado(
                status="sem_fonte",
                mensagem=("nenhum município cadastrado com prefeitura de "
                          "CNPJ oficial confirmado para o Observatório — "
                          "nada coletado nem inventado (cadastrar em "
                          "coletores/esferas.py, MUNICIPIOS)"),
                urls_consultadas=[BASE])

        for prefeitura in prefeituras:
            # Contratos assinados/publicados na janela, por CNPJ do órgão.
            for pagina in range(1, paginas + 1):
                url = (f"{BASE}/contratos?dataInicial={inicio:%Y%m%d}"
                       f"&dataFinal={fim:%Y%m%d}&cnpjOrgao={prefeitura['cnpj']}"
                       f"&pagina={pagina}&tamanhoPagina=50")
                resultado.urls_consultadas.append(url)
                try:
                    resposta, _ = _baixar_pncp(ctx, url, timeout)
                    novos = parse_contratos_prefeitura(
                        resposta, url, prefeitura, coletado_em)
                    brutos = len(_itens(resposta, url))
                except ErroFonte as e:
                    falhas.append(
                        f"contratos de {prefeitura['municipio']} "
                        f"página {pagina}: {e.mensagem}")
                    break
                resultado.registros += novos
                if brutos < 50:
                    break
            else:
                resultado.avisos.append(
                    f"contratos de {prefeitura['municipio']}: teto de "
                    f"{paginas} páginas atingido — pode haver mais na janela")

            if not coletar_licitacoes:
                continue
            for modalidade in modalidades:
                for pagina in range(1, min(paginas, 2) + 1):
                    url = (f"{BASE}/contratacoes/publicacao"
                           f"?dataInicial={inicio:%Y%m%d}&dataFinal={fim:%Y%m%d}"
                           f"&codigoModalidadeContratacao={modalidade}"
                           f"&cnpj={prefeitura['cnpj']}&uf={prefeitura['uf']}"
                           f"&pagina={pagina}&tamanhoPagina=50")
                    resultado.urls_consultadas.append(url)
                    try:
                        resposta, _ = _baixar_pncp(ctx, url, timeout)
                        novos = parse_licitacoes_prefeitura(
                            resposta, url, prefeitura, coletado_em)
                        brutos = len(_itens(resposta, url))
                    except ErroFonte as e:
                        falhas.append(
                            f"licitações de {prefeitura['municipio']} "
                            f"(modalidade {modalidade}) página {pagina}: "
                            f"{e.mensagem}")
                        break
                    resultado.registros += novos
                    if brutos < 50:
                        break

        if not resultado.registros and falhas:
            raise ErroFonte(
                "nenhum dado do Observatório foi coletado. " + " | ".join(falhas),
                resultado.urls_consultadas[0] if resultado.urls_consultadas else BASE)
        resultado.avisos += [f"parte não coletada — {f}" for f in falhas]
        if not resultado.registros:
            nomes = ", ".join(p["municipio"] for p in prefeituras)
            resultado.avisos.append(
                f"zero contratos/licitações das prefeituras cadastradas "
                f"({nomes}) no PNCP nos últimos {dias} dias — fato da "
                f"janela consultada, não significa gasto zero")
        resultado.avisos += LIMITACOES
        return resultado
