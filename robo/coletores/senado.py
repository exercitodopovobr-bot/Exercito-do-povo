"""Senado Federal — Dados Abertos (sem chave).

Base: https://legis.senado.leg.br/dadosabertos
Busca: matérias em tramitação, agenda do Plenário do mês atual e do
próximo (/plenario/agenda/mes/{AAAAMM}.json — sessões com a pauta de
matérias previstas; é daí que sai a data de votação prevista),
votações do Plenário dos últimos 60 dias e senadores em exercício.
A API devolve JSON quando pedimos Accept: application/json;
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


def _materias_da_sessao(objeto, achadas=None):
    """Matérias citadas dentro de uma sessão da agenda (estrutura aninhada
    e variável): qualquer objeto com CodigoMateria vira item de pauta,
    guardado como veio."""
    achadas = [] if achadas is None else achadas
    if isinstance(objeto, dict):
        if objeto.get("CodigoMateria") is not None:
            achadas.append(objeto)
        for valor in objeto.values():
            _materias_da_sessao(valor, achadas)
    elif isinstance(objeto, list):
        for valor in objeto:
            _materias_da_sessao(valor, achadas)
    return achadas


def parse_agenda(resposta, url):
    """Agenda do Plenário: uma pauta por matéria prevista em cada sessão.
    Sessão sem matéria identificável vira registro da sessão (agenda
    existe, pauta não detalhada na resposta) — nada é inventado."""
    sessoes = _achar_lista(resposta, ["Sessao", "Sessoes", "Reuniao", "Reunioes"])
    if sessoes is None:
        raise ErroFonte("resposta do Senado sem a lista de sessões da agenda esperada", url)
    registros = []
    for sessao in sessoes:
        if not isinstance(sessao, dict):
            continue
        codigo = (sessao.get("CodigoSessao") or sessao.get("Codigo")
                  or sessao.get("DataSessao") or sessao.get("Data") or "")
        data = sessao.get("DataSessao") or sessao.get("Data")
        hora = sessao.get("HoraSessao") or sessao.get("Hora")
        materias = _materias_da_sessao(sessao)
        if not materias:
            registros.append(Registro(
                "agenda_senado", str(codigo),
                {"codigo": codigo, "data": data, "hora": hora,
                 "tipo": sessao.get("DescricaoTipoSessao") or sessao.get("TipoSessao"),
                 "situacao": sessao.get("SituacaoSessao") or sessao.get("Situacao"),
                 "original": sessao}, url))
            continue
        vistos = set()
        for materia in materias:
            codigo_materia = materia.get("CodigoMateria")
            if codigo_materia in vistos:
                continue
            vistos.add(codigo_materia)
            registros.append(Registro(
                "pauta_agenda_senado", f"{codigo}:{codigo_materia}",
                {"sessaoCodigo": codigo, "data": data, "hora": hora,
                 "tipoSessao": sessao.get("DescricaoTipoSessao") or sessao.get("TipoSessao"),
                 "situacaoSessao": sessao.get("SituacaoSessao") or sessao.get("Situacao"),
                 "codigoMateria": codigo_materia,
                 "sigla": materia.get("SiglaSubtipoMateria") or materia.get("SiglaMateria"),
                 "numero": materia.get("NumeroMateria"),
                 "ano": materia.get("AnoMateria"),
                 "ementa": materia.get("EmentaMateria"),
                 "autor": materia.get("NomeAutor"),
                 "original": materia}, url))
    return registros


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
        limite = max(1, int(ctx.env.get("SENADO_MATERIAS_LIMITE") or 5000))
        try:
            resposta, _ = buscar(url)
            materias, cortou = parse_materias(resposta, url, limite=limite)
            resultado.registros += materias
            if cortou:
                resultado.avisos.append(
                    f"matérias em tramitação passaram do teto de {limite} "
                    "nesta coleta (SENADO_MATERIAS_LIMITE); o restante "
                    "fica para a próxima rodada")
        except ErroFonte as e:
            falhas.append(f"matérias: {e.mensagem}")

        # Agenda do Plenário: mês atual e próximo (pauta prevista oficial).
        hoje = hoje_brasilia()
        meses = [hoje]
        meses.append((hoje.replace(day=28) + timedelta(days=4)).replace(day=1))
        for mes in meses:
            url = f"{BASE}/plenario/agenda/mes/{mes:%Y%m}.json"
            try:
                resposta, _ = buscar(url)
                resultado.registros += parse_agenda(resposta, url)
            except ErroFonte as e:
                resultado.avisos.append(
                    f"agenda do Plenário {mes:%Y-%m} não coletada: {e.mensagem}")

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
