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
from .linguagem import explicar_pauta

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
        "ALEP: proposições do webservice oficial (ano atual e anterior; "
        "tipos legislativos em tramitação até o teto ALEP_PAUTAS_LIMITE, "
        "mais as proposições das votações nominais coletadas). Data "
        "prevista só aparece se a fonte mandar o campo."),
    "municipalMaringa": (
        "Maringá (SAPL): matérias legislativas em tramitação dos "
        "últimos 365 dias até o teto SAPL_PAUTAS_LIMITE, mais as "
        "matérias das votações nominais coletadas; sessões/ordem do "
        "dia dão a data prevista quando a fonte traz."),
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
        "situacao": None, "situacaoOficial": None, "localAtual": None,
        "resultadoOficial": None, "emTramitacao": None,
        "tituloComum": None, "codigoOficial": None, "explicacao": None,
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


def _com_explicacao(pauta, **campos):
    """Anexa título comum + explicação fiel à ementa oficial.

    O título oficial/código continua guardado; quem exibe usa
    tituloComum e mostra codigoOficial pequeno. Autor/situação que a
    fonte não deu ficam ditos como não informados, nunca chutados."""
    explicacao = explicar_pauta(
        ementa=pauta.get("ementa"),
        autor=pauta.get("autor"),
        situacao_oficial=pauta.get("situacaoOficial") or pauta.get("situacao"),
        local_atual=pauta.get("localAtual"),
        data_prevista=pauta.get("dataVotacaoPrevista"),
        em_tramitacao=pauta.get("emTramitacao"),
        resultado=pauta.get("resultadoOficial"),
        **campos)
    pauta["explicacao"] = explicacao
    pauta["tituloComum"] = explicacao["tituloComum"]
    pauta["codigoOficial"] = explicacao["codigoOficial"]
    if explicacao.get("ementaOficial"):
        pauta["ementa"] = explicacao["ementaOficial"]
    if not pauta.get("autor"):
        pauta["autor"] = explicacao["autor"]
    return pauta


def _campo_aninhado(objeto, chaves):
    if isinstance(objeto, dict):
        for chave in chaves:
            valor = objeto.get(chave)
            if isinstance(valor, str) and valor.strip():
                return valor.strip()
        for valor in objeto.values():
            achado = _campo_aninhado(valor, chaves)
            if achado:
                return achado
    elif isinstance(objeto, list):
        for valor in objeto:
            achado = _campo_aninhado(valor, chaves)
            if achado:
                return achado
    return None


def _pautas_camara(banco):
    detalhes = {str(r["dados"].get("id")): r["dados"] for r in
                banco.buscar("camara", "proposicao_detalhe_camara",
                             limite=100_000)}
    autores = {str(r["dados"].get("id")): r["dados"] for r in
               banco.buscar("camara", "autores_proposicao_camara",
                            limite=100_000)}
    pautas = {}
    for r in banco.buscar("camara", "proposicao", limite=100_000):
        d = r["dados"]
        detalhe = detalhes.get(str(d.get("id")), {})
        autor = (autores.get(str(d.get("id")), {}) or {}).get("autor")
        pauta = _de_registro(
            r, id=f"camara:{d.get('id')}", esfera="federal", local="Brasil",
            casa="Câmara dos Deputados",
            titulo=_titulo(d.get("siglaTipo"), d.get("numero"), d.get("ano")),
            ementa=detalhe.get("ementa") or d.get("ementa"),
            tema=detalhe.get("keywords") or d.get("keywords"),
            autor=autor,
            situacaoOficial=detalhe.get("situacao"),
            localAtual=detalhe.get("localAtual"),
            dataApresentacao=(detalhe.get("dataApresentacao")
                              or d.get("dataApresentacao")),
            origem="proposicao_recente",
            linkOficial=detalhe.get("urlInteiroTeor") or detalhe.get("uri")
            or d.get("uri") or r["url"])
        pautas[str(d.get("id"))] = _com_explicacao(
            pauta, tipo=d.get("siglaTipo") or detalhe.get("descricaoTipo"),
            numero=d.get("numero"), ano=d.get("ano"),
            ementa_detalhada=(detalhe.get("ementaDetalhada")
                              or d.get("ementaDetalhada")),
            relacionada=detalhe.get("relacionada"))
    for r in banco.buscar("camara", "pauta_evento_camara", limite=100_000):
        d = r["dados"]
        prop = d.get("proposicao") or {}
        chave = str(prop.get("id")) if prop.get("id") is not None else r["chave"]
        existente = pautas.get(chave)
        if existente:
            # Agenda oficial enriquece a proposição com a data prevista.
            existente["dataVotacaoPrevista"] = d.get("dataHoraInicio")
            existente["origem"] = "agenda_oficial"
            if d.get("situacaoItem"):
                existente["situacaoOficial"] = d.get("situacaoItem")
            detalhe = detalhes.get(chave, {})
            _com_explicacao(
                existente,
                tipo=prop.get("siglaTipo") or detalhe.get("siglaTipo"),
                numero=prop.get("numero") or detalhe.get("numero"),
                ano=prop.get("ano") or detalhe.get("ano"),
                ementa_detalhada=detalhe.get("ementaDetalhada"),
                relacionada=detalhe.get("relacionada"))
        else:
            detalhe = detalhes.get(chave, {})
            autor = (autores.get(chave, {}) or {}).get("autor")
            pauta = _de_registro(
                r, id=f"camara:{chave}", esfera="federal", local="Brasil",
                casa="Câmara dos Deputados",
                titulo=_titulo(prop.get("siglaTipo"), prop.get("numero"),
                               prop.get("ano"), d.get("titulo")),
                ementa=detalhe.get("ementa") or prop.get("ementa"),
                tema=detalhe.get("keywords"), autor=autor,
                situacaoOficial=d.get("situacaoItem") or detalhe.get("situacao"),
                localAtual=detalhe.get("localAtual"),
                dataApresentacao=detalhe.get("dataApresentacao"),
                dataVotacaoPrevista=d.get("dataHoraInicio"),
                origem="agenda_oficial",
                linkOficial=detalhe.get("urlInteiroTeor")
                or detalhe.get("uri") or prop.get("uri") or r["url"])
            pautas[chave] = _com_explicacao(
                pauta, tipo=prop.get("siglaTipo") or detalhe.get("siglaTipo"),
                numero=prop.get("numero") or detalhe.get("numero"),
                ano=prop.get("ano") or detalhe.get("ano"),
                titulo_oficial=d.get("titulo"),
                ementa_detalhada=detalhe.get("ementaDetalhada"),
                relacionada=detalhe.get("relacionada"))
    return list(pautas.values())


def _pautas_senado(banco):
    pautas = {}
    for r in banco.buscar("senado", "materia_senado", limite=100_000):
        d = r["dados"]
        pauta = _de_registro(
            r, id=f"senado:{d.get('codigoMateria')}", esfera="federal",
            local="Brasil", casa="Senado Federal",
            titulo=_titulo(d.get("sigla"), d.get("numero"), d.get("ano")),
            ementa=d.get("ementa"), autor=d.get("autor"),
            situacaoOficial=d.get("situacao"),
            localAtual=d.get("localAtual"),
            emTramitacao=True, origem="proposicao_em_tramitacao")
        pautas[str(d.get("codigoMateria"))] = _com_explicacao(
            pauta, tipo=d.get("sigla"), numero=d.get("numero"),
            ano=d.get("ano"))
    for r in banco.buscar("senado", "pauta_agenda_senado", limite=100_000):
        d = r["dados"]
        chave = str(d.get("codigoMateria"))
        data = d.get("data")
        prevista = f"{data}T{d['hora']}" if data and d.get("hora") else data
        existente = pautas.get(chave)
        if existente:
            existente["dataVotacaoPrevista"] = prevista
            existente["origem"] = "agenda_oficial"
            _com_explicacao(
                existente, tipo=d.get("sigla"), numero=d.get("numero"),
                ano=d.get("ano"))
        else:
            original = d.get("original") or {}
            pauta = _de_registro(
                r, id=f"senado:{chave}", esfera="federal",
                local="Brasil", casa="Senado Federal",
                titulo=_titulo(d.get("sigla"), d.get("numero"), d.get("ano")),
                ementa=d.get("ementa"), autor=d.get("autor"),
                situacaoOficial=_campo_aninhado(original, [
                    "DescricaoSituacaoMateria", "DescricaoSituacao",
                    "SituacaoAtualMateria",
                    "DescricaoIdentificacaoSituacao"]),
                localAtual=_campo_aninhado(original, [
                    "DescricaoLocalMateria", "LocalAtualMateria",
                    "NomeLocalMateria", "SiglaLocalMateria"]),
                dataVotacaoPrevista=prevista, origem="agenda_oficial")
            pautas[chave] = _com_explicacao(
                pauta, tipo=d.get("sigla"), numero=d.get("numero"),
                ano=d.get("ano"))
    return list(pautas.values())


def _pautas_alep(banco):
    pautas = []
    for r in banco.buscar("alep", "proposicao_estadual", limite=100_000):
        d = r["dados"]
        pauta = _de_registro(
            r, id=f"alep:{r['chave']}", esfera="estadual", local="Paraná",
            casa="Assembleia Legislativa do Paraná (ALEP)",
            titulo=_titulo(d.get("tipoProposicao") or "Proposição",
                           d.get("numero"), d.get("ano")),
            ementa=d.get("ementa"), tema=d.get("tema"), autor=d.get("autor"),
            situacaoOficial=d.get("status"),
            localAtual=d.get("localAtual"),
            emTramitacao=(str(d.get("status") or "").upper() == "TRAMITANDO"),
            dataApresentacao=d.get("dataApresentacao"),
            dataVotacaoPrevista=d.get("dataVotacaoPrevista"),
            origem="proposicao_em_tramitacao")
        pautas.append(_com_explicacao(
            pauta, tipo=d.get("tipoProposicao"), numero=d.get("numero"),
            ano=d.get("ano")))
    return pautas


def _pautas_municipal(banco, fonte, local, casa):
    # Ordem do dia (se coletada) dá a data prevista por matéria.
    previstas = {}
    for r in banco.buscar(fonte, "ordem_dia_municipal", limite=100_000):
        d = r["dados"]
        if d.get("materiaId") is not None and d.get("dataOrdem"):
            previstas[str(d["materiaId"])] = d["dataOrdem"]
    tipos = {r["dados"].get("id"): r["dados"] for r in
             banco.buscar(fonte, "tipo_materia_municipal", limite=100_000)}
    autores = {}
    for r in banco.buscar(fonte, "autoria_municipal", limite=100_000):
        d = r["dados"]
        if d.get("nomeAutor"):
            autores.setdefault(d.get("materiaId"), []).append(
                (0 if d.get("primeiroAutor") else 1, d["nomeAutor"]))
    resultados = {r["dados"].get("id"): r["dados"].get("nome") for r in
                  banco.buscar(fonte, "resultado_votacao_municipal",
                               limite=100_000)}
    # Resultado da votação nominal mais recente de cada matéria.
    resultado_por_materia = {}
    for r in banco.buscar(fonte, "votacao_municipal", limite=100_000):
        d = r["dados"]
        resultado = resultados.get(d.get("resultadoId"))
        if d.get("materiaId") is None or not resultado:
            continue
        atual = resultado_por_materia.get(d["materiaId"])
        if not atual or str(d.get("dataHora") or "") > atual[0]:
            resultado_por_materia[d["materiaId"]] = (
                str(d.get("dataHora") or ""), resultado)
    pautas = []
    for r in banco.buscar(fonte, "materia_municipal", limite=100_000):
        d = r["dados"]
        prevista = previstas.get(str(d.get("id")))
        tipo = tipos.get(d.get("tipo")) or {}
        nomes_autores = [nome for _ordem, nome in
                         sorted(autores.get(d.get("id"), []))]
        resultado = resultado_por_materia.get(d.get("id"), (None, None))[1]
        if not resultado and isinstance(d.get("resultado"), str):
            resultado = d.get("resultado")
        if not resultado and d.get("resultado") in resultados:
            resultado = resultados[d.get("resultado")]
        pauta = _de_registro(
            r, id=f"{fonte}:{r['chave']}", esfera="municipal", local=local,
            casa=casa,
            titulo=d.get("tituloOficial") or _titulo(
                tipo.get("sigla") or "Matéria", d.get("numero"), d.get("ano")),
            ementa=d.get("ementa"), tema=d.get("tema"),
            autor=", ".join(nomes_autores) if nomes_autores else None,
            situacaoOficial=resultado,
            resultadoOficial=(resultado if resultado in
                              ("Aprovado", "Rejeitado") else None),
            emTramitacao=d.get("emTramitacao"),
            dataApresentacao=d.get("dataApresentacao"),
            dataVotacaoPrevista=prevista,
            origem="agenda_oficial" if prevista else "proposicao_em_tramitacao",
            linkOficial=(f"https://sapl.cmm.pr.gov.br/materia/{d.get('id')}"
                         if fonte == "maringa" and d.get("id") is not None
                         else r["url"]))
        pautas.append(_com_explicacao(
            pauta, tipo=tipo.get("sigla") or tipo.get("descricao"),
            numero=d.get("numero"), ano=d.get("ano"),
            titulo_oficial=d.get("tituloOficial")))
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
