"""Ficha completa do político exibido no app (pedido da Sabrina, 28/12/2026).

Ela viu a ficha da Ana Júlia (eleita, mandato a partir de 01/02/2027)
sem dados e observou que o Sargento Fahur já era político antes: quem
já tem mandato/histórico tem que aparecer com os dados que já existem.

Este módulo liga, para cada político EXIBIDO no app (lista espelhada de
app/app.js POLITICOS — manter as duas em sincronia), o que já existe nas
fontes oficiais coletadas pelo robô federal:

1. Emendas indicadas (Portal da Transparência, plano B/API): casamento
   de autor SEGURO — nome do autor normalizado igual ao nome de urna ou
   ao nome civil que o TSE publica para aquele candidato (urna+UF+cargo),
   e um único código de autor. Sem correspondência segura, NÃO liga:
   "sem emenda localizada nesta base" (nunca emenda de homônimo, nunca
   concluir que a pessoa nunca indicou emenda fora do período coletado).
2. Situação no TSE (arquivo de candidatos já coletado): situação da
   candidatura/totalização exatamente como o TSE publica. Isso NÃO é
   selo de ficha limpa/suja: o julgamento da Lei da Ficha Limpa depende
   de decisão da Justiça Eleitoral e das certidões do registro, que o
   arquivo de candidatos de 2026 não traz (o conjunto "Candidatos -
   2026" do portal de dados abertos lista candidatos, bens, coligações,
   vagas, motivo da cassação, redes sociais, fotos e proposta — sem
   certidões criminais; conferido em 28/12/2026). A consulta pessoa a
   pessoa no DivulgaCandContas (divulgacandcontas.tse.jus.br/divulga/
   rest/v1) respondeu HTTP 403 ao robô em 28/12/2026. Enquanto não
   houver consulta oficial registrada, o selo continua "ainda sem
   consulta oficial" — processo sem condenação NÃO é ficha suja.
3. Votos na Câmara já coletados (voto_camara): contagem por tipo e os
   mais recentes, com período e fonte. É só o que o robô coletou
   (votações recentes), rotulado como amostra coletada — não é o
   histórico completo do mandato. Faltas/presença não são coletadas
   ainda: vazio honesto, nunca zero inventado.
4. Cota parlamentar (CEAP): coletor próprio busca as despesas dos
   exibidos que estão em exercício na Câmara (API de Dados Abertos,
   /deputados/{id}/despesas). Soma o valor dos documentos publicados
   (valorDocumento) e guarda as maiores despesas com link do documento
   quando a Câmara publica. O CNPJ/CPF do fornecedor NÃO é guardado
   (fornecedor pessoa física não entra). Quem não está em exercício
   não tem cota nesta base — vazio honesto.

A agregação (agregar_fichas) lê o banco local e devolve o bloco que o
robô federal importa em /api/admin/dados com a chave "fichas"; o app
lê em GET /api/fichas. Sem coleta, o app mantém o vazio honesto.
"""

from __future__ import annotations

import re
import unicodedata
from collections import Counter, defaultdict
from urllib.parse import quote

from .base import (Coletor, Contexto, ErroFonte, Resultado, Registro,
                   hoje_brasilia, numero_br)
from .camara import BASE as BASE_CAMARA

# Espelho de POLITICOS em app/app.js (bancada do PR eleita em 2026,
# amostra de 6). Ao mudar a bancada exibida, mudar nos dois lugares.
POLITICOS_EXIBIDOS = [
    {"id": "chiquini", "nome": "Jeffrey Chiquini", "uf": "PR",
     "cargoTse": "DEPUTADO FEDERAL"},
    {"id": "kilter", "nome": "Guilherme Kilter", "uf": "PR",
     "cargoTse": "DEPUTADO FEDERAL"},
    {"id": "fahur", "nome": "Sargento Fahur", "uf": "PR",
     "cargoTse": "DEPUTADO FEDERAL"},
    {"id": "anajulia", "nome": "Ana Júlia", "uf": "PR",
     "cargoTse": "DEPUTADO FEDERAL"},
    {"id": "betopreto", "nome": "Beto Preto", "uf": "PR",
     "cargoTse": "DEPUTADO FEDERAL"},
    {"id": "zeca", "nome": "Zeca Dirceu", "uf": "PR",
     "cargoTse": "DEPUTADO FEDERAL"},
]

FONTE_EMENDAS_URL = ("https://portaldatransparencia.gov.br/"
                     "download-de-dados/emendas-parlamentares")
FONTE_CAMARA_URL = "https://dadosabertos.camara.leg.br"
FONTE_TSE_URL = "https://divulgacandcontas.tse.jus.br"


def normalizar_nome(valor) -> str:
    texto = unicodedata.normalize("NFKD", str(valor or ""))
    texto = "".join(c for c in texto if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", texto.upper()).strip()


# Tema da emenda = campo oficial "funcao" do Portal. Vazio (ou o
# "Sem informação" do próprio arquivo) nunca vira tema inventado:
# entra neste rótulo, para a soma continuar fechando com o total.
TEMA_NAO_INFORMADO = "Tema não informado no arquivo oficial"


def tema_da_emenda(dados) -> str:
    tema = str((dados or {}).get("funcao") or "").strip()
    if not tema or normalizar_nome(tema) == "SEM INFORMACAO":
        return TEMA_NAO_INFORMADO
    return tema


def por_tema_das_emendas(emendas) -> list:
    """Soma emendas por tema (funcao oficial), maior valorPago primeiro.

    Compartilhado pela ficha do político e pelos rankings de autor do
    resumo (resumo.py importa daqui para não duplicar a regra do tema
    vazio). Cada item: tema, emendas, valorEmpenhado, valorPago."""
    por_tema = {}
    for dados in emendas:
        tema = tema_da_emenda(dados)
        agregado = por_tema.setdefault(tema, {
            "tema": tema, "emendas": 0,
            "valorEmpenhado": 0.0, "valorPago": 0.0})
        agregado["emendas"] += 1
        for campo in ("valorEmpenhado", "valorPago"):
            valor = numero_br(dados.get(campo))
            if valor is not None:
                agregado[campo] += valor
    lista = [{**agregado,
              "valorEmpenhado": round(agregado["valorEmpenhado"], 2),
              "valorPago": round(agregado["valorPago"], 2)}
             for agregado in por_tema.values()]
    lista.sort(key=lambda x: (-x["valorPago"], -x["valorEmpenhado"],
                              x["tema"]))
    return lista


def _candidato_tse(banco, politico):
    """Registro do TSE do exibido: urna normalizada + UF + cargo, único.
    Sem unicidade, devolve None (não chuta pessoa)."""
    achados = []
    for registro in banco.buscar("tse", "candidato_tse", limite=100_000):
        dados = registro["dados"]
        if (normalizar_nome(dados.get("NM_URNA_CANDIDATO"))
                == normalizar_nome(politico["nome"])
                and (dados.get("SG_UF") or "").upper() == politico["uf"]
                and normalizar_nome(dados.get("DS_CARGO"))
                == normalizar_nome(politico["cargoTse"])):
            achados.append(registro)
    return achados[0] if len(achados) == 1 else None


def _emendas_do_politico(banco, politico, candidato):
    nomes_seguros = {normalizar_nome(politico["nome"])}
    if candidato:
        civil = normalizar_nome(candidato["dados"].get("NM_CANDIDATO"))
        if civil:
            nomes_seguros.add(civil)
    emendas, codigos_autor, origens = [], set(), Counter()
    anos_base, coletado_em, arquivo_gerado = Counter(), None, None
    for registro in banco.buscar("transparencia", "emenda", limite=100_000):
        dados = registro["dados"]
        if dados.get("ano"):
            anos_base[dados["ano"]] += 1
        if normalizar_nome(dados.get("nomeAutor") or dados.get("autor")) \
                not in nomes_seguros:
            continue
        emendas.append(dados)
        if dados.get("codigoAutor"):
            codigos_autor.add(str(dados["codigoAutor"]))
        origens[dados.get("origemColeta") or "api"] += 1
        if registro["coletado_em"] and (coletado_em is None
                                        or registro["coletado_em"] > coletado_em):
            coletado_em = registro["coletado_em"]
        arquivo_gerado = dados.get("arquivoGeradoEm") or arquivo_gerado
    periodo = (" e ".join(str(a) for a in sorted(anos_base))
               if anos_base else None)
    if not emendas:
        return {
            "localizadas": 0,
            "periodoBase": periodo,
            "porTema": [],
            "aviso": ("Sem emenda localizada nesta base"
                      + (f" (emendas coletadas de {periodo})" if periodo else "")
                      + ". Emenda parlamentar só existe para quem já "
                        "exerceu mandato no Congresso; fora do período "
                        "coletado, esta tela não afirma nada."),
        }
    if len(codigos_autor) > 1:
        # Mesmo nome, códigos de autor diferentes: pode ser homônimo.
        # Não atribui — honestidade antes de número bonito.
        return {
            "localizadas": 0,
            "periodoBase": periodo,
            "porTema": [],
            "aviso": ("Há emendas com este nome de autor, mas com códigos "
                      "de autor diferentes no arquivo oficial — sem "
                      "certeza de que são da mesma pessoa, nada é "
                      "atribuído aqui."),
        }
    anos = Counter(d["ano"] for d in emendas if d.get("ano"))
    maiores = sorted(emendas,
                     key=lambda d: numero_br(d.get("valorPago")) or 0.0,
                     reverse=True)[:5]
    if set(origens) == {"download_oficial"}:
        fonte = ("Portal da Transparência — download oficial, coletado em "
                 + (coletado_em or "")[:10]
                 + (f" (arquivo gerado pelo Portal em {arquivo_gerado})"
                    if arquivo_gerado else ""))
    elif set(origens) == {"api"}:
        fonte = ("Portal da Transparência — API oficial, coletado em "
                 + (coletado_em or "")[:10])
    else:
        fonte = ("Portal da Transparência — API e download oficial na "
                 "mesma base, coletado em " + (coletado_em or "")[:10])
    return {
        "localizadas": len(emendas),
        "autorNoArquivo": emendas[0].get("nomeAutor") or emendas[0].get("autor"),
        "codigoAutor": next(iter(codigos_autor), None),
        "anos": {str(a): q for a, q in sorted(anos.items())},
        "periodoBase": periodo,
        "totalEmpenhado": round(sum(
            numero_br(d.get("valorEmpenhado")) or 0.0 for d in emendas), 2),
        "totalPago": round(sum(
            numero_br(d.get("valorPago")) or 0.0 for d in emendas), 2),
        # Tema = funcao oficial; vazio entra como TEMA_NAO_INFORMADO
        # (ver por_tema_das_emendas), nunca como tema chutado.
        "porTema": por_tema_das_emendas(emendas),
        "maiores": [{
            "codigo": d.get("codigoEmenda"),
            "ano": d.get("ano"),
            "tipo": d.get("tipoEmenda"),
            "funcao": d.get("funcao"),
            "municipio": d.get("municipio"),
            "uf": d.get("uf"),
            "valorEmpenhado": numero_br(d.get("valorEmpenhado")),
            "valorPago": numero_br(d.get("valorPago")),
        } for d in maiores],
        "fonte": fonte,
        "fonteUrl": FONTE_EMENDAS_URL,
        "coletadoEm": coletado_em,
        "observacao": ("Só emendas do período coletado nesta base, "
                       "casadas pelo nome de autor do arquivo oficial "
                       "(nome de urna/nome civil do TSE, código de autor "
                       "único). Empenhado é o valor reservado; pago é o "
                       "que saiu de fato."),
    }


def _votos_camara(banco, politico):
    nomes = {normalizar_nome(politico["nome"])}
    votacoes = {str(r["dados"].get("id")): r["dados"]
                for r in banco.buscar("camara", "votacao_camara",
                                      limite=100_000)}
    votos = []
    for registro in banco.buscar("camara", "voto_camara", limite=100_000):
        dados = registro["dados"]
        if (normalizar_nome(dados.get("deputadoNome")) in nomes
                and (dados.get("siglaUf") or "").upper() == politico["uf"]):
            votos.append((registro, dados))
    if not votos:
        return {
            "coletados": 0,
            "aviso": ("Sem voto nominal coletado nesta base. O robô coleta "
                      "as votações recentes da Câmara; quem ainda não "
                      "tomou posse, ou não votou nas votações coletadas, "
                      "não aparece — isso não é falta nem ausência."),
            "faltas": ("Presença/faltas ainda não são coletadas — sem "
                       "fonte coletada, nenhum número é mostrado."),
        }
    por_tipo = Counter(d.get("tipoVoto") or "não informado"
                       for _r, d in votos)
    recentes = sorted(
        votos,
        key=lambda par: str(votacoes.get(str(par[1].get("votacaoId")), {})
                            .get("dataHoraRegistro")
                            or par[1].get("dataRegistroVoto") or ""),
        reverse=True)[:5]
    datas = [str(votacoes.get(str(d.get("votacaoId")), {})
                 .get("data") or "")[:10] for _r, d in votos]
    datas = [d for d in datas if d]
    return {
        "coletados": len(votos),
        "porTipo": dict(por_tipo),
        "periodo": (f"{min(datas)} a {max(datas)}" if datas else None),
        "recentes": [{
            "tipoVoto": d.get("tipoVoto"),
            "data": str(votacoes.get(str(d.get("votacaoId")), {})
                        .get("data") or "")[:10] or None,
            "descricao": votacoes.get(str(d.get("votacaoId")), {})
                                 .get("descricao"),
        } for _r, d in recentes],
        "fonte": "Câmara dos Deputados — Dados Abertos (votos nominais)",
        "fonteUrl": FONTE_CAMARA_URL,
        "observacao": ("Só as votações recentes que o robô coletou — "
                       "amostra do mandato, não o histórico completo."),
        "faltas": ("Presença/faltas ainda não são coletadas — sem fonte "
                   "coletada, nenhum número é mostrado."),
    }


def _cota(banco, politico):
    despesas = []
    coletado_em = None
    for registro in banco.buscar("fichas", "despesa_cota", limite=100_000):
        dados = registro["dados"]
        if dados.get("politicoId") != politico["id"]:
            continue
        despesas.append(dados)
        if registro["coletado_em"] and (coletado_em is None
                                        or registro["coletado_em"] > coletado_em):
            coletado_em = registro["coletado_em"]
    if not despesas:
        return {
            "documentos": 0,
            "aviso": ("Sem despesa de cota coletada nesta base. A cota "
                      "(CEAP) só existe para deputado em exercício; quem "
                      "ainda não tomou posse não tem cota para mostrar."),
        }
    anos = Counter(d["ano"] for d in despesas if d.get("ano"))
    por_tipo = defaultdict(float)
    for d in despesas:
        por_tipo[d.get("tipoDespesa") or "tipo não informado"] += \
            numero_br(d.get("valorDocumento")) or 0.0
    maiores = sorted(despesas,
                     key=lambda d: numero_br(d.get("valorDocumento")) or 0.0,
                     reverse=True)[:5]
    return {
        "documentos": len(despesas),
        "anos": {str(a): q for a, q in sorted(anos.items())},
        "totalDocumentos": round(sum(
            numero_br(d.get("valorDocumento")) or 0.0 for d in despesas), 2),
        "porTipo": [{"tipo": t, "valor": round(v, 2)} for t, v in
                    sorted(por_tipo.items(), key=lambda x: -x[1])[:5]],
        "maiores": [{
            "tipoDespesa": d.get("tipoDespesa"),
            "fornecedor": d.get("nomeFornecedor"),
            "data": d.get("dataDocumento"),
            "valorDocumento": numero_br(d.get("valorDocumento")),
            "urlDocumento": d.get("urlDocumento"),
        } for d in maiores],
        "fonte": ("Câmara dos Deputados — Dados Abertos (cota "
                  "parlamentar/CEAP), coletado em "
                  + (coletado_em or "")[:10]),
        "fonteUrl": FONTE_CAMARA_URL,
        "coletadoEm": coletado_em,
        "observacao": ("Soma do valor dos documentos de despesa "
                       "publicados pela Câmara nos anos coletados — "
                       "antes de glosa/estorno. Gastar a cota não é "
                       "crime; é dinheiro público com documento."),
    }


def _situacao_tse(candidato):
    if not candidato:
        return {
            "consultada": False,
            "aviso": ("Candidatura não localizada no arquivo do TSE "
                      "coletado (nome de urna + UF + cargo). Sem consulta "
                      "oficial, nenhum selo de ficha limpa/suja."),
            "fonteUrl": FONTE_TSE_URL,
        }
    dados = candidato["dados"]
    situacao = (dados.get("DS_SITUACAO_CANDIDATURA") or "").strip()
    return {
        "consultada": True,
        "nomeCivil": dados.get("NM_CANDIDATO"),
        "cargo": dados.get("DS_CARGO"),
        "partido": dados.get("SG_PARTIDO"),
        "anoEleicao": dados.get("anoEleicao"),
        # "#NE" e afins são códigos internos do arquivo, não situação
        # legível — nunca mostrar código como se fosse julgamento.
        "situacaoCandidatura": (situacao if situacao
                                and not situacao.startswith("#") else None),
        "situacaoTotalizacao": dados.get("DS_SIT_TOT_TURNO"),
        "fichaLimpaSuja": "nao-consultada",
        "aviso": ("Situação acima é a do registro/totalização no arquivo "
                  "oficial de candidatos do TSE — não é selo de ficha "
                  "limpa/suja. O selo depende das certidões e da decisão "
                  "da Justiça Eleitoral (DivulgaCandContas), ainda sem "
                  "consulta oficial registrada aqui. Processo em "
                  "andamento, sem condenação, não é ficha suja."),
        "fonte": "TSE — arquivo oficial de candidatos (dados abertos)",
        "fonteUrl": FONTE_TSE_URL,
        "coletadoEm": candidato["coletado_em"],
    }


def agregar_fichas(banco):
    """Bloco "fichas" para importar: um verbete por político exibido,
    só com o que as fontes coletadas sustentam, fonte e data dentro."""
    fichas = {}
    for politico in POLITICOS_EXIBIDOS:
        candidato = _candidato_tse(banco, politico)
        fichas[politico["id"]] = {
            "nome": politico["nome"],
            "uf": politico["uf"],
            "emendas": _emendas_do_politico(banco, politico, candidato),
            "votosCamara": _votos_camara(banco, politico),
            "cota": _cota(banco, politico),
            "tse": _situacao_tse(candidato),
        }
    return {"fichas": fichas}


def parse_despesas(resposta, url, politico_id, deputado_id):
    """Despesas da CEAP de um deputado. Sem CNPJ/CPF do fornecedor."""
    if not isinstance(resposta, dict) \
            or not isinstance(resposta.get("dados"), list):
        raise ErroFonte("resposta da Câmara sem a lista 'dados' "
                        "esperada (despesas)", url)
    registros = []
    for item in resposta["dados"]:
        if not isinstance(item, dict):
            continue
        chave_doc = (item.get("codDocumento") or item.get("numDocumento")
                     or "")
        chave = (f"{deputado_id}:{item.get('ano')}:{item.get('mes')}:"
                 f"{chave_doc}:{item.get('dataDocumento')}:"
                 f"{item.get('valorDocumento')}")
        registros.append(Registro(
            tipo="despesa_cota",
            chave=chave,
            dados={
                "politicoId": politico_id,
                "deputadoId": deputado_id,
                "ano": item.get("ano"),
                "mes": item.get("mes"),
                "tipoDespesa": item.get("tipoDespesa"),
                "tipoDocumento": item.get("tipoDocumento"),
                "dataDocumento": item.get("dataDocumento"),
                "valorDocumento": numero_br(item.get("valorDocumento")),
                "valorLiquido": numero_br(item.get("valorLiquido")),
                "valorGlosa": numero_br(item.get("valorGlosa")),
                "nomeFornecedor": item.get("nomeFornecedor"),
                "urlDocumento": item.get("urlDocumento"),
            },
            url=url,
        ))
    return registros


class ColetorFichas(Coletor):
    nome = "fichas"
    titulo = "Fichas dos políticos exibidos (cota/CEAP da Câmara)"
    fonte_oficial = ("Câmara dos Deputados — Dados Abertos, despesas da "
                     "cota parlamentar (CEAP) dos políticos exibidos em "
                     "exercício — https://dadosabertos.camara.leg.br")
    frequencia = "diária (junto do robô federal)"

    def coletar(self, ctx: Contexto) -> Resultado:
        resultado = Resultado()
        falhas = []
        ano_atual = hoje_brasilia().year
        anos = [ano_atual, ano_atual - 1]
        teto_paginas = max(1, int(ctx.env.get("FICHAS_COTA_PAGINAS") or 20))

        for politico in POLITICOS_EXIBIDOS:
            # Deputado em exercício com o mesmo nome de urna + UF.
            url = (f"{BASE_CAMARA}/deputados?nome="
                   f"{quote(politico['nome'])}&siglaUf={politico['uf']}"
                   "&itens=100&ordem=ASC&ordenarPor=nome")
            resultado.urls_consultadas.append(url)
            try:
                resposta, _ = ctx.baixar_json(url)
            except ErroFonte as e:
                falhas.append(f"{politico['nome']}: {e.mensagem}")
                continue
            candidatos = [d for d in (resposta or {}).get("dados") or []
                          if normalizar_nome(d.get("nome"))
                          == normalizar_nome(politico["nome"])
                          and (d.get("siglaUf") or "").upper()
                          == politico["uf"]]
            if len(candidatos) != 1:
                resultado.avisos.append(
                    f"{politico['nome']}: sem deputado em exercício com "
                    "nome+UF exatos na Câmara — cota não coletada "
                    "(quem não tomou posse não tem cota)")
                continue
            deputado_id = candidatos[0].get("id")
            for ano in anos:
                for pagina in range(1, teto_paginas + 1):
                    url_desp = (f"{BASE_CAMARA}/deputados/{deputado_id}"
                                f"/despesas?ano={ano}&itens=100"
                                f"&pagina={pagina}&ordem=ASC"
                                "&ordenarPor=ano")
                    resultado.urls_consultadas.append(url_desp)
                    try:
                        resposta, _ = ctx.baixar_json(url_desp)
                        novos = parse_despesas(resposta, url_desp,
                                               politico["id"], deputado_id)
                    except ErroFonte as e:
                        falhas.append(
                            f"cota {politico['nome']} {ano}: {e.mensagem}")
                        break
                    resultado.registros += novos
                    if len(novos) < 100:
                        break
                else:
                    resultado.avisos.append(
                        f"cota {politico['nome']} {ano}: coleta parou no "
                        f"teto de {teto_paginas} páginas de 100")

        resultado.avisos += [f"parte não coletada — {f}" for f in falhas]
        if falhas and not resultado.registros \
                and len(falhas) == len(POLITICOS_EXIBIDOS):
            raise ErroFonte(
                "nenhuma cota coletada. " + " | ".join(falhas),
                resultado.urls_consultadas[0] if resultado.urls_consultadas
                else BASE_CAMARA)
        return resultado
