"""Câmara dos Deputados — Dados Abertos (API pública, sem chave).

Base: https://dadosabertos.camara.leg.br/api/v2
Busca: proposições recentes paginadas (pautas), agenda de eventos dos
próximos dias com a pauta oficial de cada evento deliberativo
(/eventos e /eventos/{id}/pauta — é daí que sai a data de votação
prevista), votações recentes com votos nominais das mais novas e a
lista de deputados em exercício.
Documentação oficial: https://dadosabertos.camara.leg.br/swagger/api.html

Ajustes: CAMARA_PROPOSICOES_PAGINAS (padrão 10 páginas de 100),
CAMARA_AGENDA_DIAS (padrão 14 dias à frente).
"""

from __future__ import annotations

from datetime import timedelta

from .base import Coletor, Contexto, ErroFonte, Resultado, Registro, hoje_brasilia

BASE = "https://dadosabertos.camara.leg.br/api/v2"


def _dados(resposta):
    """A API da Câmara devolve {"dados": [...], "links": [...]}."""
    if isinstance(resposta, dict) and isinstance(resposta.get("dados"), list):
        return resposta["dados"]
    raise ErroFonte("resposta da Câmara sem a lista 'dados' esperada")


def _proxima_pagina(resposta):
    for link in (resposta.get("links") or []):
        if link.get("rel") == "next":
            return link.get("href")
    return None


def parse_proposicoes(resposta, url):
    registros = []
    for item in _dados(resposta):
        registros.append(Registro(
            tipo="proposicao",
            chave=str(item.get("id")),
            dados={
                "id": item.get("id"),
                "siglaTipo": item.get("siglaTipo"),
                "numero": item.get("numero"),
                "ano": item.get("ano"),
                "ementa": item.get("ementa"),
                "ementaDetalhada": item.get("ementaDetalhada"),
                "keywords": item.get("keywords"),
                "dataApresentacao": item.get("dataApresentacao"),
                "uri": item.get("uri"),
            },
            url=url,
        ))
    return registros


def parse_eventos(resposta, url):
    """Agenda oficial: sessões/reuniões com data e tipo (deliberativa ou não)."""
    registros = []
    for item in _dados(resposta):
        registros.append(Registro(
            tipo="evento_camara",
            chave=str(item.get("id")),
            dados={
                "id": item.get("id"),
                "dataHoraInicio": item.get("dataHoraInicio"),
                "dataHoraFim": item.get("dataHoraFim"),
                "descricaoTipo": item.get("descricaoTipo"),
                "descricao": item.get("descricao"),
                "situacao": item.get("situacao"),
                "localCamara": item.get("localCamara"),
                "orgaos": item.get("orgaos"),
                "uri": item.get("uri"),
            },
            url=url,
        ))
    return registros


def parse_pauta_evento(resposta, url, evento):
    """Itens da pauta oficial de um evento: proposição + data prevista
    (a data do evento). Guardamos os campos como vieram, sem resumir."""
    registros = []
    for item in _dados(resposta):
        proposicao = item.get("proposicao_") or item.get("proposicao") or {}
        pid = proposicao.get("id") or item.get("idProposicao")
        registros.append(Registro(
            tipo="pauta_evento_camara",
            chave=f"{evento.get('id')}:{pid or item.get('ordem')}",
            dados={
                "eventoId": evento.get("id"),
                "dataHoraInicio": evento.get("dataHoraInicio"),
                "descricaoTipoEvento": evento.get("descricaoTipo"),
                "ordem": item.get("ordem"),
                "titulo": item.get("titulo"),
                "regime": item.get("regime"),
                "situacaoItem": item.get("situacaoItem"),
                "uriVotacao": item.get("uriVotacao"),
                "proposicao": {
                    "id": pid,
                    "siglaTipo": proposicao.get("siglaTipo"),
                    "numero": proposicao.get("numero"),
                    "ano": proposicao.get("ano"),
                    "ementa": proposicao.get("ementa"),
                    "uri": proposicao.get("uri"),
                },
                "original": item,
            },
            url=url,
        ))
    return registros


def parse_votacoes(resposta, url):
    registros = []
    for item in _dados(resposta):
        registros.append(Registro(
            tipo="votacao_camara",
            chave=str(item.get("id")),
            dados={
                "id": item.get("id"),
                "data": item.get("data"),
                "dataHoraRegistro": item.get("dataHoraRegistro"),
                "descricao": item.get("descricao"),
                "siglaOrgao": item.get("siglaOrgao"),
                "aprovacao": item.get("aprovacao"),
                "proposicaoObjeto": item.get("proposicaoObjeto"),
                "uri": item.get("uri"),
            },
            url=url,
        ))
    return registros


def parse_votos(resposta, url, votacao_id):
    """Votos nominais de uma votação + placar contado dos votos oficiais.
    O placar é contagem do que a Câmara publicou, não interpretação."""
    registros, placar = [], {}
    for item in _dados(resposta):
        deputado = item.get("deputado_") or {}
        tipo_voto = item.get("tipoVoto") or "não informado"
        placar[tipo_voto] = placar.get(tipo_voto, 0) + 1
        registros.append(Registro(
            tipo="voto_camara",
            chave=f"{votacao_id}:{deputado.get('id')}",
            dados={
                "votacaoId": votacao_id,
                "tipoVoto": tipo_voto,
                "dataRegistroVoto": item.get("dataRegistroVoto"),
                "deputadoId": deputado.get("id"),
                "deputadoNome": deputado.get("nome"),
                "siglaPartido": deputado.get("siglaPartido"),
                "siglaUf": deputado.get("siglaUf"),
            },
            url=url,
        ))
    return registros, placar


def parse_deputados(resposta, url):
    registros = []
    for item in _dados(resposta):
        registros.append(Registro(
            tipo="deputado",
            chave=str(item.get("id")),
            dados={
                "id": item.get("id"),
                "nome": item.get("nome"),
                "siglaPartido": item.get("siglaPartido"),
                "siglaUf": item.get("siglaUf"),
                "idLegislatura": item.get("idLegislatura"),
                "urlFoto": item.get("urlFoto"),
                "email": item.get("email"),
                "uri": item.get("uri"),
            },
            url=url,
        ))
    return registros


class ColetorCamara(Coletor):
    nome = "camara"
    titulo = "Câmara dos Deputados"
    fonte_oficial = "Dados Abertos da Câmara — https://dadosabertos.camara.leg.br/api/v2"
    frequencia = "diária (votações em dia de sessão, de hora em hora se quiser)"

    def coletar(self, ctx: Contexto) -> Resultado:
        resultado = Resultado()
        falhas = []

        def buscar(url):
            resultado.urls_consultadas.append(url)
            return ctx.baixar_json(url)

        # 1) Proposições apresentadas nos últimos 60 dias (pautas recentes),
        # paginando até o teto — volume registrado em aviso se cortar.
        inicio = (hoje_brasilia() - timedelta(days=60)).isoformat()
        url = (f"{BASE}/proposicoes?dataApresentacaoInicio={inicio}"
               "&itens=100&ordem=DESC&ordenarPor=id")
        teto = max(1, int(ctx.env.get("CAMARA_PROPOSICOES_PAGINAS") or 10))
        try:
            for _pagina in range(teto):
                resposta, _ = buscar(url)
                resultado.registros += parse_proposicoes(resposta, url)
                url = _proxima_pagina(resposta)
                if not url:
                    break
            else:
                resultado.avisos.append(
                    f"proposições da Câmara cortadas no teto de {teto} "
                    "páginas de 100 nesta rodada (aumentar "
                    "CAMARA_PROPOSICOES_PAGINAS para varrer mais)")
        except ErroFonte as e:
            falhas.append(f"proposições: {e.mensagem}")

        # 1b) Agenda dos próximos dias + pauta oficial dos eventos
        # deliberativos (data de votação prevista vem daqui, nunca chutada).
        dias_agenda = max(1, int(ctx.env.get("CAMARA_AGENDA_DIAS") or 14))
        hoje = hoje_brasilia()
        url = (f"{BASE}/eventos?dataInicio={hoje.isoformat()}"
               f"&dataFim={(hoje + timedelta(days=dias_agenda)).isoformat()}"
               "&itens=100&ordem=ASC&ordenarPor=dataHoraInicio")
        eventos = []
        try:
            resposta, _ = buscar(url)
            eventos = parse_eventos(resposta, url)
            resultado.registros += eventos
        except ErroFonte as e:
            falhas.append(f"agenda de eventos: {e.mensagem}")
        deliberativos = [
            e for e in eventos
            if "deliberat" in str(e.dados.get("descricaoTipo") or "").lower()]
        for evento in deliberativos[:30]:
            url_pauta = f"{BASE}/eventos/{evento.dados['id']}/pauta"
            try:
                resposta, _ = buscar(url_pauta)
                resultado.registros += parse_pauta_evento(
                    resposta, url_pauta, evento.dados)
            except ErroFonte as e:
                resultado.avisos.append(
                    f"pauta do evento {evento.dados['id']} não coletada: "
                    f"{e.mensagem}")
        if len(deliberativos) > 30:
            resultado.avisos.append(
                f"agenda da Câmara: {len(deliberativos)} eventos "
                "deliberativos na janela; pauta coletada dos 30 primeiros")

        # 2) Votações recentes + votos nominais das 5 mais novas.
        url = f"{BASE}/votacoes?itens=50&ordem=DESC&ordenarPor=dataHoraRegistro"
        votacoes = []
        try:
            resposta, _ = buscar(url)
            votacoes = parse_votacoes(resposta, url)
            resultado.registros += votacoes
        except ErroFonte as e:
            falhas.append(f"votações: {e.mensagem}")
        for votacao in votacoes[:5]:
            vid = votacao.dados["id"]
            url_votos = f"{BASE}/votacoes/{vid}/votos"
            try:
                resposta, _ = buscar(url_votos)
                votos, placar = parse_votos(resposta, url_votos, vid)
                resultado.registros += votos
                votacao.dados["placarContadoDosVotosNominais"] = placar
            except ErroFonte as e:
                resultado.avisos.append(
                    f"votos da votação {vid} não coletados: {e.mensagem}")

        # 3) Deputados em exercício (pagina até acabar, teto de 10 páginas).
        url = f"{BASE}/deputados?itens=100&ordem=ASC&ordenarPor=nome"
        try:
            for _pagina in range(10):
                resposta, _ = buscar(url)
                resultado.registros += parse_deputados(resposta, url)
                url = _proxima_pagina(resposta)
                if not url:
                    break
        except ErroFonte as e:
            falhas.append(f"deputados: {e.mensagem}")

        if not resultado.registros:
            raise ErroFonte("nenhum dado da Câmara foi coletado. " + " | ".join(falhas),
                            resultado.urls_consultadas[0] if resultado.urls_consultadas else BASE)
        resultado.avisos += [f"parte não coletada — {f}" for f in falhas]
        return resultado
