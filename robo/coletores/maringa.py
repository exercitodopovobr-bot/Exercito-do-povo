"""Câmara Municipal de Maringá — SAPL (Interlegis), dado aberto legislativo.

Fonte oficial (pesquisada em 28/12/2026): https://sapl.cmm.pr.gov.br
(páginas de parlamentar/matérias atualizadas na data, com menção a
OpenAPI). O SAPL padrão expõe API REST em /api/ — matérias em
/api/materia/materialegislativa/ e parlamentares em
/api/parlamentares/parlamentar/, no formato paginado do Django REST
Framework: {"count": N, "next": url|null, "previous": ..., "results": [...]}.

Coletor defensivo: valida esse formato antes de gravar qualquer coisa.
Se a API não responder ou responder fora do formato, o erro é registrado
com a evidência e nenhum dado é inventado. Para apontar para outra base
SAPL (ex.: se a Câmara mudar de endereço), definir SAPL_MARINGA_BASE.

Agenda/pauta: tenta também sessões plenárias e ordem do dia do SAPL
(/api/sessao/sessaoplenaria/ e /api/sessao/ordemdia/ — modelos
SessaoPlenaria/OrdemDia do SAPL/Interlegis). É melhor esforço: se o
recurso não existir nessa instalação, vira aviso e as pautas municipais
saem das matérias em tramitação, sem data de votação prevista chutada.
Matérias: SAPL_PAGINAS_MATERIAS páginas de 50 (padrão 10).

Os parsers aceitam `local` para o coletor de Paiçandu reusar o mesmo
formato se um dia a Câmara de lá publicar um SAPL/API equivalente.
"""

from __future__ import annotations

import os

from .base import Coletor, Contexto, ErroFonte, Resultado, Registro

BASE = "https://sapl.cmm.pr.gov.br"
MAX_PAGINAS_MATERIAS = 10      # 10 x 50 = até 500 matérias mais recentes
MAX_PAGINAS_PARLAMENTARES = 3
MAX_PAGINAS_AGENDA = 3


def _resultados(resposta, url):
    """Valida o formato paginado do DRF usado pelo SAPL."""
    if not isinstance(resposta, dict) or not isinstance(resposta.get("results"), list):
        raise ErroFonte(
            "resposta do SAPL sem a lista 'results' do formato paginado "
            "esperado (count/next/results)", url)
    return resposta["results"], resposta.get("next")


def parse_materias_sapl(resposta, url, local="Maringá"):
    itens, proxima = _resultados(resposta, url)
    registros = []
    for item in itens:
        if not isinstance(item, dict):
            continue
        registros.append(Registro(
            tipo="materia_municipal",
            chave=str(item.get("id") if item.get("id") is not None
                      else f"{item.get('numero')}/{item.get('ano')}"),
            dados={
                "nivel": "municipal",
                "local": local,
                "id": item.get("id"),
                "tipo": item.get("tipo"),
                "numero": item.get("numero"),
                "ano": item.get("ano"),
                "dataApresentacao": item.get("data_apresentacao"),
                "ementa": item.get("ementa"),
                "emTramitacao": item.get("em_tramitacao"),
                "tema": item.get("tema") or item.get("assunto"),
            },
            url=url,
        ))
    return registros, proxima


def parse_parlamentares_sapl(resposta, url, local="Maringá"):
    itens, proxima = _resultados(resposta, url)
    registros = []
    for item in itens:
        if not isinstance(item, dict):
            continue
        registros.append(Registro(
            tipo="vereador",
            chave=str(item.get("id") if item.get("id") is not None
                      else item.get("nome_parlamentar")),
            dados={
                "nivel": "municipal",
                "local": local,
                "id": item.get("id"),
                "nomeParlamentar": item.get("nome_parlamentar"),
                "nomeCompleto": item.get("nome_completo"),
                "ativo": item.get("ativo"),
                "email": item.get("email"),
            },
            url=url,
        ))
    return registros, proxima


def parse_sessoes_sapl(resposta, url, local="Maringá"):
    """Sessões plenárias do SAPL (agenda oficial da Câmara)."""
    itens, proxima = _resultados(resposta, url)
    registros = []
    for item in itens:
        if not isinstance(item, dict):
            continue
        registros.append(Registro(
            tipo="sessao_municipal",
            chave=str(item.get("id")),
            dados={
                "nivel": "municipal", "local": local,
                "id": item.get("id"),
                "numero": item.get("numero"),
                "tipo": item.get("tipo"),
                "dataInicio": item.get("data_inicio"),
                "horaInicio": item.get("hora_inicio"),
                "uploadPauta": item.get("upload_pauta"),
            },
            url=url,
        ))
    return registros, proxima


def parse_ordem_dia_sapl(resposta, url, local="Maringá"):
    """Ordem do dia do SAPL: matéria pautada em sessão (data prevista)."""
    itens, proxima = _resultados(resposta, url)
    registros = []
    for item in itens:
        if not isinstance(item, dict):
            continue
        registros.append(Registro(
            tipo="ordem_dia_municipal",
            chave=str(item.get("id")),
            dados={
                "nivel": "municipal", "local": local,
                "id": item.get("id"),
                "sessaoPlenariaId": item.get("sessao_plenaria"),
                "materiaId": item.get("materia"),
                "dataOrdem": item.get("data_ordem"),
                "numeroOrdem": item.get("numero_ordem"),
                "observacao": item.get("observacao"),
            },
            url=url,
        ))
    return registros, proxima


def coletar_sapl(ctx, resultado, base, local, max_paginas_materias=None):
    """Coleta matérias + parlamentares de um SAPL. Levanta ErroFonte se as
    matérias (o coração da esfera) não vierem; parlamentar que falha vira
    aviso, sem derrubar a coleta das matérias."""
    base = base.rstrip("/")

    def paginar(url_inicial, parse, max_paginas):
        registros, url = [], url_inicial
        for _pagina in range(max_paginas):
            resultado.urls_consultadas.append(url)
            resposta, _ = ctx.baixar_json(url)
            novos, proxima = parse(resposta, url, local)
            registros += novos
            # Só segue paginação dentro do próprio domínio oficial.
            if not proxima or not str(proxima).startswith(base):
                break
            url = str(proxima)
        return registros

    if max_paginas_materias is None:
        max_paginas_materias = max(
            1, int(ctx.env.get("SAPL_PAGINAS_MATERIAS") or MAX_PAGINAS_MATERIAS))
    materias = paginar(
        f"{base}/api/materia/materialegislativa/?page_size=50",
        parse_materias_sapl, max_paginas_materias)
    resultado.registros += materias
    if len(materias) >= max_paginas_materias * 50:
        resultado.avisos.append(
            f"matérias de {local} cortadas no teto de "
            f"{max_paginas_materias} páginas de 50 nesta rodada "
            "(aumentar SAPL_PAGINAS_MATERIAS para varrer mais)")

    # Agenda/pauta (melhor esforço): sessões + ordem do dia.
    for recurso, parse, rotulo in (
            ("sessao/sessaoplenaria", parse_sessoes_sapl, "sessões plenárias"),
            ("sessao/ordemdia", parse_ordem_dia_sapl, "ordem do dia")):
        try:
            resultado.registros += paginar(
                f"{base}/api/{recurso}/?page_size=50", parse, MAX_PAGINAS_AGENDA)
        except ErroFonte as e:
            resultado.avisos.append(
                f"{rotulo} de {local} não coletadas do SAPL "
                f"({e.mensagem}); pautas saem das matérias em tramitação, "
                "sem data de votação prevista")

    try:
        resultado.registros += paginar(
            f"{base}/api/parlamentares/parlamentar/?page_size=50",
            parse_parlamentares_sapl, MAX_PAGINAS_PARLAMENTARES)
    except ErroFonte as e:
        resultado.avisos.append(
            f"vereadores de {local} não coletados: {e.mensagem} ({e.url})")
    return resultado


class ColetorMaringa(Coletor):
    nome = "maringa"
    titulo = "Câmara Municipal de Maringá (SAPL)"
    fonte_oficial = f"SAPL da Câmara de Maringá — {BASE}/api/"
    frequencia = "diária"

    def coletar(self, ctx: Contexto) -> Resultado:
        base = (ctx.env.get("SAPL_MARINGA_BASE")
                or os.environ.get("SAPL_MARINGA_BASE") or BASE)
        resultado = Resultado()
        try:
            return coletar_sapl(ctx, resultado, base, "Maringá")
        except ErroFonte as e:
            raise ErroFonte(
                f"matérias da Câmara de Maringá não coletadas do SAPL: "
                f"{e.mensagem}. Confirmar se a API REST do SAPL está ativa "
                f"em {base}/api/ (documentação/OpenAPI no próprio SAPL).",
                e.url or base)
