"""Agregados de voto nominal estadual/municipal para o Espelho.

Lê a base local do robô (registros oficiais coletados) e monta o
bloco que o robô da esfera importa em POST /api/admin/dados com a
chave "votos-estadual" ou "votos-municipal"; o app lê em
GET /api/votos-politicos?esfera=...&uf=...&municipio=... e o worker
só devolve se a região pedida conferir com a do bloco — dado do
Paraná/Maringá nunca aparece como se fosse de outro lugar.

Cada bloco traz: região, fonte oficial, data de coleta, janela
coletada, políticos (contagem por tipo de voto nas votações
coletadas + votos recentes), votações recentes ligadas à pauta do
app (pautaId) com a lista nominal compacta e a explicação em
linguagem simples da matéria, e os vazios honestos (presença/emendas
sem fonte estruturada). Contagem é sempre "nas votações coletadas",
nunca mandato inteiro sem coleta inteira.
"""

from __future__ import annotations

import json
import re
from collections import Counter, defaultdict

from .alep import CONTROLE_VOTACOES, PRESENCA, slug_nome
from .base import agora_iso
from .linguagem import explicar_pauta

LIMITE_RECENTES_POLITICO = 10
LIMITE_BYTES_BLOCO = 550_000


def pauta_id_app(esfera, id_oficial):
    """Mesmo id que o worker gera no upsert de pautas."""
    return re.sub(r"[^A-Za-z0-9_-]+", "-",
                  f"{esfera}-{id_oficial}")[:120]


def _contagem(votos):
    return dict(Counter(v for v in votos if v))


def _limitar_tamanho(bloco):
    """Corta votações antigas do bloco se passar do teto de importação.

    O corte é declarado no próprio bloco (campo "corte"); político e
    contagem ficam, porque são o coração da ficha."""
    while len(json.dumps(bloco, ensure_ascii=False)) > LIMITE_BYTES_BLOCO \
            and len(bloco.get("votacoes") or []) > 5:
        bloco["votacoes"].pop()
        bloco["corte"] = (
            "lista de votações cortada para caber na importação; "
            "contagens e votos recentes de cada político ficam")
    return bloco


def agregar_votos_estadual(banco):
    """Bloco votos-estadual (Paraná) ou None sem coleta."""
    votacoes_reg = banco.buscar("alep", "votacao_estadual", limite=100_000)
    votos_reg = banco.buscar("alep", "voto_estadual", limite=100_000)
    if not votacoes_reg or not votos_reg:
        return None
    proposicoes = {}
    for registro in banco.buscar("alep", "proposicao_estadual",
                                 limite=100_000):
        d = registro["dados"]
        chave = (str(d.get("tipoProposicao") or "").upper(),
                 d.get("numero"), d.get("ano"))
        proposicoes.setdefault(chave, (registro, d))

    votos_por_votacao = defaultdict(list)
    votos_por_politico = defaultdict(list)
    politicos = {}
    for registro in votos_reg:
        d = registro["dados"]
        pid = slug_nome(d.get("nome"))
        politicos.setdefault(pid, {
            "id": pid, "nome": d.get("nome"),
            "partido": d.get("partido"),
            "partidoRotulo": "partido impresso na planilha oficial "
                             "da votação coletada",
            "cargo": "Deputado estadual · Paraná",
        })
        votos_por_votacao[d.get("votacaoId")].append((pid, d))
        votos_por_politico[pid].append(d)

    votacoes = []
    for registro in sorted(
            votacoes_reg,
            key=lambda r: str(r["dados"].get("dataHora") or ""),
            reverse=True):
        d = registro["dados"]
        chave = (str(d.get("tipoProposicao") or "").upper(),
                 d.get("numero"), d.get("ano"))
        prop_registro, prop = proposicoes.get(chave, (None, {}))
        ementa = prop.get("ementa") or d.get("ementa")
        explicacao = explicar_pauta(
            tipo=d.get("tipoProposicao"), numero=d.get("numero"),
            ano=d.get("ano"), ementa=ementa,
            titulo_oficial=d.get("tituloOficial"),
            autor=prop.get("autor") or d.get("autor"),
            situacao_oficial=prop.get("status") or d.get("resultado"),
            local_atual=prop.get("localAtual"))
        lista = votos_por_votacao.get(d.get("id"), [])
        votacoes.append({
            "id": d.get("id"),
            "pautaId": (pauta_id_app("estadual", f"alep:{prop_registro['chave']}")
                        if prop_registro else None),
            "dataHora": d.get("dataHora"),
            "sessao": d.get("sessao"),
            "resultado": d.get("resultado"),
            "turno": d.get("turno"),
            "tituloComum": explicacao["tituloComum"],
            "codigoOficial": explicacao["codigoOficial"],
            "explicacao": explicacao,
            "contagem": _contagem(v.get("voto") for _pid, v in lista),
            "votos": [[pid, v.get("voto")] for pid, v in
                      sorted(lista, key=lambda x: x[1].get("nome") or "")],
            "fonteUrl": registro["url"],
        })

    votacao_por_id = {v["id"]: v for v in votacoes}
    lista_politicos = []
    for pid, politico in politicos.items():
        votos = sorted(votos_por_politico.get(pid, []),
                       key=lambda v: str(v.get("dataHora") or ""),
                       reverse=True)
        recentes = []
        for voto in votos[:LIMITE_RECENTES_POLITICO]:
            votacao = votacao_por_id.get(voto.get("votacaoId")) or {}
            recentes.append({
                "votacaoId": voto.get("votacaoId"),
                "pautaId": votacao.get("pautaId"),
                "dataHora": voto.get("dataHora"),
                "voto": voto.get("voto"),
                "tituloComum": votacao.get("tituloComum"),
                "codigoOficial": votacao.get("codigoOficial"),
                "resultado": votacao.get("resultado"),
            })
        lista_politicos.append({
            **politico,
            "totalVotosColetados": len(votos),
            "contagem": _contagem(v.get("voto") for v in votos),
            "recentes": recentes,
            "presenca": {
                "coletada": False,
                "aviso": "Presença e faltas ainda sem fonte estruturada "
                         "coletável confirmada. \"Não votou\" na "
                         "planilha não é falta: o motivo não vem na "
                         "fonte.",
                "fonteUrl": PRESENCA,
            },
            "emendas": {
                "coletadas": False,
                "aviso": "Emendas estaduais por deputado ainda sem "
                         "fonte oficial estruturada coletável "
                         "confirmada. Nada é somado de etapa "
                         "diferente (prevista, formalizada e paga "
                         "são coisas diferentes).",
                "fonteUrl": "https://www.transparencia.pr.gov.br",
            },
        })
    lista_politicos.sort(key=lambda p: p["nome"] or "")
    datas = sorted(str(v["dataHora"])[:10] for v in votacoes
                   if v.get("dataHora"))
    bloco = {
        "esfera": "estadual", "uf": "PR", "municipio": None,
        "local": "Paraná",
        "casa": "Assembleia Legislativa do Paraná (ALEP)",
        "fonte": "ALEP — Controle de Votações (planilhas oficiais "
                 "por sessão) e webservice de proposições",
        "fonteUrl": CONTROLE_VOTACOES,
        "coletadoEm": max((r["coletado_em"] for r in votacoes_reg),
                          default=agora_iso()),
        "janela": (f"{datas[0]} a {datas[-1]}" if datas else None),
        "cobertura": (
            f"{len(votacoes)} votação(ões) nominal(is) de "
            f"{len({v['dataHora'] for v in votacoes})} sessão(ões) "
            "coletada(s) das planilhas oficiais configuradas. A ALEP "
            "não expõe listagem estruturada das sessões recentes; "
            "isto não é o histórico completo do mandato."),
        "politicos": lista_politicos,
        "votacoes": votacoes,
    }
    return _limitar_tamanho(bloco)


def _partido_na_data(filiacoes, partidos, parlamentar_id, data):
    """Partido da filiação vigente na data; sem vigência, None."""
    data = str(data or "")[:10]
    candidatas = []
    for filiacao in filiacoes:
        if filiacao.get("parlamentarId") != parlamentar_id:
            continue
        desde = str(filiacao.get("desde") or "")[:10]
        ate = str(filiacao.get("ate") or "")[:10]
        if data and desde and desde > data:
            continue
        if data and ate and ate < data:
            continue
        candidatas.append(filiacao)
    if not candidatas:
        return None
    candidatas.sort(key=lambda f: str(f.get("desde") or ""), reverse=True)
    partido = partidos.get(candidatas[0].get("partidoId")) or {}
    return partido.get("sigla")


def agregar_votos_municipal(banco):
    """Bloco votos-municipal (Maringá) ou None sem coleta."""
    votacoes_reg = banco.buscar("maringa", "votacao_municipal",
                                limite=100_000)
    votos_reg = banco.buscar("maringa", "voto_municipal", limite=100_000)
    vereadores_reg = banco.buscar("maringa", "vereador", limite=100_000)
    if not votacoes_reg or not votos_reg or not vereadores_reg:
        return None
    tipos = {r["dados"]["id"]: r["dados"] for r in
             banco.buscar("maringa", "tipo_materia_municipal",
                          limite=100_000)}
    materias = {r["dados"]["id"]: r["dados"] for r in
                banco.buscar("maringa", "materia_municipal",
                             limite=100_000)}
    autores = defaultdict(list)
    for registro in banco.buscar("maringa", "autoria_municipal",
                                 limite=100_000):
        d = registro["dados"]
        if d.get("nomeAutor"):
            autores[d.get("materiaId")].append(
                (0 if d.get("primeiroAutor") else 1, d["nomeAutor"]))
    resultados = {r["dados"]["id"]: r["dados"].get("nome") for r in
                  banco.buscar("maringa", "resultado_votacao_municipal",
                               limite=100_000)}
    partidos = {r["dados"]["id"]: r["dados"] for r in
                banco.buscar("maringa", "partido_municipal",
                             limite=100_000)}
    filiacoes = [r["dados"] for r in
                 banco.buscar("maringa", "filiacao_vereador",
                              limite=100_000)]
    presencas = defaultdict(set)
    for registro in banco.buscar("maringa", "presenca_municipal",
                                 limite=100_000):
        d = registro["dados"]
        presencas[d.get("sessaoPlenariaId")].add(d.get("parlamentarId"))

    vereadores = {}
    for registro in vereadores_reg:
        d = registro["dados"]
        if d.get("ativo") is False:
            continue
        vereadores[d.get("id")] = {
            "id": f"maringa-{d.get('id')}",
            "parlamentarId": d.get("id"),
            "nome": d.get("nomeParlamentar"),
            "nomeCompleto": d.get("nomeCompleto"),
            "cargo": "Vereador · Maringá/PR",
        }

    votos_por_votacao = defaultdict(list)
    votos_por_politico = defaultdict(list)
    for registro in votos_reg:
        d = registro["dados"]
        votos_por_votacao[d.get("votacaoId")].append(d)
        votos_por_politico[d.get("parlamentarId")].append(d)

    votacoes = []
    sessoes_coletadas = set()
    for registro in sorted(
            votacoes_reg,
            key=lambda r: str(r["dados"].get("dataHora") or ""),
            reverse=True):
        d = registro["dados"]
        materia = materias.get(d.get("materiaId")) or {}
        tipo = tipos.get(materia.get("tipo")) or {}
        nomes_autores = [nome for _ordem, nome in
                         sorted(autores.get(d.get("materiaId"), []))]
        resultado = resultados.get(d.get("resultadoId"))
        explicacao = explicar_pauta(
            tipo=tipo.get("sigla") or tipo.get("descricao"),
            numero=materia.get("numero"), ano=materia.get("ano"),
            ementa=materia.get("ementa"),
            titulo_oficial=materia.get("tituloOficial"),
            autor=", ".join(nomes_autores) if nomes_autores else None,
            situacao_oficial=resultado,
            em_tramitacao=materia.get("emTramitacao"),
            resultado=resultado if resultado in ("Aprovado", "Rejeitado")
            else None)
        lista = votos_por_votacao.get(d.get("id"), [])
        if d.get("sessaoPlenariaId") is not None:
            sessoes_coletadas.add(d["sessaoPlenariaId"])
        votacoes.append({
            "id": d.get("id"),
            "pautaId": (pauta_id_app("municipal",
                                     f"maringa:{d.get('materiaId')}")
                        if d.get("materiaId") is not None else None),
            "dataHora": d.get("dataHora"),
            "sessaoPlenariaId": d.get("sessaoPlenariaId"),
            "resultado": resultado,
            "tituloComum": explicacao["tituloComum"],
            "codigoOficial": explicacao["codigoOficial"],
            "explicacao": explicacao,
            "contagem": _contagem(v.get("voto") for v in lista),
            "votos": [[f"maringa-{v.get('parlamentarId')}", v.get("voto")]
                      for v in sorted(
                          lista,
                          key=lambda v: (vereadores.get(
                              v.get("parlamentarId")) or {}).get("nome")
                          or "")],
            "fonteUrl": "https://sapl.cmm.pr.gov.br/api/",
        })

    votacao_por_id = {v["id"]: v for v in votacoes}
    lista_politicos = []
    for parlamentar_id, vereador in vereadores.items():
        votos = sorted(votos_por_politico.get(parlamentar_id, []),
                       key=lambda v: str(v.get("dataHora") or ""),
                       reverse=True)
        recentes = []
        for voto in votos[:LIMITE_RECENTES_POLITICO]:
            votacao = votacao_por_id.get(voto.get("votacaoId")) or {}
            recentes.append({
                "votacaoId": voto.get("votacaoId"),
                "pautaId": votacao.get("pautaId"),
                "dataHora": voto.get("dataHora"),
                "voto": voto.get("voto"),
                "tituloComum": votacao.get("tituloComum"),
                "codigoOficial": votacao.get("codigoOficial"),
                "resultado": votacao.get("resultado"),
            })
        sessoes_com_presenca = [s for s in sessoes_coletadas
                                if presencas.get(s)]
        presentes = sum(1 for s in sessoes_com_presenca
                        if parlamentar_id in presencas[s])
        lista_politicos.append({
            **vereador,
            "partido": _partido_na_data(
                filiacoes, partidos, parlamentar_id,
                votos[0].get("dataHora") if votos else None),
            "partidoRotulo": "partido da filiação vigente na data do "
                             "voto mais recente coletado (SAPL)",
            "totalVotosColetados": len(votos),
            "contagem": _contagem(v.get("voto") for v in votos),
            "recentes": recentes,
            "presenca": {
                "coletada": bool(sessoes_com_presenca),
                "sessoesConsideradas": len(sessoes_com_presenca),
                "presente": presentes,
                "naoConsta": len(sessoes_com_presenca) - presentes,
                "aviso": "Presença nas sessões das votações coletadas, "
                         "pela lista oficial do SAPL. Não constar na "
                         "lista não diz o motivo nem se houve "
                         "justificativa.",
                "fonteUrl": "https://sapl.cmm.pr.gov.br/api/",
            },
        })
    lista_politicos.sort(key=lambda p: p["nome"] or "")
    datas = sorted(str(v["dataHora"])[:10] for v in votacoes
                   if v.get("dataHora"))
    bloco = {
        "esfera": "municipal", "uf": "PR", "municipio": "Maringá",
        "local": "Maringá/PR",
        "casa": "Câmara Municipal de Maringá",
        "fonte": "Câmara Municipal de Maringá — SAPL (votações "
                 "nominais, matérias, vereadores e presença)",
        "fonteUrl": "https://sapl.cmm.pr.gov.br",
        "coletadoEm": max((r["coletado_em"] for r in votacoes_reg),
                          default=agora_iso()),
        "janela": (f"{datas[0]} a {datas[-1]}" if datas else None),
        "cobertura": (
            f"{len(votacoes)} votação(ões) nominal(is) mais recente(s) "
            "coletada(s) do SAPL. Contagem de cada vereador é dessa "
            "janela, não do mandato inteiro."),
        "politicos": lista_politicos,
        "votacoes": votacoes,
    }
    return _limitar_tamanho(bloco)
