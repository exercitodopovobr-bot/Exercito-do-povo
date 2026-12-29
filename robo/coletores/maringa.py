"""Câmara Municipal de Maringá — SAPL (Interlegis), dado aberto legislativo.

Fonte oficial: https://sapl.cmm.pr.gov.br/api/ (confirmada em
29/12/2026). Formato real da paginação desta instalação:
{"pagination": {"links": {"next": url|null}, "total_entries": N},
 "results": [...]} — o link "next" vem em http:// e é normalizado
para a base https oficial, só dentro do mesmo host.

O que coleta (tudo estruturado, com fonte/data):
- matérias legislativas em tramitação dos últimos 365 dias (tipos
  legislativos; portaria administrativa fica fora da pauta), mais
  recentes primeiro, teto SAPL_PAUTAS_LIMITE (padrão 300), com tipo
  (sigla/descrição) e autores (materia/autoria em lote);
- vereadores ativos, filiações e partidos (partido na data do voto);
- votações nominais recentes: sessao/registrovotacao dos últimos
  SAPL_VOTACOES_DIAS dias (padrão 180), últimas SAPL_VOTACOES_LIMITE
  (padrão 60), com sessao/votoparlamentar de cada uma, a matéria
  votada e a presença da sessão (sessao/sessaoplenariapresenca via
  ordem do dia). Contagem da ficha é das votações coletadas, rotulada
  como tal — nunca "mandato inteiro" sem coleta inteira.
- sessões e ordem do dia recentes (data prevista oficial).

Paiçandu reusa coletar_sapl se um dia publicar SAPL/API equivalente;
sem base definida, segue sem_fonte honesto (coletores/paicandu.py).
"""

from __future__ import annotations

import os
import re
from datetime import timedelta
from urllib.parse import quote, urlparse

from .base import (Coletor, Contexto, ErroFonte, Resultado, Registro,
                   hoje_brasilia)

BASE = "https://sapl.cmm.pr.gov.br"
MAX_PAGINAS_MATERIAS = 20
LIMITE_PAUTAS_PADRAO = 300
DIAS_VOTACOES_PADRAO = 180
LIMITE_VOTACOES_PADRAO = 60
# Tipos que viram pauta de votação do povo. Portaria (férias de
# servidor etc.) e parecer de inadmissibilidade não são pauta.
SIGLAS_PAUTA = {"PLO", "PLC", "PRE", "PDL", "PELOM", "REQ", "IND",
                "MOC", "MSG", "VETO"}


def _resultados(resposta, url):
    """Valida o formato paginado real do SAPL de Maringá."""
    if not isinstance(resposta, dict) \
            or not isinstance(resposta.get("results"), list):
        raise ErroFonte(
            "resposta do SAPL sem a lista 'results' do formato "
            "paginado esperado (pagination/results)", url)
    proxima = None
    paginacao = resposta.get("pagination")
    if isinstance(paginacao, dict):
        links = paginacao.get("links")
        if isinstance(links, dict):
            proxima = links.get("next")
    return resposta["results"], proxima or resposta.get("next")


def _url_segura(base, url):
    """Só segue paginação no host oficial; http vira a base https."""
    if not url:
        return None
    texto = str(url)
    if texto.startswith(base):
        return texto
    partes = urlparse(texto)
    base_partes = urlparse(base)
    if partes.hostname == base_partes.hostname:
        return base.rstrip("/") + partes.path + (
            "?" + partes.query if partes.query else "")
    return None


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
                "tituloOficial": item.get("__str__"),
                "dataApresentacao": item.get("data_apresentacao"),
                "ementa": item.get("ementa"),
                "emTramitacao": item.get("em_tramitacao"),
                "resultado": item.get("resultado") or None,
                "autoresIds": item.get("autores") or [],
                "textoOriginal": item.get("texto_original"),
                "tema": item.get("tema") or item.get("assunto"),
            },
            url=url,
        ))
    return registros, proxima


def parse_tipos_materia_sapl(resposta, url, local="Maringá"):
    itens, proxima = _resultados(resposta, url)
    return [Registro(
        "tipo_materia_municipal", str(item.get("id")),
        {"nivel": "municipal", "local": local, "id": item.get("id"),
         "sigla": item.get("sigla"), "descricao": item.get("descricao")},
        url) for item in itens if isinstance(item, dict)], proxima


def _nome_autor(descricao):
    """'Autoria: Guilherme Machado - Projeto de Lei...' -> nome.

    O SAPL não expõe tabela de autores por nome; a descrição oficial
    da autoria traz o nome antes do título da matéria. Sem o padrão,
    devolve None (autor não informado, nunca chutado)."""
    texto = str(descricao or "")
    achado = re.match(r"Autoria:\s*(.+?)\s+-\s+", texto)
    return achado.group(1).strip() if achado else None


def parse_autorias_sapl(resposta, url, local="Maringá"):
    itens, proxima = _resultados(resposta, url)
    registros = []
    for item in itens:
        if not isinstance(item, dict):
            continue
        registros.append(Registro(
            "autoria_municipal", str(item.get("id")),
            {"nivel": "municipal", "local": local,
             "id": item.get("id"), "autorId": item.get("autor"),
             "materiaId": item.get("materia"),
             "primeiroAutor": item.get("primeiro_autor"),
             "nomeAutor": _nome_autor(item.get("__str__"))},
            url))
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


def parse_filiacoes_sapl(resposta, url, local="Maringá"):
    itens, proxima = _resultados(resposta, url)
    return [Registro(
        "filiacao_vereador", str(item.get("id")),
        {"nivel": "municipal", "local": local, "id": item.get("id"),
         "parlamentarId": item.get("parlamentar"),
         "partidoId": item.get("partido"),
         "desde": item.get("data"),
         "ate": item.get("data_desfiliacao"),
         "descricao": item.get("__str__")},
        url) for item in itens if isinstance(item, dict)], proxima


def parse_partidos_sapl(resposta, url, local="Maringá"):
    itens, proxima = _resultados(resposta, url)
    return [Registro(
        "partido_municipal", str(item.get("id")),
        {"nivel": "municipal", "local": local, "id": item.get("id"),
         "sigla": item.get("sigla"), "nome": item.get("nome")},
        url) for item in itens if isinstance(item, dict)], proxima


def parse_sessoes_sapl(resposta, url, local="Maringá"):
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
                "resultado": item.get("resultado") or None,
                "observacao": item.get("observacao"),
                "descricao": item.get("__str__"),
            },
            url=url,
        ))
    return registros, proxima


def parse_registros_votacao_sapl(resposta, url, local="Maringá"):
    itens, proxima = _resultados(resposta, url)
    registros = []
    for item in itens:
        if not isinstance(item, dict):
            continue
        registros.append(Registro(
            "votacao_municipal", str(item.get("id")),
            {"nivel": "municipal", "local": local,
             "id": item.get("id"),
             "dataHora": item.get("data_hora"),
             "materiaId": item.get("materia"),
             "ordemId": item.get("ordem"),
             "expedienteId": item.get("expediente"),
             "resultadoId": item.get("tipo_resultado_votacao"),
             "sim": item.get("numero_votos_sim"),
             "nao": item.get("numero_votos_nao"),
             "abstencoes": item.get("numero_abstencoes"),
             "observacao": item.get("observacao") or None,
             "descricao": item.get("__str__")},
            url))
    return registros, proxima


def parse_votos_parlamentar_sapl(resposta, url, local="Maringá"):
    itens, proxima = _resultados(resposta, url)
    registros = []
    for item in itens:
        if not isinstance(item, dict):
            continue
        registros.append(Registro(
            "voto_municipal", str(item.get("id")),
            {"nivel": "municipal", "local": local,
             "id": item.get("id"),
             "votacaoId": item.get("votacao"),
             "parlamentarId": item.get("parlamentar"),
             "voto": item.get("voto"),
             "dataHora": item.get("data_hora"),
             "ordemId": item.get("ordem"),
             "expedienteId": item.get("expediente")},
            url))
    return registros, proxima


def parse_presencas_sapl(resposta, url, local="Maringá"):
    itens, proxima = _resultados(resposta, url)
    return [Registro(
        "presenca_municipal", str(item.get("id")),
        {"nivel": "municipal", "local": local, "id": item.get("id"),
         "sessaoPlenariaId": item.get("sessao_plenaria"),
         "parlamentarId": item.get("parlamentar")},
        url) for item in itens if isinstance(item, dict)], proxima


def parse_resultados_votacao_sapl(resposta, url, local="Maringá"):
    itens, proxima = _resultados(resposta, url)
    return [Registro(
        "resultado_votacao_municipal", str(item.get("id")),
        {"nivel": "municipal", "local": local, "id": item.get("id"),
         "nome": item.get("nome") or item.get("__str__")},
        url) for item in itens if isinstance(item, dict)], proxima


def coletar_sapl(ctx, resultado, base, local, max_paginas_materias=None):
    """Coleta matérias, vereadores e votações nominais de um SAPL.

    Matérias são o coração: se elas falharem, ErroFonte. O resto é
    melhor esforço com aviso — falha parcial nunca derruba o que já
    veio nem inventa o que faltou.
    """
    base = base.rstrip("/")

    def paginar(url_inicial, parse, max_paginas):
        registros, url = [], url_inicial
        for _pagina in range(max_paginas):
            resultado.urls_consultadas.append(url)
            resposta, _ = ctx.baixar_json(url)
            novos, proxima = parse(resposta, url, local)
            registros += novos
            url = _url_segura(base, proxima)
            if not url:
                break
        return registros

    def tentar(rotulo, funcao):
        try:
            return funcao()
        except ErroFonte as e:
            resultado.avisos.append(f"{rotulo} de {local} não coletado: "
                                    f"{e.mensagem} ({e.url})")
            return []

    hoje = hoje_brasilia()
    # Tipos primeiro: sem sigla, matéria não vira pauta com código.
    tipos = tentar("tipos de matéria", lambda: paginar(
        f"{base}/api/materia/tipomaterialegislativa/?page_size=100",
        parse_tipos_materia_sapl, 2))
    resultado.registros += tipos
    sigla_por_tipo = {r.dados["id"]: r.dados.get("sigla") for r in tipos}

    if max_paginas_materias is None:
        max_paginas_materias = max(
            1, int(ctx.env.get("SAPL_PAGINAS_MATERIAS")
                   or MAX_PAGINAS_MATERIAS))
    desde_materias = (hoje - timedelta(days=365)).isoformat()
    materias_brutas = paginar(
        f"{base}/api/materia/materialegislativa/?page_size=100"
        f"&em_tramitacao=True&data_apresentacao__gte={desde_materias}",
        parse_materias_sapl, max_paginas_materias)
    legislativas = [
        r for r in materias_brutas
        if not sigla_por_tipo
        or sigla_por_tipo.get(r.dados.get("tipo")) in SIGLAS_PAUTA]
    legislativas.sort(
        key=lambda r: (str(r.dados.get("dataApresentacao") or ""),
                       int(r.dados.get("id") or 0)), reverse=True)
    limite_pautas = max(1, int(ctx.env.get("SAPL_PAUTAS_LIMITE")
                               or LIMITE_PAUTAS_PADRAO))
    materias = legislativas[:limite_pautas]
    if len(legislativas) > limite_pautas:
        resultado.avisos.append(
            f"matérias de {local} cortadas nas {limite_pautas} mais "
            f"recentes de {len(legislativas)} em tramitação no último "
            "ano (SAPL_PAUTAS_LIMITE)")
    resultado.registros += materias
    ids_materias = {r.dados.get("id") for r in materias}

    # Agenda recente (sessões + ordem do dia) p/ data prevista oficial.
    desde_agenda = (hoje - timedelta(days=30)).isoformat()
    resultado.registros += tentar("sessões plenárias", lambda: paginar(
        f"{base}/api/sessao/sessaoplenaria/?page_size=100"
        f"&data_inicio__gte={desde_agenda}",
        parse_sessoes_sapl, 5))
    ordens = tentar("ordem do dia", lambda: paginar(
        f"{base}/api/sessao/ordemdia/?page_size=100"
        f"&data_ordem__gte={desde_agenda}",
        parse_ordem_dia_sapl, 10))
    resultado.registros += ordens
    sessao_por_ordem = {r.dados["id"]: r.dados.get("sessaoPlenariaId")
                        for r in ordens}

    # Vereadores ativos + filiações/partidos (partido na data do voto).
    vereadores = tentar("vereadores", lambda: paginar(
        f"{base}/api/parlamentares/parlamentar/?page_size=100&ativo=True",
        parse_parlamentares_sapl, 3))
    resultado.registros += vereadores
    resultado.registros += tentar("partidos", lambda: paginar(
        f"{base}/api/parlamentares/partido/?page_size=100",
        parse_partidos_sapl, 2))
    ids_vereadores = [v.dados["id"] for v in vereadores
                      if v.dados.get("id") is not None]
    if ids_vereadores:
        lote = ",".join(str(i) for i in ids_vereadores)
        resultado.registros += tentar("filiações dos vereadores", lambda:
                                      paginar(
                                          f"{base}/api/parlamentares/"
                                          f"filiacao/?page_size=100"
                                          f"&parlamentar__in={quote(lote)}",
                                          parse_filiacoes_sapl, 5))

    # Votações nominais recentes + voto de cada vereador.
    resultado.registros += tentar("tipos de resultado de votação",
                                  lambda: paginar(
                                      f"{base}/api/sessao/"
                                      "tiporesultadovotacao/?page_size=100",
                                      parse_resultados_votacao_sapl, 2))
    dias = max(1, int(ctx.env.get("SAPL_VOTACOES_DIAS")
                      or DIAS_VOTACOES_PADRAO))
    limite_votacoes = max(1, int(ctx.env.get("SAPL_VOTACOES_LIMITE")
                                 or LIMITE_VOTACOES_PADRAO))
    desde_votacoes = (hoje - timedelta(days=dias)).isoformat()
    votacoes_brutas = tentar("votações nominais", lambda: paginar(
        f"{base}/api/sessao/registrovotacao/?page_size=100"
        f"&data_hora__gte={desde_votacoes}",
        parse_registros_votacao_sapl, 40))
    votacoes_brutas.sort(
        key=lambda r: (str(r.dados.get("dataHora") or ""),
                       int(r.dados.get("id") or 0)), reverse=True)
    votacoes = votacoes_brutas[:limite_votacoes]
    if len(votacoes_brutas) > limite_votacoes:
        resultado.avisos.append(
            f"votações de {local} cortadas nas {limite_votacoes} mais "
            f"recentes de {len(votacoes_brutas)} nos últimos {dias} "
            "dias (SAPL_VOTACOES_LIMITE/SAPL_VOTACOES_DIAS); a ficha "
            "rotula a janela coletada")
    resultado.registros += votacoes

    sessoes_presenca = set()
    materias_votadas_faltantes = set()
    for votacao in votacoes:
        vid = votacao.dados.get("id")
        resultado.registros += tentar(
            f"votos da votação {vid}", lambda vid=vid: paginar(
                f"{base}/api/sessao/votoparlamentar/?page_size=100"
                f"&votacao={vid}", parse_votos_parlamentar_sapl, 2))
        materia_id = votacao.dados.get("materiaId")
        if materia_id is not None and materia_id not in ids_materias:
            materias_votadas_faltantes.add(materia_id)
        # Sessão da votação (p/ presença): ordem conhecida ou detalhe.
        ordem_id = votacao.dados.get("ordemId")
        sessao_id = sessao_por_ordem.get(ordem_id)
        if sessao_id is None and ordem_id is not None:
            def detalhe_ordem(ordem_id=ordem_id):
                url = f"{base}/api/sessao/ordemdia/{ordem_id}/"
                resultado.urls_consultadas.append(url)
                resposta, _ = ctx.baixar_json(url)
                if not isinstance(resposta, dict):
                    raise ErroFonte(
                        "detalhe de ordem do dia fora do formato", url)
                registros, _ = parse_ordem_dia_sapl(
                    {"results": [resposta]}, url, local)
                return registros
            novas_ordens = tentar(f"ordem do dia {ordem_id}", detalhe_ordem)
            resultado.registros += novas_ordens
            for ordem in novas_ordens:
                sessao_por_ordem[ordem.dados["id"]] = \
                    ordem.dados.get("sessaoPlenariaId")
            sessao_id = sessao_por_ordem.get(ordem_id)
        if sessao_id is not None:
            votacao.dados["sessaoPlenariaId"] = sessao_id
            sessoes_presenca.add(sessao_id)

    # Matérias votadas fora da janela de pautas entram em lote, para
    # o voto ligar na pauta certa.
    faltantes = sorted(materias_votadas_faltantes)
    for inicio in range(0, len(faltantes), 100):
        lote = ",".join(str(i) for i in faltantes[inicio:inicio + 100])
        novas = tentar("matérias votadas", lambda lote=lote: paginar(
            f"{base}/api/materia/materialegislativa/?page_size=100"
            f"&id__in={quote(lote)}", parse_materias_sapl, 2))
        resultado.registros += novas
        materias += novas
    for sessao_id in sorted(sessoes_presenca):
        resultado.registros += tentar(
            f"presença da sessão {sessao_id}", lambda sessao_id=sessao_id:
            paginar(f"{base}/api/sessao/sessaoplenariapresenca/"
                    f"?page_size=100&sessao_plenaria={sessao_id}",
                    parse_presencas_sapl, 2))

    # Autores das matérias coletadas, em lote (materia__in).
    ids = sorted({r.dados["id"] for r in materias
                  if r.dados.get("id") is not None})
    for inicio in range(0, len(ids), 100):
        lote = ",".join(str(i) for i in ids[inicio:inicio + 100])
        resultado.registros += tentar("autorias das matérias", lambda lote=lote:
                                      paginar(
                                          f"{base}/api/materia/autoria/"
                                          f"?page_size=100&materia__in="
                                          f"{quote(lote)}",
                                          parse_autorias_sapl, 5))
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
