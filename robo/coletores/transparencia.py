"""Portal da Transparência / CGU — emendas parlamentares e contratos.

Base: https://api.portaldatransparencia.gov.br/api-de-dados
A API é gratuita, mas exige chave pessoal (cabeçalho "chave-api-dados").
O robô lê a chave da variável de ambiente TRANSPARENCIA_API_KEY.
Sem chave, ele NÃO coleta e explica o que falta — nunca inventa emenda.

Como pedir a chave (grátis, 2 minutos, com o e-mail do projeto):
1. Entrar em https://portaldatransparencia.gov.br/api-de-dados
2. Cadastrar o e-mail e confirmar pelo link que chega na caixa de entrada.
3. A chave chega por e-mail. Guardar como segredo (não postar, não commitar).
4. Rodar:  TRANSPARENCIA_API_KEY="a-chave" python3 robo.py transparencia
"""

from __future__ import annotations

from datetime import timedelta

from .base import Coletor, Contexto, ErroFonte, Resultado, Registro, hoje_brasilia

BASE = "https://api.portaldatransparencia.gov.br/api-de-dados"

COMO_PEDIR_A_CHAVE = (
    "Falta a chave gratuita do Portal da Transparência. Para pedir: "
    "1) entrar em https://portaldatransparencia.gov.br/api-de-dados com o e-mail do projeto; "
    "2) confirmar pelo link que chega no e-mail; 3) a chave chega por e-mail; "
    "4) rodar com TRANSPARENCIA_API_KEY definida. Sem a chave, nada foi coletado "
    "desta fonte e nenhum número foi inventado."
)


def parse_emendas(resposta, url):
    if not isinstance(resposta, list):
        raise ErroFonte("resposta do Portal da Transparência (emendas) não é uma lista", url)
    registros = []
    for item in resposta:
        if not isinstance(item, dict):
            continue
        chave = item.get("codigoEmenda") or item.get("id")
        if chave is None:
            continue
        registros.append(Registro("emenda", str(chave), dict(item), url))
    return registros


def parse_contratos(resposta, url):
    if not isinstance(resposta, list):
        raise ErroFonte("resposta do Portal da Transparência (contratos) não é uma lista", url)
    registros = []
    for item in resposta:
        if not isinstance(item, dict):
            continue
        chave = item.get("id") or item.get("numero")
        if chave is None:
            continue
        registros.append(Registro("contrato_transparencia", str(chave), dict(item), url))
    return registros


class ColetorTransparencia(Coletor):
    nome = "transparencia"
    titulo = "Portal da Transparência (CGU)"
    fonte_oficial = "API do Portal da Transparência — https://api.portaldatransparencia.gov.br"
    frequencia = "diária (emendas atualizam ao longo do ano)"

    def coletar(self, ctx: Contexto) -> Resultado:
        chave = (ctx.env.get("TRANSPARENCIA_API_KEY") or "").strip()
        if not chave:
            return Resultado(status="sem_chave", mensagem=COMO_PEDIR_A_CHAVE)

        cabecalhos = {"chave-api-dados": chave}
        resultado = Resultado()
        falhas = []
        ano = int(ctx.env.get("TRANSPARENCIA_ANO") or hoje_brasilia().year)
        paginas = int(ctx.env.get("TRANSPARENCIA_PAGINAS") or 5)

        # Emendas do ano (a API pagina de 15 em 15; teto configurável).
        for pagina in range(1, paginas + 1):
            url = f"{BASE}/emendas?ano={ano}&pagina={pagina}"
            resultado.urls_consultadas.append(url)
            try:
                resposta, _ = ctx.baixar_json(url, headers=cabecalhos)
                novos = parse_emendas(resposta, url)
            except ErroFonte as e:
                falhas.append(f"emendas página {pagina}: {e.mensagem}")
                break
            resultado.registros += novos
            if not novos:
                break
        else:
            resultado.avisos.append(
                f"emendas: coleta parou no teto de {paginas} páginas "
                "(aumente TRANSPARENCIA_PAGINAS para varrer o ano inteiro)")

        # Contratos federais recentes (últimos 30 dias), melhor esforço:
        # confirmar os parâmetros na documentação oficial ao ativar a chave.
        if ctx.env.get("TRANSPARENCIA_CONTRATOS", "1") != "0":
            fim = hoje_brasilia()
            inicio = fim - timedelta(days=30)
            url = (f"{BASE}/contratos?dataInicial={inicio:%d/%m/%Y}"
                   f"&dataFinal={fim:%d/%m/%Y}&pagina=1")
            resultado.urls_consultadas.append(url)
            try:
                resposta, _ = ctx.baixar_json(url, headers=cabecalhos)
                resultado.registros += parse_contratos(resposta, url)
            except ErroFonte as e:
                resultado.avisos.append(f"contratos não coletados: {e.mensagem}")

        if not resultado.registros and falhas:
            raise ErroFonte("nenhum dado do Portal da Transparência foi coletado. "
                            + " | ".join(falhas), BASE + "/emendas")
        resultado.avisos += [f"parte não coletada — {f}" for f in falhas]
        return resultado
