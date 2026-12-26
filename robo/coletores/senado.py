"""Senado Federal — Dados Abertos (sem chave).

Base: https://legis.senado.leg.br/dadosabertos
Busca: matérias em tramitação, votações do Plenário dos últimos 60 dias e
senadores em exercício. A API devolve JSON quando pedimos Accept: application/json;
a estrutura é aninhada e varia por serviço, por isso o parser procura as listas
conhecidas e guarda o item como veio (sem reescrever campo).
Documentação oficial: https://legis.senado.leg.br/dadosabertos/docs/
"""

from __future__ import annotations

from datetime import timedelta

from .base import Coletor, Contexto, ErroFonte, Resultado, Registro, hoje_brasilia

BASE = "https://legis.senado.leg.br/dadosabertos"


def _achar_lista(objeto, chaves):
    """Procura, em profundidade, a primeira lista guardada numa das chaves.
    A estrutura do Senado aninha (Materias > Materia > [...]): por isso a
    busca desce antes de aceitar um objeto único como se fosse a lista."""
    if isinstance(objeto, dict):
        for chave in chaves:
            if isinstance(objeto.get(chave), list):
                return objeto[chave]
        for valor in objeto.values():
            achado = _achar_lista(valor, chaves)
            if achado is not None:
                return achado
        for chave in chaves:  # item único vem como objeto, não lista
            if isinstance(objeto.get(chave), dict):
                return [objeto[chave]]
    elif isinstance(objeto, list):
        for valor in objeto:
            achado = _achar_lista(valor, chaves)
            if achado is not None:
                return achado
    return None


def _resumo_materia(item):
    ident = item.get("IdentificacaoMateria") or item
    return {
        "codigoMateria": ident.get("CodigoMateria"),
        "sigla": ident.get("SiglaSubtipoMateria") or ident.get("SiglaMateria"),
        "numero": ident.get("NumeroMateria"),
        "ano": ident.get("AnoMateria"),
        "ementa": (item.get("DadosBasicosMateria") or {}).get("EmentaMateria")
                  or item.get("EmentaMateria"),
        "autor": ident.get("NomeAutor"),
        "original": item,
    }


def parse_materias(resposta, url, limite=1000):
    itens = _achar_lista(resposta, ["Materia", "Materias"])
    if itens is None:
        raise ErroFonte("resposta do Senado sem a lista de matérias esperada", url)
    registros, cortou = [], False
    for item in itens:
        if not isinstance(item, dict):
            continue
        dados = _resumo_materia(item)
        if dados["codigoMateria"] is None:
            continue
        if len(registros) >= limite:
            cortou = True
            break
        registros.append(Registro("materia_senado", str(dados["codigoMateria"]), dados, url))
    return registros, cortou


def parse_votacoes(resposta, url):
    itens = _achar_lista(resposta, ["Votacao", "Votacoes"])
    if itens is None:
        raise ErroFonte("resposta do Senado sem a lista de votações esperada", url)
    registros = []
    for item in itens:
        if not isinstance(item, dict):
            continue
        chave = (item.get("CodigoSessaoVotacao") or item.get("CodigoVotacao")
                 or item.get("DataSessao") or "")
        registros.append(Registro(
            "votacao_senado", str(chave),
            {
                "codigo": chave,
                "dataSessao": item.get("DataSessao"),
                "descricao": item.get("DescricaoVotacao"),
                "materia": item.get("Materia") or item.get("IdentificacaoMateria"),
                "resultado": item.get("Resultado") or item.get("DescricaoResultado"),
                "original": item,
            },
            url,
        ))
    return registros


def parse_senadores(resposta, url):
    itens = _achar_lista(resposta, ["Parlamentar", "Parlamentares"])
    if itens is None:
        raise ErroFonte("resposta do Senado sem a lista de senadores esperada", url)
    registros = []
    for item in itens:
        if not isinstance(item, dict):
            continue
        ident = item.get("IdentificacaoParlamentar") or item
        codigo = ident.get("CodigoParlamentar")
        if codigo is None:
            continue
        registros.append(Registro(
            "senador", str(codigo),
            {
                "codigo": codigo,
                "nome": ident.get("NomeParlamentar"),
                "nomeCompleto": ident.get("NomeCompletoParlamentar"),
                "siglaPartido": ident.get("SiglaPartidoParlamentar"),
                "uf": ident.get("UfParlamentar"),
                "urlFoto": ident.get("UrlFotoParlamentar"),
                "original": item,
            },
            url,
        ))
    return registros


class ColetorSenado(Coletor):
    nome = "senado"
    titulo = "Senado Federal"
    fonte_oficial = "Dados Abertos do Senado — https://legis.senado.leg.br/dadosabertos"
    frequencia = "diária"

    def coletar(self, ctx: Contexto) -> Resultado:
        resultado = Resultado()
        falhas = []

        def buscar(url):
            resultado.urls_consultadas.append(url)
            return ctx.baixar_json(url)

        url = f"{BASE}/materia/tramitando"
        try:
            resposta, _ = buscar(url)
            materias, cortou = parse_materias(resposta, url)
            resultado.registros += materias
            if cortou:
                resultado.avisos.append(
                    "matérias em tramitação passaram do teto de 1000 nesta coleta; "
                    "o restante fica para a próxima rodada")
        except ErroFonte as e:
            falhas.append(f"matérias: {e.mensagem}")

        fim = hoje_brasilia()
        inicio = fim - timedelta(days=60)
        url = (f"{BASE}/plenario/lista/votacao/"
               f"{inicio:%Y%m%d}/{fim:%Y%m%d}")
        try:
            resposta, _ = buscar(url)
            resultado.registros += parse_votacoes(resposta, url)
        except ErroFonte as e:
            falhas.append(f"votações: {e.mensagem}")

        url = f"{BASE}/senador/lista/atual"
        try:
            resposta, _ = buscar(url)
            resultado.registros += parse_senadores(resposta, url)
        except ErroFonte as e:
            falhas.append(f"senadores: {e.mensagem}")

        if not resultado.registros:
            raise ErroFonte("nenhum dado do Senado foi coletado. " + " | ".join(falhas),
                            resultado.urls_consultadas[0] if resultado.urls_consultadas else BASE)
        resultado.avisos += [f"parte não coletada — {f}" for f in falhas]
        return resultado
