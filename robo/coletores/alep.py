"""Assembleia Legislativa do Paraná (ALEP) — API de Dados Abertos oficial.

Documentação oficial (pesquisada em 28/12/2026):
    https://transparencia.assembleia.pr.leg.br/servicos/dados-abertos
O que a documentação mostra: resposta JSON em envelope {"sucesso": ...,
"valor": ...}; uma proposição tem codigo, numero, ano, autor, ementa,
status, localAtual e tramites.

O QUE FALTA CONFIRMAR NA PÁGINA DE DOCUMENTAÇÃO: os endpoints exatos de
listagem (caminho completo de proposições e de parlamentares) não ficaram
visíveis na leitura da página em 28/12/2026. Por isso este coletor é
defensivo: tenta, em ordem, os caminhos prováveis sob o domínio oficial,
valida o envelope sucesso/valor de cada resposta e só grava o que vier no
formato documentado. Se nenhum caminho responder no formato esperado, o
erro é registrado com a evidência de cada tentativa — nenhum dado é
inventado e o dado anterior fica como está.

Quando o endpoint exato for confirmado na documentação, basta pôr o
caminho certo no topo de ENDPOINTS_* abaixo (ou definir a variável de
ambiente ALEP_API_BASE com a base confirmada, ex.:
ALEP_API_BASE=https://transparencia.assembleia.pr.leg.br/api — aí o robô
tenta <base>/proposicoes e <base>/parlamentares primeiro).
"""

from __future__ import annotations

import os

from .base import Coletor, Contexto, ErroFonte, Resultado, Registro

BASE = "https://transparencia.assembleia.pr.leg.br"
DOCUMENTACAO = BASE + "/servicos/dados-abertos"

# Caminhos prováveis de listagem sob o domínio oficial, em ordem de
# tentativa. Confirmar na documentação e deixar só o certo (ver docstring).
ENDPOINTS_PROPOSICOES = [
    "/api/proposicoes",
    "/servicos/dados-abertos/proposicoes",
    "/api/dados-abertos/proposicoes",
    "/dados-abertos/proposicoes",
]
ENDPOINTS_PARLAMENTARES = [
    "/api/parlamentares",
    "/servicos/dados-abertos/parlamentares",
    "/api/dados-abertos/parlamentares",
    "/dados-abertos/parlamentares",
]


def _valor(resposta, url):
    """Valida o envelope documentado {"sucesso": bool, "valor": [...]}.

    Aceita também valor como objeto com lista dentro ("itens"/"lista"/
    "proposicoes"/"parlamentares"), sempre sem adivinhar campo solto:
    formato fora disso é erro honesto, não dado."""
    if not isinstance(resposta, dict) or "sucesso" not in resposta or "valor" not in resposta:
        raise ErroFonte(
            "resposta da ALEP sem o envelope documentado sucesso/valor", url)
    if resposta["sucesso"] is not True:
        raise ErroFonte(
            f"API da ALEP respondeu sucesso={resposta['sucesso']!r} "
            f"(valor: {str(resposta['valor'])[:200]})", url)
    valor = resposta["valor"]
    if isinstance(valor, list):
        return valor
    if isinstance(valor, dict):
        for chave in ("itens", "lista", "proposicoes", "parlamentares", "dados"):
            if isinstance(valor.get(chave), list):
                return valor[chave]
    raise ErroFonte("envelope da ALEP ok, mas 'valor' não é uma lista de itens", url)


def parse_proposicoes_alep(resposta, url):
    registros = []
    for item in _valor(resposta, url):
        if not isinstance(item, dict):
            continue
        tramites = item.get("tramites")
        registros.append(Registro(
            tipo="proposicao_estadual",
            chave=str(item.get("codigo") if item.get("codigo") is not None
                      else f"{item.get('numero')}/{item.get('ano')}"),
            dados={
                "nivel": "estadual",
                "local": "Paraná",
                "codigo": item.get("codigo"),
                "numero": item.get("numero"),
                "ano": item.get("ano"),
                "autor": item.get("autor"),
                "ementa": item.get("ementa"),
                "status": item.get("status"),
                "localAtual": item.get("localAtual"),
                # Só se a fonte mandar (agenda/tema da ALEP não confirmados
                # em 28/12/2026 — campo ausente fica None, nunca chutado):
                "tema": item.get("tema") or item.get("assunto"),
                "dataApresentacao": (item.get("dataApresentacao")
                                     or item.get("dataProtocolo")),
                "dataVotacaoPrevista": (item.get("dataVotacaoPrevista")
                                        or item.get("dataVotacao")
                                        or item.get("dataPauta")),
                # Trâmites podem ser muitos: guarda a contagem e o último,
                # como vieram da fonte, sem resumir por conta própria.
                "qtdTramites": len(tramites) if isinstance(tramites, list) else None,
                "ultimoTramite": tramites[-1] if isinstance(tramites, list) and tramites else None,
            },
            url=url,
        ))
    return registros


def parse_parlamentares_alep(resposta, url):
    registros = []
    for item in _valor(resposta, url):
        if not isinstance(item, dict):
            continue
        registros.append(Registro(
            tipo="deputado_estadual",
            chave=str(item.get("codigo") if item.get("codigo") is not None
                      else item.get("id") if item.get("id") is not None
                      else item.get("nome")),
            dados={
                "nivel": "estadual",
                "local": "Paraná",
                "codigo": item.get("codigo", item.get("id")),
                "nome": item.get("nome"),
                "partido": item.get("partido", item.get("siglaPartido")),
                "email": item.get("email"),
            },
            url=url,
        ))
    return registros


class ColetorAlep(Coletor):
    nome = "alep"
    titulo = "Assembleia Legislativa do Paraná (ALEP)"
    fonte_oficial = f"API de Dados Abertos da ALEP — {DOCUMENTACAO}"
    frequencia = "diária"

    def _candidatos(self, ctx, caminhos, recurso):
        base_env = (ctx.env.get("ALEP_API_BASE") or os.environ.get("ALEP_API_BASE") or "").rstrip("/")
        urls = []
        if base_env:
            urls.append(f"{base_env}/{recurso}")
        urls += [BASE + caminho for caminho in caminhos]
        return urls

    def _tentar(self, ctx, resultado, urls, parse):
        """Tenta cada endpoint candidato; devolve (registros, erros)."""
        erros = []
        for url in urls:
            resultado.urls_consultadas.append(url)
            try:
                resposta, _ = ctx.baixar_json(url)
                return parse(resposta, url), erros
            except ErroFonte as e:
                erros.append(f"{url} -> {e.mensagem}")
        return None, erros

    def coletar(self, ctx: Contexto) -> Resultado:
        resultado = Resultado()

        proposicoes, erros = self._tentar(
            ctx, resultado,
            self._candidatos(ctx, ENDPOINTS_PROPOSICOES, "proposicoes"),
            parse_proposicoes_alep)
        if proposicoes is None:
            raise ErroFonte(
                "nenhum endpoint candidato da ALEP respondeu no formato "
                "documentado (sucesso/valor). Confirmar o caminho exato de "
                f"listagem em {DOCUMENTACAO} e ajustar ENDPOINTS_PROPOSICOES "
                "em coletores/alep.py (ou definir ALEP_API_BASE). "
                "Tentativas: " + " | ".join(erros),
                DOCUMENTACAO)
        resultado.registros += proposicoes
        if erros:
            resultado.avisos.append(
                "endpoint de proposições da ALEP achado após tentativas que "
                "falharam: " + " | ".join(erros))

        parlamentares, erros_parl = self._tentar(
            ctx, resultado,
            self._candidatos(ctx, ENDPOINTS_PARLAMENTARES, "parlamentares"),
            parse_parlamentares_alep)
        if parlamentares is None:
            resultado.avisos.append(
                "deputados estaduais não coletados — nenhum endpoint "
                "candidato respondeu no formato documentado; confirmar em "
                f"{DOCUMENTACAO}. Tentativas: " + " | ".join(erros_parl))
        else:
            resultado.registros += parlamentares
        return resultado
