"""Portal da Transparência / CGU — emendas parlamentares e contratos.

Dois caminhos oficiais, nesta ordem (plano B ativado em 28/12/2026,
ordem da Sabrina, depois de a chave da API ser recusada com HTTP 401
"Chave de API inválida!" nas rodadas de 27 e 28/12):

1. API com chave (preferencial, mais fresca): base
   https://api.portaldatransparencia.gov.br/api-de-dados, cabeçalho
   "chave-api-dados", chave na variável TRANSPARENCIA_API_KEY.
2. Download oficial sem chave (plano B): arquivo em massa da área
   https://portaldatransparencia.gov.br/download-de-dados/emendas-parlamentares
   servido direto pelo repositório oficial de dados abertos da CGU em
   https://dadosabertos-download.cgu.gov.br/PortalDaTransparencia/saida/
   emendas-parlamentares/EmendasParlamentares.zip (sem chave, sem WAF;
   conferido ao vivo em 28/12/2026: HTTP 200, ~47,8 MB, arquivo gerado
   em 17/12/2026). Dentro do zip há 6 CSVs (latin-1, separador ";");
   o coletor lê SÓ EmendasParlamentares.csv (~49 MB, 95.239 linhas,
   2014–2026: código/ano/tipo da emenda, autor, localidade, município/
   UF, função, valor empenhado/liquidado/pago e restos a pagar), em
   fluxo, filtrando os anos recentes. Os demais CSVs (convênios,
   parcerias, planos de trabalho, por favorecido) ficam para depois —
   o PorFavorecido tem CPF/CNPJ de favorecido e não entra sem decisão.

Regra de fonte: se a API responder, usa a API; se der erro (401 etc.)
ou não houver chave, cai para o download oficial. Cada registro guarda
"origemColeta" (api | download_oficial) e a URL de onde veio — nunca
se misturam as duas fontes no mesmo número sem rotular. Se os dois
caminhos falharem, o erro dos dois é registrado e nada é inventado.

Defasagem honesta: o arquivo de download é uma fotografia gerada pelo
Portal (em 28/12/2026, de 17/12/2026), não o dado do dia como a API.
O resumo rotula a fonte e a data da coleta; a data de geração do
arquivo vai no aviso da coleta quando o servidor a informa.

Como pedir a chave (grátis, com conta gov.br):
1. Entrar em https://portaldatransparencia.gov.br/api-de-dados/cadastrar-email
2. Login gov.br (prata/ouro, ou sem selo com verificação em duas etapas).
3. A chave chega no e-mail da conta gov.br. Guardar como segredo.
4. Rodar:  TRANSPARENCIA_API_KEY="a-chave" python3 robo.py transparencia

Variáveis: TRANSPARENCIA_MODO=auto|api|download (padrão auto);
TRANSPARENCIA_ANOS="2026,2025" (anos do download; padrão ano atual e
anterior); TRANSPARENCIA_DOWNLOAD_CACHE_HORAS (padrão 20 — reaproveita
o zip baixado em dados/transparencia/ dentro dessa janela);
TRANSPARENCIA_PAGINAS / TRANSPARENCIA_ANO / TRANSPARENCIA_CONTRATOS
(caminho da API).
"""

from __future__ import annotations

import csv
import io
import time
import zipfile
from datetime import timedelta
from pathlib import Path

from .base import (Coletor, Contexto, ErroFonte, Resultado, Registro,
                   hoje_brasilia, numero_br)

BASE = "https://api.portaldatransparencia.gov.br/api-de-dados"
PAGINA_DOWNLOAD = ("https://portaldatransparencia.gov.br/download-de-dados"
                   "/emendas-parlamentares")
URL_DOWNLOAD = ("https://dadosabertos-download.cgu.gov.br"
                "/PortalDaTransparencia/saida/emendas-parlamentares"
                "/EmendasParlamentares.zip")
CSV_PRINCIPAL = "EmendasParlamentares.csv"
ROTULO_DOWNLOAD = "Portal da Transparência — download oficial"

COMO_PEDIR_A_CHAVE = (
    "Falta a chave gratuita do Portal da Transparência. Para pedir: "
    "1) entrar em https://portaldatransparencia.gov.br/api-de-dados/cadastrar-email "
    "e logar com conta gov.br; 2) a chave chega no e-mail da conta gov.br; "
    "3) rodar com TRANSPARENCIA_API_KEY definida. Sem a chave, o robô usa "
    "o download oficial sem chave (plano B)."
)


def limpar_chave(bruta):
    """Limpa a chave colada no segredo: tira aspas das pontas e qualquer
    espaço/quebra de linha (inclusive no meio, de cópia com quebra).
    A chave do Portal é um token sem espaços; qualquer espaço é sujeira
    de colagem e o Portal recusa como "Chave de API inválida!".
    Diagnóstico 28/12/2026: endpoint/header/parâmetros conferem com o
    Swagger oficial; sem chave a API diz "não informada", com valor
    recusado diz "inválida" — o erro é o valor guardado, não o formato
    da chamada. Esta limpeza cobre a sujeira de colagem; chave velha/
    invalidada ou ainda não ativada continua recusada (correto)."""
    return "".join((bruta or "").split()).strip("\"'")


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
        dados = dict(item)
        dados.setdefault("origemColeta", "api")
        registros.append(Registro("emenda", str(chave), dados, url))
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


def _texto(valor):
    return (valor or "").strip()


def _identificado(valor):
    """Município/UF só contam como identificados quando o arquivo traz
    um nome de verdade — "Sem informação" e "Múltiplo" são o arquivo
    dizendo que não há cidade única; nunca viram cidade no app."""
    texto = _texto(valor)
    return texto if texto and texto not in ("Sem informação", "Múltiplo") else None


def parse_emendas_download(conteudo_zip: bytes, url: str, anos):
    """Lê EmendasParlamentares.csv de dentro do zip oficial, em fluxo.

    Grão do arquivo: uma linha por emenda × localidade × função (anos
    antigos repetem o código; 2025/2026 trazem uma linha por código).
    O coletor soma as linhas do mesmo código nos anos pedidos e guarda
    um registro por emenda, com os mesmos nomes de campo que a API usa
    (codigoEmenda, nomeAutor, valorEmpenhado...) para o resumo agregar
    igual nos dois caminhos — sempre com origemColeta rotulada.
    Devolve (registros, estatisticas)."""
    try:
        pacote = zipfile.ZipFile(io.BytesIO(conteudo_zip))
    except zipfile.BadZipFile:
        raise ErroFonte("download oficial de emendas não é um zip legível", url)
    if CSV_PRINCIPAL not in pacote.namelist():
        raise ErroFonte(
            f"zip oficial sem {CSV_PRINCIPAL} (veio: "
            f"{', '.join(pacote.namelist()) or 'vazio'})", url)
    info = pacote.getinfo(CSV_PRINCIPAL)
    gerado_em = "%04d-%02d-%02d" % info.date_time[:3]

    por_codigo = {}
    linhas_lidas = linhas_fora_dos_anos = sem_codigo = 0
    with pacote.open(CSV_PRINCIPAL) as bruto:
        texto = io.TextIOWrapper(bruto, encoding="latin-1", newline="")
        leitor = csv.DictReader(texto, delimiter=";", quotechar='"')
        esperadas = {"Código da Emenda", "Ano da Emenda",
                     "Nome do Autor da Emenda", "Valor Pago"}
        if not leitor.fieldnames or not esperadas.issubset(leitor.fieldnames):
            raise ErroFonte(
                "CSV oficial de emendas sem as colunas esperadas "
                f"(veio: {leitor.fieldnames})", url)
        for linha in leitor:
            linhas_lidas += 1
            try:
                ano = int(_texto(linha.get("Ano da Emenda")))
            except ValueError:
                continue
            if ano not in anos:
                linhas_fora_dos_anos += 1
                continue
            codigo = _texto(linha.get("Código da Emenda"))
            if not codigo or codigo == "Sem informação":
                sem_codigo += 1
                continue
            registro = por_codigo.get(codigo)
            if registro is None:
                registro = {
                    "codigoEmenda": codigo,
                    "ano": ano,
                    "tipoEmenda": _texto(linha.get("Tipo de Emenda")),
                    "codigoAutor": _texto(linha.get("Código do Autor da Emenda")),
                    "nomeAutor": _texto(linha.get("Nome do Autor da Emenda"))
                                 or "autor não informado",
                    "numeroEmenda": _texto(linha.get("Número da emenda")),
                    "localidadeDoGasto": _texto(
                        linha.get("Localidade de aplicação do recurso")),
                    "municipio": _identificado(linha.get("Município")),
                    "codigoMunicipioIbge": _identificado(
                        linha.get("Código Município IBGE")),
                    "uf": _identificado(linha.get("UF")),
                    "funcao": _texto(linha.get("Nome Função")),
                    "valorEmpenhado": 0.0,
                    "valorLiquidado": 0.0,
                    "valorPago": 0.0,
                    "origemColeta": "download_oficial",
                    "arquivoGeradoEm": gerado_em,
                    "_linhas": 0,
                }
                por_codigo[codigo] = registro
            registro["_linhas"] += 1
            for campo_csv, campo in (("Valor Empenhado", "valorEmpenhado"),
                                     ("Valor Liquidado", "valorLiquidado"),
                                     ("Valor Pago", "valorPago")):
                valor = numero_br(linha.get(campo_csv))
                if valor is not None:
                    registro[campo] += valor
            # Município/UF: se outra linha do mesmo código trouxer um
            # nome identificado e o guardado não tiver, completa; se
            # divergirem, marca como múltiplo (não escolhe um).
            for campo_csv, campo in (("Município", "municipio"),
                                     ("UF", "uf")):
                novo = _identificado(linha.get(campo_csv))
                if novo and registro[campo] and registro[campo] != novo:
                    registro[campo] = None
                    registro[campo + "Multiplo"] = True
                elif novo and not registro[campo] \
                        and not registro.get(campo + "Multiplo"):
                    registro[campo] = novo

    registros = []
    for codigo, dados in por_codigo.items():
        dados = dict(dados)
        dados["linhasNoArquivo"] = dados.pop("_linhas")
        registros.append(Registro("emenda", codigo, dados, url))
    estatisticas = {
        "linhasLidas": linhas_lidas,
        "linhasForaDosAnos": linhas_fora_dos_anos,
        "linhasSemCodigo": sem_codigo,
        "anos": sorted(anos),
        "arquivoGeradoEm": gerado_em,
    }
    return registros, estatisticas


class ColetorTransparencia(Coletor):
    nome = "transparencia"
    titulo = "Portal da Transparência (CGU)"
    fonte_oficial = ("API do Portal da Transparência — "
                     "https://api.portaldatransparencia.gov.br; download "
                     "oficial sem chave — " + PAGINA_DOWNLOAD)
    frequencia = "diária (API) / arquivo de download atualizado pelo Portal"

    def coletar(self, ctx: Contexto) -> Resultado:
        modo = (ctx.env.get("TRANSPARENCIA_MODO") or "auto").strip().lower()
        chave = limpar_chave(ctx.env.get("TRANSPARENCIA_API_KEY"))
        erros = []

        if modo in ("auto", "api") and chave:
            try:
                return self._coletar_api(ctx, chave)
            except ErroFonte as e:
                if modo == "api":
                    raise
                erros.append(f"API: {e.mensagem}")
        elif modo == "api" and not chave:
            return Resultado(status="sem_chave", mensagem=COMO_PEDIR_A_CHAVE)
        elif not chave:
            erros.append("API: sem chave configurada")

        # Plano B: download oficial sem chave.
        try:
            resultado = self._coletar_download(ctx)
        except ErroFonte as e:
            raise ErroFonte(
                "nenhum dado do Portal da Transparência foi coletado. "
                + " | ".join(erros + [f"download oficial: {e.mensagem}"]),
                URL_DOWNLOAD)
        if erros:
            resultado.avisos.insert(
                0, "fonte usada: download oficial sem chave (plano B) — "
                   + "; ".join(erros))
        else:
            resultado.avisos.insert(
                0, "fonte usada: download oficial sem chave (plano B, "
                   "TRANSPARENCIA_MODO=download)")
        return resultado

    def _coletar_api(self, ctx: Contexto, chave: str) -> Resultado:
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

        emendas = [r for r in resultado.registros if r.tipo == "emenda"]
        if not emendas and falhas:
            raise ErroFonte("nenhum dado do Portal da Transparência foi coletado. "
                            + " | ".join(falhas), BASE + "/emendas")
        if not emendas:
            raise ErroFonte(
                f"API respondeu sem nenhuma emenda de {ano} nas páginas "
                "consultadas", BASE + "/emendas")
        resultado.avisos.insert(0, "fonte usada: API do Portal da "
                                   "Transparência (com chave)")
        resultado.avisos += [f"parte não coletada — {f}" for f in falhas]
        return resultado

    def _anos_download(self, ctx: Contexto):
        bruto = (ctx.env.get("TRANSPARENCIA_ANOS") or "").strip()
        if bruto:
            anos = set()
            for parte in bruto.replace(";", ",").split(","):
                parte = parte.strip()
                if parte.isdigit():
                    anos.add(int(parte))
            if anos:
                return anos
        ano = hoje_brasilia().year
        return {ano, ano - 1}

    def _baixar_zip(self, ctx: Contexto):
        """Baixa o zip oficial (ou reaproveita o cache local recente).
        Devolve (bytes, url_final, veio_do_cache)."""
        cache_horas = float(ctx.env.get("TRANSPARENCIA_DOWNLOAD_CACHE_HORAS")
                            or 20)
        cache = Path(ctx.dados_dir) / "transparencia" / "EmendasParlamentares.zip"
        if cache_horas > 0 and cache.exists() \
                and time.time() - cache.stat().st_mtime < cache_horas * 3600:
            return cache.read_bytes(), URL_DOWNLOAD, True
        max_mb = int(ctx.env.get("TRANSPARENCIA_DOWNLOAD_MAX_MB") or 150)
        conteudo, url_final, _ = ctx.baixar(
            URL_DOWNLOAD, timeout=max(ctx.timeout, 120),
            max_bytes=max_mb * 1_000_000)
        try:
            cache.parent.mkdir(parents=True, exist_ok=True)
            cache.write_bytes(conteudo)
        except OSError:
            pass  # cache é otimização; sem ele a coleta vale do mesmo jeito
        return conteudo, url_final, False

    def _coletar_download(self, ctx: Contexto) -> Resultado:
        anos = self._anos_download(ctx)
        conteudo, url_final, do_cache = self._baixar_zip(ctx)
        registros, stats = parse_emendas_download(conteudo, url_final, anos)
        if not registros:
            raise ErroFonte(
                f"arquivo oficial de emendas sem registros dos anos "
                f"{sorted(anos)} (linhas lidas: {stats['linhasLidas']})",
                url_final)
        resultado = Resultado(registros=registros,
                              urls_consultadas=[PAGINA_DOWNLOAD, url_final])
        resultado.avisos.append(
            f"{ROTULO_DOWNLOAD}: {len(registros)} emendas dos anos "
            f"{' e '.join(str(a) for a in stats['anos'])} somadas do "
            f"arquivo gerado pelo Portal em {stats['arquivoGeradoEm']} "
            f"({stats['linhasLidas']} linhas no arquivo inteiro"
            + (", zip reaproveitado do cache local" if do_cache else "")
            + "). É fotografia do arquivo, não o dado do dia da API.")
        if stats["linhasSemCodigo"]:
            resultado.avisos.append(
                f"{stats['linhasSemCodigo']} linhas dos anos pedidos sem "
                "código de emenda no arquivo foram ignoradas (não dá "
                "para identificar a emenda)")
        return resultado
