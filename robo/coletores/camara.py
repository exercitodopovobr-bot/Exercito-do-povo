"""Câmara dos Deputados — Dados Abertos (API pública, sem chave).

Base: https://dadosabertos.camara.leg.br/api/v2
Busca: proposições recentes (pautas), votações recentes com votos nominais
das mais novas e a lista de deputados em exercício.
Documentação oficial: https://dadosabertos.camara.leg.br/swagger/api.html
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
                "dataApresentacao": item.get("dataApresentacao"),
                "uri": item.get("uri"),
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

        # 1) Proposições apresentadas nos últimos 60 dias (pautas recentes).
        inicio = (hoje_brasilia() - timedelta(days=60)).isoformat()
        url = (f"{BASE}/proposicoes?dataApresentacaoInicio={inicio}"
               "&itens=100&ordem=DESC&ordenarPor=id")
        try:
            resposta, _ = buscar(url)
            resultado.registros += parse_proposicoes(resposta, url)
        except ErroFonte as e:
            falhas.append(f"proposições: {e.mensagem}")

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
