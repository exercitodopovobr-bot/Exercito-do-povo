"""Gera dados/resumo.json — a saída que o app/backend consome.

Cada item carrega fonte, URL oficial e data/hora da coleta. Seção sem dado
coletado vem vazia com aviso (nunca preenchida com exemplo disfarçado).
Agregações (ex.: emendas por autor) são somas dos registros oficiais
guardados, rotuladas como soma do que foi coletado até agora.
"""

from __future__ import annotations

import json
from collections import Counter, defaultdict
from pathlib import Path

from .base import Banco, agora_iso, numero_br


def _item(registro):
    return {
        "dados": registro["dados"],
        "fonte": registro["fonte"],
        "url": registro["url"],
        "coletadoEm": registro["coletado_em"],
    }


def _secao(banco, fonte, tipo, limite=20):
    itens = [_item(r) for r in banco.buscar(fonte, tipo, limite)]
    secao = {"totalNaBase": banco.contar(fonte, tipo), "itens": itens}
    if not itens:
        secao["aviso"] = (f"sem dados coletados ainda — rode: python3 robo.py {fonte}")
    return secao


def _emendas_agregadas(banco):
    emendas = banco.buscar("transparencia", "emenda", limite=100_000)
    por_autor = defaultdict(lambda: {"emendas": 0, "valorEmpenhado": 0.0,
                                     "valorLiquidado": 0.0, "valorPago": 0.0})
    for registro in emendas:
        dados = registro["dados"]
        autor = dados.get("nomeAutor") or dados.get("autor") or "autor não informado"
        agregado = por_autor[str(autor)]
        agregado["emendas"] += 1
        for campo in ("valorEmpenhado", "valorLiquidado", "valorPago"):
            valor = numero_br(dados.get(campo))
            if valor is not None:
                agregado[campo] += valor
    lista = [{"autor": autor, **valores} for autor, valores in por_autor.items()]
    lista.sort(key=lambda x: x["valorPago"], reverse=True)
    secao = {
        "totalNaBase": len(emendas),
        "observacao": ("Soma apenas das emendas já coletadas nesta base "
                       "(coleta pode estar parcial — ver status)."),
        "porAutor": lista[:50],
    }
    if not emendas:
        secao["aviso"] = ("sem emendas coletadas — a fonte exige a chave gratuita "
                          "do Portal da Transparência (ver README)")
    return secao


def _renuncias(banco):
    registros = banco.buscar("receita", "demonstrativo_receita", limite=5)
    if not registros:
        return {"aviso": "sem demonstrativo coletado ainda — rode: python3 robo.py receita"}
    mais_recente = max(registros, key=lambda r: r["dados"].get("ano") or 0)
    dados = mais_recente["dados"]
    secao = {
        "ano": dados.get("ano"),
        "fonte": "receita",
        "url": mais_recente["url"],
        "coletadoEm": mais_recente["coletado_em"],
        "observacao": dados.get("observacao"),
    }
    if dados.get("totaisPorFuncao"):
        totais = sorted(dados["totaisPorFuncao"].items(),
                        key=lambda par: par[1], reverse=True)
        secao["totaisPorFuncao"] = [
            {"funcao": funcao, "valorEstimado": valor} for funcao, valor in totais
        ]
        secao["quadroExtraido"] = dados.get("quadroExtraido")
        secao["unidade"] = dados.get("unidade")
    else:
        secao["aviso"] = ("demonstrativo guardado, mas totais por função não "
                          "extraídos com segurança — não exibir número")
    return secao


def _candidatos(banco):
    total = banco.contar("tse", "candidato_tse")
    secao = {"totalNaBase": total}
    if not total:
        secao["aviso"] = "sem candidatos coletados ainda — rode: python3 robo.py tse"
        return secao
    amostra = banco.buscar("tse", "candidato_tse", limite=100_000)
    secao["porCargo"] = dict(Counter(
        r["dados"].get("DS_CARGO") or "não informado" for r in amostra))
    secao["porUf"] = dict(Counter(
        r["dados"].get("SG_UF") or "não informado" for r in amostra))
    secao["ficha"] = ("nenhum selo de ficha limpa/suja é calculado pelo robô; "
                      "situação oficial pessoa a pessoa no DivulgaCandContas "
                      "(divulgacandcontas.tse.jus.br)")
    return secao


def gerar_resumo(banco: Banco, coletores) -> dict:
    fontes = {}
    for coletor in coletores:
        ultima = banco.ultima_coleta(coletor.nome)
        fontes[coletor.nome] = {
            "titulo": coletor.titulo,
            "fonteOficial": coletor.fonte_oficial,
            "registrosNaBase": banco.contar(coletor.nome),
            "ultimaColeta": None if not ultima else {
                "terminadoEm": ultima["terminado_em"],
                "status": ultima["status"],
                "qtdRegistros": ultima["qtd_registros"],
                "erro": ultima["erro"],
                "avisos": json.loads(ultima["avisos_json"]),
            },
        }
    return {
        "geradoEm": agora_iso(),
        "regra": ("Só dado oficial com fonte e data. Sinal para olhar, nunca "
                  "acusação. Seção vazia = ainda não coletado, não é zero."),
        "fontes": fontes,
        "pautas": {
            "proposicoesCamara": _secao(banco, "camara", "proposicao"),
            "materiasSenado": _secao(banco, "senado", "materia_senado"),
        },
        "votacoes": {
            "camara": _secao(banco, "camara", "votacao_camara"),
            "senado": _secao(banco, "senado", "votacao_senado"),
        },
        "parlamentares": {
            "deputados": banco.contar("camara", "deputado"),
            "senadores": banco.contar("senado", "senador"),
        },
        "emendasAgregadas": _emendas_agregadas(banco),
        "licitacoesPncp": _secao(banco, "pncp", "licitacao_pncp"),
        "contratosPncp": _secao(banco, "pncp", "contrato_pncp"),
        "renunciasFiscais": _renuncias(banco),
        "candidatosTse": _candidatos(banco),
    }


def escrever_resumo(banco: Banco, coletores, dados_dir: Path) -> Path:
    destino = dados_dir / "resumo.json"
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(
        json.dumps(gerar_resumo(banco, coletores), ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return destino
