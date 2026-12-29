"""Gera o resumo que o app/backend consome — um arquivo por esfera.

Três robôs (28/12/2026): dados/resumo-federal.json,
dados/resumo-estadual.json e dados/resumo-municipal.json, cada um só
com as seções da sua esfera (mais dados/pautas-<esfera>.json ao lado).
O dados/resumo.json completo das três esferas continua sendo gerado ao
rodar tudo localmente sem filtro (compatibilidade), mas os workflows
diários não o atualizam mais — quem consome deve migrar para os
arquivos por esfera.

Cada item carrega fonte, URL oficial e data/hora da coleta. Seção sem dado
coletado vem vazia com aviso (nunca preenchida com exemplo disfarçado).
Agregações (ex.: emendas por autor) são somas dos registros oficiais
guardados, rotuladas como soma do que foi coletado até agora.
"""

from __future__ import annotations

import json
from collections import Counter, defaultdict
from pathlib import Path

from .base import Banco, agora_iso, numero_br
from .esferas import status_assembleias, status_municipios
from .fichas import agregar_fichas
from .observatorio import LIMITACOES as LIMITACOES_OBSERVATORIO
from .observatorio import PREFEITURAS, agregar_observatorio
from .pautas import (TAMANHO_PAGINA, escrever_pautas, gerar_pautas,
                     nome_arquivo_pautas)


def _item(registro):
    return {
        "dados": registro["dados"],
        "fonte": registro["fonte"],
        "url": registro["url"],
        "coletadoEm": registro["coletado_em"],
    }


def _secao(banco, fonte, tipo, limite=20, aviso_vazio=None):
    itens = [_item(r) for r in banco.buscar(fonte, tipo, limite)]
    secao = {"totalNaBase": banco.contar(fonte, tipo), "itens": itens}
    if not itens:
        secao["aviso"] = aviso_vazio or (
            f"sem dados coletados ainda — rode: python3 robo.py {fonte}")
    return secao


def _emendas_agregadas(banco):
    emendas = banco.buscar("transparencia", "emenda", limite=100_000)

    def novo_agregado():
        return {"emendas": 0, "valorEmpenhado": 0.0,
                "valorLiquidado": 0.0, "valorPago": 0.0}

    por_autor = defaultdict(novo_agregado)
    por_uf = defaultdict(novo_agregado)
    por_municipio = defaultdict(novo_agregado)
    origens = Counter()
    anos = Counter()
    coletado_em = None
    arquivo_gerado_em = None
    for registro in emendas:
        dados = registro["dados"]
        origens[dados.get("origemColeta") or "api"] += 1
        if dados.get("ano"):
            anos[dados["ano"]] += 1
        if registro["coletado_em"] and (coletado_em is None
                                        or registro["coletado_em"] > coletado_em):
            coletado_em = registro["coletado_em"]
        arquivo_gerado_em = dados.get("arquivoGeradoEm") or arquivo_gerado_em
        autor = dados.get("nomeAutor") or dados.get("autor") or "autor não informado"
        alvos = [por_autor[str(autor)]]
        # UF/município só entram quando o dado oficial identifica um
        # lugar único; "Sem informação"/"Múltiplo" não viram cidade.
        if dados.get("uf"):
            alvos.append(por_uf[str(dados["uf"])])
        if dados.get("municipio"):
            chave_municipio = dados["municipio"] + (
                f" ({dados['uf']})" if dados.get("uf") else "")
            alvos.append(por_municipio[chave_municipio])
        for agregado in alvos:
            agregado["emendas"] += 1
            for campo in ("valorEmpenhado", "valorLiquidado", "valorPago"):
                valor = numero_br(dados.get(campo))
                if valor is not None:
                    agregado[campo] += valor

    def lista_ordenada(mapa, campo_nome):
        lista = [{campo_nome: nome,
                  **{campo: (round(valor, 2) if isinstance(valor, float)
                             else valor)
                     for campo, valor in valores.items()}}
                 for nome, valores in mapa.items()]
        lista.sort(key=lambda x: x["valorPago"], reverse=True)
        return lista[:50]

    # Rótulo da fonte que de fato alimentou estes números — API com
    # chave e download oficial nunca se misturam sem dizer qual foi.
    if not emendas:
        fonte = None
    elif set(origens) == {"download_oficial"}:
        fonte = ("Portal da Transparência — download oficial, coletado em "
                 + (coletado_em or "")[:10]
                 + (f" (arquivo gerado pelo Portal em {arquivo_gerado_em})"
                    if arquivo_gerado_em else ""))
    elif set(origens) == {"api"}:
        fonte = ("Portal da Transparência — API oficial, coletado em "
                 + (coletado_em or "")[:10])
    else:
        fonte = ("Portal da Transparência — registros da API e do download "
                 "oficial na mesma base (ver origemColeta de cada emenda); "
                 "coletado em " + (coletado_em or "")[:10])
    maiores = sorted(
        (r["dados"] for r in emendas),
        key=lambda d: numero_br(d.get("valorPago")) or 0.0,
        reverse=True)[:10]
    secao = {
        "totalNaBase": len(emendas),
        "totalPago": round(sum(
            numero_br(r["dados"].get("valorPago")) or 0.0
            for r in emendas), 2),
        "totalEmpenhado": round(sum(
            numero_br(r["dados"].get("valorEmpenhado")) or 0.0
            for r in emendas), 2),
        "maioresEmendas": [{
            "codigo": d.get("codigoEmenda"),
            "autor": d.get("nomeAutor") or d.get("autor"),
            "ano": d.get("ano"),
            "tipo": d.get("tipoEmenda"),
            "municipio": d.get("municipio"),
            "uf": d.get("uf"),
            "valorPago": numero_br(d.get("valorPago")),
            "valorEmpenhado": numero_br(d.get("valorEmpenhado")),
        } for d in maiores],
        "fonte": fonte,
        "origensColeta": dict(origens),
        "anosNaBase": {str(ano): qtd for ano, qtd in sorted(anos.items())},
        "coletadoEm": coletado_em,
        "observacao": ("Soma apenas das emendas já coletadas nesta base "
                       "(coleta pode estar parcial — ver status). "
                       "Por município só entra emenda com cidade única "
                       "identificada no dado oficial; a maior parte do "
                       "arquivo é \"Múltiplo\" ou \"Sem informação\" e "
                       "não é atribuída a cidade nenhuma."),
        "porAutor": lista_ordenada(por_autor, "autor"),
        "porUf": lista_ordenada(por_uf, "uf"),
        "porMunicipio": lista_ordenada(por_municipio, "municipio"),
    }
    if not emendas:
        secao["aviso"] = ("sem emendas coletadas ainda — o robô tenta a API "
                          "com chave e, se ela falhar, o download oficial "
                          "sem chave (ver status da fonte transparencia)")
    return secao


def _empresas_ranking(banco):
    """Ranking "quem mais recebe dinheiro público" — três fontes
    oficiais separadas, nunca somadas entre si (contrato, emenda e
    isenção são coisas diferentes): contratos PNCP coletados,
    emendas por favorecido e renúncias fiscais por beneficiário.
    Cada bloco com período, fonte e data; vazio = aviso honesto."""
    def bloco(itens, periodo, fonte, coletado_em, observacao, aviso):
        secao = {"periodo": periodo, "fonte": fonte,
                 "coletadoEm": coletado_em, "observacao": observacao,
                 "itens": itens[:10]}
        if not itens:
            secao["aviso"] = aviso
        return secao

    # Contratos federais PNCP já coletados (janela curta do coletor).
    contratos = banco.buscar("pncp", "contrato_pncp", limite=100_000)
    por_fornecedor = defaultdict(
        lambda: {"empresa": "", "cnpj": None, "valor": 0.0, "contratos": 0})
    datas = []
    for registro in contratos:
        dados = registro["dados"]
        nome = dados.get("nomeRazaoSocialFornecedor")
        valor = numero_br(dados.get("valorGlobal"))
        if valor is None:
            valor = numero_br(dados.get("valorInicial"))
        if not nome or valor is None:
            continue
        item = por_fornecedor[str(nome)]
        item["empresa"] = str(nome)
        item["cnpj"] = dados.get("niFornecedor")
        item["valor"] = round(item["valor"] + valor, 2)
        item["contratos"] += 1
        if dados.get("dataAssinatura"):
            datas.append(str(dados["dataAssinatura"])[:10])
    itens_contratos = sorted(por_fornecedor.values(),
                             key=lambda i: i["valor"], reverse=True)
    contratos_bloco = bloco(
        itens_contratos,
        (f"contratos assinados de {min(datas)} a {max(datas)}"
         if datas else "contratos recentes coletados pelo robô"),
        "PNCP — Portal Nacional de Contratações Públicas (api/consulta)",
        max((r["coletado_em"] for r in contratos), default=None),
        ("Amostra: soma só dos contratos federais publicados no PNCP "
         "que o robô já coletou (janela curta, coleta diária; o PNCP "
         "não ordena por valor) — não é ranking nacional nem o total "
         "que a empresa recebeu do governo. Valor global do contrato "
         "publicado, não necessariamente já pago."),
        "sem contratos PNCP coletados ainda — rode: python3 robo.py pncp")

    def bloco_coletor(tipo, rotulo_periodo, fonte, observacao, aviso):
        registros = banco.buscar("dinheiro", tipo, limite=100)
        itens = []
        for registro in registros:
            dados = dict(registro["dados"])
            dados["coletadoEm"] = registro["coletado_em"]
            itens.append(dados)
        itens.sort(key=lambda i: numero_br(i.get("valor")) or 0.0,
                   reverse=True)
        return bloco(
            itens, rotulo_periodo(itens), fonte,
            max((r["coletado_em"] for r in registros), default=None),
            observacao, aviso), itens

    emendas_bloco, _ = bloco_coletor(
        "emenda_favorecido",
        lambda itens: ("valor recebido em " + " e ".join(
            str(a) for a in itens[0]["anos"]) if itens and itens[0].get("anos")
            else "anos recentes"),
        "Portal da Transparência — download oficial (emendas por favorecido)",
        ("Só empresas de natureza empresarial privada; fundo público, "
         "município, órgão e pessoa física ficam fora deste ranking. "
         "Receber emenda não é crime — número oficial para olhar."),
        "sem emendas por favorecido coletadas ainda — rode: "
        "python3 robo.py dinheiro")

    renuncias_bloco, _ = bloco_coletor(
        "renuncia_empresa",
        lambda itens: (f"ano-calendário {itens[0]['anoCalendario']}"
                       if itens and itens[0].get("anoCalendario")
                       else "ano mais recente publicado"),
        "Portal da Transparência — download oficial (renúncias fiscais "
        "por beneficiário, dados da Receita Federal)",
        ("Isenção/benefício fiscal declarado à Receita no ano — imposto "
         "que a empresa deixou de pagar por benefício previsto em lei, "
         "não dinheiro recebido. Arquivo anual com defasagem: o ano "
         "mostrado é o mais recente publicado pelo Portal."),
        "sem renúncias por empresa coletadas ainda — rode: "
        "python3 robo.py dinheiro")
    resumo_renuncia = banco.buscar("dinheiro", "renuncia_resumo", limite=1)
    if resumo_renuncia:
        renuncias_bloco["universo"] = resumo_renuncia[0]["dados"]

    return {
        "regra": ("Só número oficial com fonte e data. Receber não é "
                  "crime e ranking não é acusação."),
        "contratosPncp": contratos_bloco,
        "emendasFavorecido": emendas_bloco,
        "renunciasFiscais": renuncias_bloco,
    }


def _renuncias(banco):
    registros = banco.buscar("receita", "demonstrativo_receita", limite=5)
    if not registros:
        return {"aviso": "sem demonstrativo coletado ainda — rode: python3 robo.py receita"}
    mais_recente = max(registros, key=lambda r: r["dados"].get("ano") or 0)
    dados = mais_recente["dados"]
    secao = {
        "ano": dados.get("ano"),
        "fonte": "receita",
        "url": mais_recente["url"],
        "coletadoEm": mais_recente["coletado_em"],
        "observacao": dados.get("observacao"),
    }
    if dados.get("totaisPorFuncao"):
        totais = sorted(dados["totaisPorFuncao"].items(),
                        key=lambda par: par[1], reverse=True)
        secao["totaisPorFuncao"] = [
            {"funcao": funcao, "valorEstimado": valor} for funcao, valor in totais
        ]
        secao["quadroExtraido"] = dados.get("quadroExtraido")
        secao["unidade"] = dados.get("unidade")
    else:
        secao["aviso"] = ("demonstrativo guardado, mas totais por função não "
                          "extraídos com segurança — não exibir número")
    return secao


def _candidatos(banco):
    total = banco.contar("tse", "candidato_tse")
    secao = {"totalNaBase": total}
    if not total:
        secao["aviso"] = "sem candidatos coletados ainda — rode: python3 robo.py tse"
        return secao
    amostra = banco.buscar("tse", "candidato_tse", limite=100_000)
    secao["porCargo"] = dict(Counter(
        r["dados"].get("DS_CARGO") or "não informado" for r in amostra))
    secao["porUf"] = dict(Counter(
        r["dados"].get("SG_UF") or "não informado" for r in amostra))
    secao["ficha"] = ("nenhum selo de ficha limpa/suja é calculado pelo robô; "
                      "situação oficial pessoa a pessoa no DivulgaCandContas "
                      "(divulgacandcontas.tse.jus.br)")
    return secao


def _observatorio(banco):
    """Observatório de gastos das prefeituras: status honesto da última
    coleta + agregados só dos registros na base. Falha mantém o anterior
    (os registros continuam aqui, com a data deles)."""
    ultima = banco.ultima_coleta("observatorio")
    contratos = banco.buscar("observatorio", "contrato_prefeitura", limite=100_000)
    licitacoes = banco.buscar("observatorio", "licitacao_prefeitura", limite=100_000)
    todos = [r["dados"] for r in contratos + licitacoes]
    por_prefeitura = {}
    for prefeitura in PREFEITURAS:
        dados = [d for d in todos if d.get("municipio") == prefeitura["municipio"]]
        por_prefeitura[prefeitura["municipio"]] = {
            "prefeitura": prefeitura["prefeitura"],
            "cnpj": prefeitura["cnpj"],
            **agregar_observatorio(dados),
        }
    if ultima is None:
        status = "sem_fonte"
    elif ultima["status"] in ("ok", "erro", "sem_fonte"):
        status = ultima["status"]
    else:
        status = ultima["status"]
    secao = {
        "status": status,
        "ultimaColeta": None if not ultima else {
            "terminadoEm": ultima["terminado_em"],
            "status": ultima["status"],
            "qtdRegistros": ultima["qtd_registros"],
            "erro": ultima["erro"],
            "avisos": json.loads(ultima["avisos_json"]),
        },
        "totalNaBase": len(todos),
        "qtdContratos": len(contratos),
        "qtdLicitacoes": len(licitacoes),
        "agregados": agregar_observatorio(todos),
        "porPrefeitura": por_prefeitura,
        "contratosRecentes": [_item(r) for r in contratos[:20]],
        "licitacoesRecentes": [_item(r) for r in licitacoes[:20]],
        "limitacoes": LIMITACOES_OBSERVATORIO,
    }
    if ultima is None:
        secao["aviso"] = ("Observatório ainda não coletado — rode: "
                          "python3 robo.py observatorio")
    elif status == "erro" and todos:
        secao["aviso"] = ("última coleta falhou (ver ultimaColeta.erro); "
                          "agregados abaixo são do dado anterior mantido, "
                          "com a data de coleta de cada registro")
    elif not todos:
        secao["aviso"] = ("zero contratos/licitações das prefeituras na "
                          "base — janela consultada sem registro no PNCP "
                          "não significa gasto zero (ver limitações)")
    return secao


def _pautas_resumo(banco, esfera=None):
    pautas = gerar_pautas(banco, esfera)
    return {
        "total": pautas["total"],
        "paginacao": pautas["paginacao"],
        "porEsfera": pautas["porEsfera"],
        "arquivoCompleto": f"dados/{nome_arquivo_pautas(esfera)}",
        "primeiraPagina": pautas["itens"][:TAMANHO_PAGINA],
    }


def nome_arquivo_resumo(esfera: str = None) -> str:
    return f"resumo-{esfera}.json" if esfera else "resumo.json"


def gerar_resumo(banco: Banco, coletores, esfera: str = None, env=None) -> dict:
    """Resumo de uma esfera (só as seções dela) ou, sem esfera, o resumo
    completo das três (compatibilidade local). `coletores` define a seção
    de fontes/status — passe os coletores da esfera."""
    if esfera not in (None, "federal", "estadual", "municipal"):
        raise ValueError(f"esfera desconhecida: {esfera!r} "
                         "(use federal, estadual ou municipal)")
    fontes = {}
    for coletor in coletores:
        ultima = banco.ultima_coleta(coletor.nome)
        fontes[coletor.nome] = {
            "titulo": coletor.titulo,
            "fonteOficial": coletor.fonte_oficial,
            "registrosNaBase": banco.contar(coletor.nome),
            "ultimaColeta": None if not ultima else {
                "terminadoEm": ultima["terminado_em"],
                "status": ultima["status"],
                "qtdRegistros": ultima["qtd_registros"],
                "erro": ultima["erro"],
                "avisos": json.loads(ultima["avisos_json"]),
            },
        }

    def quer(nome):
        return esfera is None or esfera == nome

    pautas = {}
    if quer("federal"):
        pautas["proposicoesCamara"] = _secao(banco, "camara", "proposicao")
        pautas["materiasSenado"] = _secao(banco, "senado", "materia_senado")
    if quer("estadual"):
        pautas["proposicoesEstaduaisParana"] = _secao(
            banco, "alep", "proposicao_estadual",
            aviso_vazio=("nenhuma pauta estadual coletada ainda — o robô "
                         "coleta da API de Dados Abertos da ALEP "
                         "(transparencia.assembleia.pr.leg.br/servicos/"
                         "dados-abertos); rode: python3 robo.py estadual"))
    if quer("municipal"):
        pautas["materiasMunicipaisMaringa"] = _secao(
            banco, "maringa", "materia_municipal",
            aviso_vazio=("nenhuma pauta de Maringá coletada ainda — o "
                         "robô coleta do SAPL da Câmara "
                         "(sapl.cmm.pr.gov.br); rode: "
                         "python3 robo.py municipal"))
        pautas["materiasMunicipaisPaicandu"] = _secao(
            banco, "paicandu", "materia_municipal",
            aviso_vazio=("nenhuma pauta de Paiçandu coletada — a Câmara "
                         "(cmpaicandu.pr.gov.br) ainda não publica API/"
                         "dado aberto legislativo coletável (pesquisado "
                         "em 28/12/2026); a esfera está pronta para "
                         "receber quando houver fonte"))

    esferas = {}
    if quer("federal"):
        esferas["federal"] = {"nivel": "federal", "local": "Brasil",
                              "ativa": True}
    if quer("estadual"):
        esferas["estadual"] = {
            "nivel": "estadual", "local": "Paraná", "ativa": True,
            "fonteOficial": "https://transparencia.assembleia.pr.leg.br/servicos/dados-abertos",
            "pautasNaBase": banco.contar("alep", "proposicao_estadual"),
            # UF cadastrada sem fonte oficial coletável = sem_fonte
            # honesto, uma entrada por UF (ROBO_UFS_CADASTRADAS).
            "statusPorUf": status_assembleias(env),
        }
    if quer("municipal"):
        esferas["municipal"] = {
            "nivel": "municipal", "local": "Maringá e Paiçandu",
            "ativa": True,
            "fontesOficiais": {
                "Maringá": "https://sapl.cmm.pr.gov.br",
                "Paiçandu": "https://cmpaicandu.pr.gov.br"},
            "pautasNaBase": (banco.contar("maringa", "materia_municipal")
                             + banco.contar("paicandu", "materia_municipal")),
            # Município cadastrado sem fonte = sem_fonte honesto
            # (ROBO_MUNICIPIOS_CADASTRADOS).
            "statusPorMunicipio": status_municipios(env),
        }

    parlamentares = {}
    if quer("federal"):
        parlamentares["deputados"] = banco.contar("camara", "deputado")
        parlamentares["senadores"] = banco.contar("senado", "senador")
    if quer("estadual"):
        parlamentares["deputadosEstaduaisParana"] = banco.contar(
            "alep", "deputado_estadual")
    if quer("municipal"):
        parlamentares["vereadoresMaringa"] = banco.contar("maringa", "vereador")
        parlamentares["vereadoresPaicandu"] = banco.contar("paicandu", "vereador")

    resumo = {
        "geradoEm": agora_iso(),
        "esfera": esfera or "todas",
        "regra": ("Só dado oficial com fonte e data. Sinal para olhar, nunca "
                  "acusação. Seção vazia = ainda não coletado, não é zero."),
        "fontes": fontes,
        "pautas": pautas,
        "esferas": esferas,
    }
    if quer("federal"):
        resumo["votacoes"] = {
            "camara": _secao(banco, "camara", "votacao_camara"),
            "senado": _secao(banco, "senado", "votacao_senado"),
        }
    resumo["parlamentares"] = parlamentares
    resumo["pautasVotacao"] = _pautas_resumo(banco, esfera)
    if quer("municipal"):
        resumo["observatorio"] = _observatorio(banco)
    if quer("federal"):
        resumo["emendasAgregadas"] = _emendas_agregadas(banco)
        resumo["empresas"] = _empresas_ranking(banco)
        resumo["fichasPoliticos"] = agregar_fichas(banco)
        resumo["licitacoesPncp"] = _secao(banco, "pncp", "licitacao_pncp")
        resumo["contratosPncp"] = _secao(banco, "pncp", "contrato_pncp")
        resumo["renunciasFiscais"] = _renuncias(banco)
        resumo["candidatosTse"] = _candidatos(banco)
    return resumo


def escrever_resumo(banco: Banco, coletores, dados_dir: Path,
                    esfera: str = None, env=None) -> Path:
    """Escreve dados/resumo-<esfera>.json (+ pautas-<esfera>.json) ou, sem
    esfera, dados/resumo.json (+ pautas.json) das três esferas."""
    destino = dados_dir / nome_arquivo_resumo(esfera)
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(
        json.dumps(gerar_resumo(banco, coletores, esfera, env),
                   ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    # Lista completa de pautas da esfera, ao lado do resumo.
    escrever_pautas(banco, dados_dir, esfera)
    return destino
