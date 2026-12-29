"""Pautas de votação das três esferas — geradas SÓ de proposição oficial.

Regra da Sabrina (28/12/2026): a votação acompanha as assembleias das
três esferas e traz TODAS as pautas em votação. Aqui, "todas" é tudo o
que as fontes oficiais coletadas trouxeram (agenda oficial + proposições
em tramitação/recentes), com o volume e os tetos registrados — nunca
pauta inventada, nunca data de votação chutada.

Fontes por esfera:
- Federal: Câmara (proposições + /eventos/{id}/pauta) e Senado
  (matérias em tramitação + agenda do Plenário).
- Estadual (Paraná): ALEP (proposições; agenda/data de votação só se a
  fonte mandar o campo — não confirmado em 28/12/2026).
- Municipal: Maringá via SAPL (matérias + sessões/ordem do dia em
  melhor esforço); Paiçandu sem API/dado aberto legislativo localizado
  em 28/12/2026 = vazio honesto com link oficial, até haver fonte.

Priorização: data de votação prevista (da agenda oficial) primeiro,
mais próxima antes; sem data prevista, apresentação mais recente antes.
Paginação: metadados (tamanho/total) para o app fatiar; a lista vai
inteira em dados/pautas.json e a primeira página na seção do resumo.

Cada robô de esfera gera só as suas pautas: dados/pautas-federal.json,
dados/pautas-estadual.json e dados/pautas-municipal.json (gerar_pautas
com esfera=...). Sem esfera, o arquivo completo das três continua
existindo para rodar tudo localmente.
"""

from __future__ import annotations

import json
from pathlib import Path

from .base import Banco, agora_iso

TAMANHO_PAGINA = 50

LIMITACOES = {
    "federal": (
        "Câmara: proposições dos últimos 60 dias paginadas até o teto "
        "(CAMARA_PROPOSICOES_PAGINAS) + pauta oficial dos eventos "
        "deliberativos dos próximos dias (CAMARA_AGENDA_DIAS). Senado: "
        "matérias em tramitação até o teto (SENADO_MATERIAS_LIMITE) + "
        "agenda do Plenário do mês atual e do próximo. Proposição fora "
        "dessas janelas/tetos não aparece — volume e corte ficam "
        "registrados no status/avisos da coleta."),
    "estadual": (
        "ALEP: proposições da API de Dados Abertos (endpoint de listagem "
        "ainda a confirmar na documentação — ver coletores/alep.py). "
        "Nenhuma agenda de sessões/data de votação da ALEP foi "
        "confirmada em 28/12/2026; data prevista só aparece se a fonte "
        "mandar o campo."),
    "municipalMaringa": (
        "Maringá (SAPL): matérias paginadas até o teto "
        "(SAPL_PAGINAS_MATERIAS) + sessões/ordem do dia em melhor "
        "esforço; se a ordem do dia não responder nessa instalação, a "
        "pauta sai da matéria em tramitação, sem data prevista."),
    "municipalPaicandu": (
        "Paiçandu: nenhuma API/dado aberto legislativo localizado em "
        "28/12/2026 (portal via ingadigital) — vazio honesto, nada "
        "raspado nem inventado. Acompanhar pelo site oficial da Câmara: "
        "https://cmpaicandu.pr.gov.br. Quando houver SAPL/API, definir "
        "PAICANDU_SAPL_BASE e as pautas entram no mesmo formato."),
}


def _titulo(sigla, numero, ano, fallback=None):
    partes = [str(p) for p in (sigla, numero) if p not in (None, "")]
    titulo = " ".join(partes)
    if ano:
        titulo = f"{titulo}/{ano}" if titulo else str(ano)
    return titulo or fallback


def _pauta(base, **campos):
    pauta = {
        "id": None, "esfera": None, "local": None, "casa": None,
        "titulo": None, "ementa": None, "tema": None, "autor": None,
        "situacao": None, "emTramitacao": None,
        "dataApresentacao": None, "dataVotacaoPrevista": None,
        "origem": None, "fonte": None, "linkOficial": None,
        "urlConsultada": None, "coletadoEm": None,
    }
    pauta.update(base)
    pauta.update(campos)
    return pauta


def _de_registro(registro, **campos):
    return _pauta(
        {"fonte": registro["fonte"], "urlConsultada": registro["url"],
         "linkOficial": registro["url"], "coletadoEm": registro["coletado_em"]},
        **campos)


def _pautas_camara(banco):
    pautas = {}
    for r in banco.buscar("camara", "proposicao", limite=100_000):
        d = r["dados"]
        pautas[str(d.get("id"))] = _de_registro(
            r, id=f"camara:{d.get('id')}", esfera="federal", local="Brasil",
            casa="Câmara dos Deputados",
            titulo=_titulo(d.get("siglaTipo"), d.get("numero"), d.get("ano")),
            ementa=d.get("ementa"), tema=d.get("keywords"),
            dataApresentacao=d.get("dataApresentacao"),
            origem="proposicao_recente",
            linkOficial=d.get("uri") or r["url"])
    for r in banco.buscar("camara", "pauta_evento_camara", limite=100_000):
        d = r["dados"]
        prop = d.get("proposicao") or {}
        chave = str(prop.get("id")) if prop.get("id") is not None else r["chave"]
        existente = pautas.get(chave)
        if existente:
            # Agenda oficial enriquece a proposição com a data prevista.
            existente["dataVotacaoPrevista"] = d.get("dataHoraInicio")
            existente["origem"] = "agenda_oficial"
            existente["situacao"] = d.get("situacaoItem") or existente["situacao"]
        else:
            pautas[chave] = _de_registro(
                r, id=f"camara:{chave}", esfera="federal", local="Brasil",
                casa="Câmara dos Deputados",
                titulo=_titulo(prop.get("siglaTipo"), prop.get("numero"),
                               prop.get("ano"), d.get("titulo")),
                ementa=prop.get("ementa"), situacao=d.get("situacaoItem"),
                dataVotacaoPrevista=d.get("dataHoraInicio"),
                origem="agenda_oficial",
                linkOficial=prop.get("uri") or r["url"])
    return list(pautas.values())


def _pautas_senado(banco):
    pautas = {}
    for r in banco.buscar("senado", "materia_senado", limite=100_000):
        d = r["dados"]
        pautas[str(d.get("codigoMateria"))] = _de_registro(
            r, id=f"senado:{d.get('codigoMateria')}", esfera="federal",
            local="Brasil", casa="Senado Federal",
            titulo=_titulo(d.get("sigla"), d.get("numero"), d.get("ano")),
            ementa=d.get("ementa"), autor=d.get("autor"),
            emTramitacao=True, origem="proposicao_em_tramitacao")
    for r in banco.buscar("senado", "pauta_agenda_senado", limite=100_000):
        d = r["dados"]
        chave = str(d.get("codigoMateria"))
        data = d.get("data")
        prevista = f"{data}T{d['hora']}" if data and d.get("hora") else data
        existente = pautas.get(chave)
        if existente:
            existente["dataVotacaoPrevista"] = prevista
            existente["origem"] = "agenda_oficial"
        else:
            pautas[chave] = _de_registro(
                r, id=f"senado:{chave}", esfera="federal", local="Brasil",
                casa="Senado Federal",
                titulo=_titulo(d.get("sigla"), d.get("numero"), d.get("ano")),
                ementa=d.get("ementa"), autor=d.get("autor"),
                dataVotacaoPrevista=prevista, origem="agenda_oficial")
    return list(pautas.values())


def _pautas_alep(banco):
    pautas = []
    for r in banco.buscar("alep", "proposicao_estadual", limite=100_000):
        d = r["dados"]
        pautas.append(_de_registro(
            r, id=f"alep:{r['chave']}", esfera="estadual", local="Paraná",
            casa="Assembleia Legislativa do Paraná (ALEP)",
            titulo=_titulo("Proposição", d.get("numero"), d.get("ano")),
            ementa=d.get("ementa"), tema=d.get("tema"), autor=d.get("autor"),
            situacao=d.get("status") or d.get("localAtual"),
            dataApresentacao=d.get("dataApresentacao"),
            dataVotacaoPrevista=d.get("dataVotacaoPrevista"),
            origem="proposicao_em_tramitacao"))
    return pautas


def _pautas_municipal(banco, fonte, local, casa):
    # Ordem do dia (se coletada) dá a data prevista por matéria.
    previstas = {}
    for r in banco.buscar(fonte, "ordem_dia_municipal", limite=100_000):
        d = r["dados"]
        if d.get("materiaId") is not None and d.get("dataOrdem"):
            previstas[str(d["materiaId"])] = d["dataOrdem"]
    pautas = []
    for r in banco.buscar(fonte, "materia_municipal", limite=100_000):
        d = r["dados"]
        prevista = previstas.get(str(d.get("id")))
        pautas.append(_de_registro(
            r, id=f"{fonte}:{r['chave']}", esfera="municipal", local=local,
            casa=casa,
            titulo=_titulo("Matéria", d.get("numero"), d.get("ano")),
            ementa=d.get("ementa"), tema=d.get("tema"),
            emTramitacao=d.get("emTramitacao"),
            dataApresentacao=d.get("dataApresentacao"),
            dataVotacaoPrevista=prevista,
            origem="agenda_oficial" if prevista else "proposicao_em_tramitacao"))
    return pautas


def _status_fonte(banco, fonte):
    ultima = banco.ultima_coleta(fonte)
    if not ultima:
        return "nunca_coletou"
    return ultima["status"]  # ok | erro | sem_chave | sem_fonte


def _ordenar(pautas):
    com_data = sorted(
        (p for p in pautas if p["dataVotacaoPrevista"]),
        key=lambda p: str(p["dataVotacaoPrevista"]))
    sem_data = sorted(
        (p for p in pautas if not p["dataVotacaoPrevista"]),
        key=lambda p: str(p["dataApresentacao"] or ""), reverse=True)
    return com_data + sem_data


# Chaves de porEsfera que cada robô de esfera publica no seu arquivo.
_CHAVES_POR_ESFERA = {
    "federal": ("federal",),
    "estadual": ("estadual",),
    "municipal": ("municipalMaringa", "municipalPaicandu"),
}


def gerar_pautas(banco: Banco, esfera: str = None) -> dict:
    """Pautas de uma esfera (federal/estadual/municipal) ou, sem esfera,
    das três juntas (compatibilidade local)."""
    if esfera is not None and esfera not in _CHAVES_POR_ESFERA:
        raise ValueError(f"esfera desconhecida: {esfera!r} "
                         "(use federal, estadual ou municipal)")
    federal = _pautas_camara(banco) + _pautas_senado(banco)
    estadual = _pautas_alep(banco)
    maringa = _pautas_municipal(
        banco, "maringa", "Maringá", "Câmara Municipal de Maringá")
    paicandu = _pautas_municipal(
        banco, "paicandu", "Paiçandu", "Câmara Municipal de Paiçandu")
    por_esfera_todas = {"federal": federal, "estadual": estadual,
                        "municipal": maringa + paicandu}
    selecionadas = (por_esfera_todas[esfera] if esfera
                    else federal + estadual + maringa + paicandu)
    todas = _ordenar(selecionadas)

    def bloco(pautas, fontes, limitacao, aviso_vazio):
        bloco_ = {
            "total": len(pautas),
            "comDataVotacaoPrevista": sum(
                1 for p in pautas if p["dataVotacaoPrevista"]),
            "statusFontes": {f: _status_fonte(banco, f) for f in fontes},
            "limitacao": limitacao,
        }
        if not pautas:
            bloco_["aviso"] = aviso_vazio
        return bloco_

    por_esfera = {
        "federal": bloco(
            federal, ["camara", "senado"], LIMITACOES["federal"],
            "nenhuma pauta federal coletada ainda — rode: "
            "python3 robo.py federal"),
        "estadual": bloco(
            estadual, ["alep"], LIMITACOES["estadual"],
            "nenhuma pauta estadual coletada ainda — rode: "
            "python3 robo.py estadual (endpoint a confirmar, ver limitação)"),
        "municipalMaringa": bloco(
            maringa, ["maringa"], LIMITACOES["municipalMaringa"],
            "nenhuma pauta de Maringá coletada ainda — rode: "
            "python3 robo.py municipal"),
        "municipalPaicandu": bloco(
            paicandu, ["paicandu"], LIMITACOES["municipalPaicandu"],
            "sem pautas de Paiçandu: nenhuma API/dado aberto "
            "legislativo localizado em 28/12/2026 — acompanhar pelo "
            "site oficial https://cmpaicandu.pr.gov.br"),
    }
    if esfera:
        por_esfera = {chave: por_esfera[chave]
                      for chave in _CHAVES_POR_ESFERA[esfera]}

    return {
        "geradoEm": agora_iso(),
        "esfera": esfera or "todas",
        "regra": ("Pauta só de proposição/agenda oficial coletada, com "
                  "fonte, link e data de coleta. Data de votação prevista "
                  "só quando a agenda oficial dá. Esfera vazia = sem "
                  "coleta/sem fonte, nunca pauta inventada."),
        "total": len(todas),
        "paginacao": {
            "tamanhoPagina": TAMANHO_PAGINA,
            "totalItens": len(todas),
            "totalPaginas": (len(todas) + TAMANHO_PAGINA - 1) // TAMANHO_PAGINA,
            "ordenacao": ("data de votação prevista (agenda oficial) "
                          "primeiro, mais próxima antes; depois "
                          "apresentação mais recente"),
        },
        "porEsfera": por_esfera,
        "itens": todas,
    }


def nome_arquivo_pautas(esfera: str = None) -> str:
    return f"pautas-{esfera}.json" if esfera else "pautas.json"


def escrever_pautas(banco: Banco, dados_dir: Path, esfera: str = None) -> Path:
    destino = dados_dir / nome_arquivo_pautas(esfera)
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(
        json.dumps(gerar_pautas(banco, esfera), ensure_ascii=False, indent=2),
        encoding="utf-8")
    return destino
