"""PNCP — Portal Nacional de Contratações Públicas (licitações e contratos).

Base: https://pncp.gov.br/api/consulta (API pública de consulta, sem chave)
Busca: licitações publicadas nos últimos dias (pregão eletrônico por padrão)
e, em melhor esforço, contratos recentes. É a fonte oficial para conferir
licitação/ata/contrato no rastro do dinheiro.
Documentação: https://pncp.gov.br/api/consulta/swagger-ui/index.html
"""

from __future__ import annotations

from datetime import timedelta

from .base import Coletor, Contexto, ErroFonte, Resultado, Registro, hoje_brasilia

BASE = "https://pncp.gov.br/api/consulta/v1"


def _itens(resposta, url):
    if isinstance(resposta, dict) and isinstance(resposta.get("data"), list):
        return resposta["data"]
    raise ErroFonte("resposta do PNCP sem a lista 'data' esperada", url)


def parse_licitacoes(resposta, url):
    registros = []
    for item in _itens(resposta, url):
        chave = item.get("numeroControlePNCP")
        if not chave:
            continue
        orgao = item.get("orgaoEntidade") or {}
        unidade = item.get("unidadeOrgao") or {}
        registros.append(Registro(
            "licitacao_pncp", str(chave),
            {
                "numeroControlePNCP": chave,
                "objetoCompra": item.get("objetoCompra"),
                "valorTotalEstimado": item.get("valorTotalEstimado"),
                "modalidadeNome": item.get("modalidadeNome"),
                "situacaoCompraNome": item.get("situacaoCompraNome"),
                "dataPublicacaoPncp": item.get("dataPublicacaoPncp"),
                "dataAberturaProposta": item.get("dataAberturaProposta"),
                "orgao": orgao.get("razaoSocial"),
                "orgaoCnpj": orgao.get("cnpj"),
                "municipio": unidade.get("municipioNome"),
                "uf": unidade.get("ufSigla"),
                "linkSistemaOrigem": item.get("linkSistemaOrigem"),
            },
            url,
        ))
    return registros


def parse_contratos(resposta, url):
    registros = []
    for item in _itens(resposta, url):
        chave = item.get("numeroControlePNCP")
        if not chave:
            continue
        orgao = item.get("orgaoEntidade") or {}
        registros.append(Registro(
            "contrato_pncp", str(chave),
            {
                "numeroControlePNCP": chave,
                "objetoContrato": item.get("objetoContrato"),
                "valorInicial": item.get("valorInicial"),
                "valorGlobal": item.get("valorGlobal"),
                "nomeRazaoSocialFornecedor": item.get("nomeRazaoSocialFornecedor"),
                "niFornecedor": item.get("niFornecedor"),
                "dataAssinatura": item.get("dataAssinatura"),
                "dataVigenciaInicio": item.get("dataVigenciaInicio"),
                "dataVigenciaFim": item.get("dataVigenciaFim"),
                "orgao": orgao.get("razaoSocial"),
                "orgaoCnpj": orgao.get("cnpj"),
            },
            url,
        ))
    return registros


class ColetorPncp(Coletor):
    nome = "pncp"
    titulo = "PNCP (licitações e contratos)"
    fonte_oficial = "PNCP — https://pncp.gov.br/api/consulta"
    frequencia = "diária"

    def coletar(self, ctx: Contexto) -> Resultado:
        resultado = Resultado()
        falhas = []
        dias = int(ctx.env.get("PNCP_DIAS") or 3)
        modalidade = ctx.env.get("PNCP_MODALIDADE") or "6"  # 6 = pregão eletrônico
        fim = hoje_brasilia()
        inicio = fim - timedelta(days=dias)

        # Licitações publicadas na janela (2 páginas de 50 por padrão).
        for pagina in (1, 2):
            url = (f"{BASE}/contratacoes/publicacao?dataInicial={inicio:%Y%m%d}"
                   f"&dataFinal={fim:%Y%m%d}&codigoModalidadeContratacao={modalidade}"
                   f"&pagina={pagina}&tamanhoPagina=50")
            resultado.urls_consultadas.append(url)
            try:
                resposta, _ = ctx.baixar_json(url)
                novos = parse_licitacoes(resposta, url)
            except ErroFonte as e:
                falhas.append(f"licitações página {pagina}: {e.mensagem}")
                break
            resultado.registros += novos
            if len(novos) < 50:
                break

        # Contratos recentes: consulta pesada na fonte; melhor esforço com
        # janela curta. Desligar com PNCP_CONTRATOS=0.
        if ctx.env.get("PNCP_CONTRATOS", "1") != "0":
            inicio_c = fim - timedelta(days=2)
            url = (f"{BASE}/contratos?dataInicial={inicio_c:%Y%m%d}"
                   f"&dataFinal={fim:%Y%m%d}&pagina=1&tamanhoPagina=10")
            resultado.urls_consultadas.append(url)
            try:
                resposta, _ = ctx.baixar_json(url)
                resultado.registros += parse_contratos(resposta, url)
            except ErroFonte as e:
                resultado.avisos.append(
                    f"contratos do PNCP não coletados nesta rodada: {e.mensagem}")

        if not resultado.registros:
            raise ErroFonte("nenhum dado do PNCP foi coletado. " + " | ".join(falhas),
                            resultado.urls_consultadas[0] if resultado.urls_consultadas else BASE)
        resultado.avisos += [f"parte não coletada — {f}" for f in falhas]
        return resultado
