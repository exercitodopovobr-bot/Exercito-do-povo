"""Dinheiro público por empresa — ranking "quem mais recebe", só oficial.

Pedido da Sabrina em 28/12/2026 (tela Dinheiro): emendas, observatório
e as principais empresas que mais receberam ou tiveram isenção do
governo. Regra dela desde o desenho: só número oficial com fonte e
data, nunca acusação — receber contrato, emenda ou isenção não é crime.

Este coletor (robô federal) traz duas fontes oficiais sem chave, do
mesmo repositório de download do Portal da Transparência (CGU):

1. Renúncias fiscais por beneficiário (isenção/benefício por empresa):
   https://portaldatransparencia.gov.br/download-de-dados/renuncias
   arquivo anual em dadosabertos-download.cgu.gov.br/.../saida/renuncias/
   {ano}_RenunciasFiscais.zip (conferido ao vivo em 28/12/2026: existe
   até 2024; 2025/2026 ainda não publicados). Dentro, o CSV
   {ano}_RenúnciasFiscaisPorBeneficiário.csv traz CNPJ, razão social,
   município/UF e o valor renunciado no ano-calendário, já somado por
   beneficiário pelo Portal. Cobertura honesta: o arquivo de 2024 é
   dos benefícios declarados à Receita naquele ano (importação,
   PIS/COFINS etc.); IRPJ/CSLL de anos anteriores têm defasagem maior.
   O coletor tenta o ano atual e desce até achar arquivo publicado,
   rotulando o ano-calendário de verdade — nunca chama 2024 de 2026.

2. Emendas por favorecido: CSV EmendasParlamentares_PorFavorecido.csv
   de dentro do mesmo zip oficial das emendas (plano B). Agrega o
   "Valor Recebido" dos anos recentes só de pessoa jurídica com
   natureza empresarial privada (limitada, S.A., cooperativa etc.).
   Fundo público, município, órgão e pessoa física NÃO entram no
   ranking de empresas; empresário individual também fica fora (o nome
   é o da pessoa). CNPJ de empresa é dado público oficial e vai junto
   para conferência na fonte.

Contratos PNCP (maiores fornecedores) não são coletados aqui: o
ranking usa os contratos já coletados pelo coletor pncp e pelo
Observatório, agregados no resumo (ver resumo._empresas_ranking).

Cache: reaproveita o zip das emendas já baixado pelo coletor
transparencia (dados/transparencia/EmendasParlamentares.zip) e guarda
o zip das renúncias em dados/dinheiro/ por alguns dias (dado anual).
"""

from __future__ import annotations

import csv
import io
import re
import time
import zipfile
from collections import defaultdict
from pathlib import Path

from .base import Coletor, Contexto, ErroFonte, Resultado, Registro, \
    hoje_brasilia, numero_br
from .transparencia import URL_DOWNLOAD as URL_EMENDAS_ZIP

BASE_SAIDA = ("https://dadosabertos-download.cgu.gov.br"
              "/PortalDaTransparencia/saida")
PAGINA_RENUNCIAS = "https://portaldatransparencia.gov.br/download-de-dados/renuncias"
CSV_FAVORECIDO = "EmendasParlamentares_PorFavorecido.csv"

# Naturezas jurídicas de empresa privada que entram no ranking de
# emendas por favorecido. Fundo/município/órgão/empresa pública são
# dinheiro público indo para o próprio Estado — fora do ranking de
# empresas (continuam no total das emendas, em outro bloco).
NATUREZAS_EMPRESA = {
    "Sociedade Empresária Limitada",
    "Sociedade Anônima Aberta",
    "Sociedade Anônima Fechada",
    "Sociedade de Economia Mista",
    "Cooperativa",
    "Sociedade Simples Limitada",
    "Sociedade Simples Pura",
    "Empresa Individual de Responsabilidade Limitada (de Natureza Empresária)",
    "Empresa Individual de Responsabilidade Limitada (de Natureza Simples)",
}

TOPO = 50  # registros guardados por fonte; o resumo mostra os 10 maiores


def _texto(valor):
    return (valor or "").strip()


def _csv_do_zip(pacote, nome_contem, url):
    nomes = [n for n in pacote.namelist() if nome_contem in n]
    if not nomes:
        raise ErroFonte(
            f"zip oficial sem CSV contendo {nome_contem!r} "
            f"(veio: {', '.join(pacote.namelist()) or 'vazio'})", url)
    return nomes[0]


def parse_renuncias_download(conteudo_zip: bytes, url: str):
    """CSV por beneficiário -> registros das maiores renúncias do ano.

    Devolve (registros, estatisticas). Guarda só o topo (TOPO) por
    valor + um registro-resumo com total e nº de beneficiários do
    arquivo inteiro, para o app dizer o tamanho do universo sem
    guardar 11 mil linhas na base."""
    try:
        pacote = zipfile.ZipFile(io.BytesIO(conteudo_zip))
    except zipfile.BadZipFile:
        raise ErroFonte("download oficial de renúncias não é um zip legível", url)
    nome = _csv_do_zip(pacote, "PorBeneficiário", url)
    info = pacote.getinfo(nome)
    gerado_em = "%04d-%02d-%02d" % info.date_time[:3]
    ano = None
    linhas = 0
    total = 0.0
    beneficiarios = []
    with pacote.open(nome) as bruto:
        texto = io.TextIOWrapper(bruto, encoding="latin-1", newline="")
        leitor = csv.DictReader(texto, delimiter=";", quotechar='"')
        esperadas = {"Ano-calendário", "CNPJ", "Razão Social",
                     "Valor Renúncia Fiscal (R$)"}
        if not leitor.fieldnames or not esperadas.issubset(leitor.fieldnames):
            raise ErroFonte(
                "CSV oficial de renúncias sem as colunas esperadas "
                f"(veio: {leitor.fieldnames})", url)
        for linha in leitor:
            valor = numero_br(linha.get("Valor Renúncia Fiscal (R$)"))
            cnpj = re.sub(r"\D", "", linha.get("CNPJ") or "")
            if valor is None or len(cnpj) != 14:
                continue
            linhas += 1
            total += valor
            ano = ano or _texto(linha.get("Ano-calendário"))
            beneficiarios.append({
                "empresa": _texto(linha.get("Razão Social")),
                "cnpj": cnpj,
                "municipio": _texto(linha.get("Município")) or None,
                "uf": _texto(linha.get("UF")) or None,
                "valor": round(valor, 2),
                "anoCalendario": int(ano) if str(ano).isdigit() else None,
                "arquivoGeradoEm": gerado_em,
            })
    if not beneficiarios:
        raise ErroFonte("arquivo oficial de renúncias sem beneficiários", url)
    beneficiarios.sort(key=lambda b: b["valor"], reverse=True)
    registros = [Registro("renuncia_empresa", b["cnpj"], b, url)
                 for b in beneficiarios[:TOPO]]
    registros.append(Registro("renuncia_resumo", str(ano), {
        "anoCalendario": int(ano) if str(ano).isdigit() else None,
        "beneficiariosNoArquivo": linhas,
        "totalRenunciado": round(total, 2),
        "arquivoGeradoEm": gerado_em,
    }, url))
    return registros, {"ano": ano, "linhas": linhas,
                       "total": round(total, 2), "arquivoGeradoEm": gerado_em}


def parse_emendas_favorecido(conteudo_zip: bytes, url: str, anos):
    """Agrega Valor Recebido por empresa (natureza empresarial privada)
    nos anos pedidos, em fluxo (o CSV tem ~187 MB). Devolve
    (registros, estatisticas) com o topo por valor recebido."""
    try:
        pacote = zipfile.ZipFile(io.BytesIO(conteudo_zip))
    except zipfile.BadZipFile:
        raise ErroFonte("download oficial de emendas não é um zip legível", url)
    if CSV_FAVORECIDO not in pacote.namelist():
        raise ErroFonte(f"zip oficial sem {CSV_FAVORECIDO}", url)
    info = pacote.getinfo(CSV_FAVORECIDO)
    gerado_em = "%04d-%02d-%02d" % info.date_time[:3]
    por_empresa = defaultdict(lambda: {"valor": 0.0, "emendas": 0})
    linhas = linhas_empresa = 0
    with pacote.open(CSV_FAVORECIDO) as bruto:
        texto = io.TextIOWrapper(bruto, encoding="latin-1", newline="")
        leitor = csv.DictReader(texto, delimiter=";", quotechar='"')
        esperadas = {"Ano/Mês", "Código do Favorecido", "Favorecido",
                     "Natureza Jurídica", "Valor Recebido"}
        if not leitor.fieldnames or not esperadas.issubset(leitor.fieldnames):
            raise ErroFonte(
                "CSV oficial de emendas por favorecido sem as colunas "
                f"esperadas (veio: {leitor.fieldnames})", url)
        for linha in leitor:
            ano_mes = _texto(linha.get("Ano/Mês"))
            if not ano_mes[:4].isdigit() or int(ano_mes[:4]) not in anos:
                continue
            linhas += 1
            if _texto(linha.get("Natureza Jurídica")) not in NATUREZAS_EMPRESA:
                continue
            cnpj = re.sub(r"\D", "", linha.get("Código do Favorecido") or "")
            valor = numero_br(linha.get("Valor Recebido"))
            if len(cnpj) != 14 or valor is None:
                continue
            linhas_empresa += 1
            agregado = por_empresa[cnpj]
            agregado["valor"] += valor
            agregado["emendas"] += 1
            agregado.update({
                "empresa": _texto(linha.get("Favorecido")),
                "cnpj": cnpj,
                "naturezaJuridica": _texto(linha.get("Natureza Jurídica")),
                "municipio": _texto(linha.get("Município Favorecido")) or None,
                "uf": _texto(linha.get("UF Favorecido")) or None,
            })
    if not por_empresa:
        raise ErroFonte(
            f"nenhuma empresa favorecida de emenda nos anos {sorted(anos)} "
            "no arquivo oficial", url)
    empresas = sorted(por_empresa.values(),
                      key=lambda e: e["valor"], reverse=True)
    registros = []
    for empresa in empresas[:TOPO]:
        dados = dict(empresa)
        dados["valor"] = round(dados["valor"], 2)
        dados["anos"] = sorted(anos)
        dados["arquivoGeradoEm"] = gerado_em
        registros.append(Registro("emenda_favorecido", dados["cnpj"],
                                  dados, url))
    return registros, {"anos": sorted(anos), "linhasAnos": linhas,
                       "linhasEmpresa": linhas_empresa,
                       "empresas": len(empresas),
                       "arquivoGeradoEm": gerado_em}


class ColetorDinheiro(Coletor):
    nome = "dinheiro"
    titulo = "Empresas que mais recebem (renúncias e emendas por favorecido)"
    fonte_oficial = ("Portal da Transparência (CGU) — download oficial sem "
                     "chave: renúncias fiscais por beneficiário (" +
                     PAGINA_RENUNCIAS + ") e emendas por favorecido")
    frequencia = "diária (arquivos oficiais; renúncia é anual)"

    def _baixar_com_cache(self, ctx, url, cache: Path, cache_horas):
        if cache_horas > 0 and cache.exists() \
                and time.time() - cache.stat().st_mtime < cache_horas * 3600:
            return cache.read_bytes(), url, True
        max_mb = int(ctx.env.get("DINHEIRO_DOWNLOAD_MAX_MB") or 150)
        conteudo, url_final, _ = ctx.baixar(
            url, timeout=max(ctx.timeout, 120),
            max_bytes=max_mb * 1_000_000)
        try:
            cache.parent.mkdir(parents=True, exist_ok=True)
            cache.write_bytes(conteudo)
        except OSError:
            pass
        return conteudo, url_final, False

    def coletar(self, ctx: Contexto) -> Resultado:
        resultado = Resultado()
        falhas = []
        ano_atual = hoje_brasilia().year

        # 1) Renúncias por beneficiário: ano mais recente publicado.
        cache_horas = float(ctx.env.get("DINHEIRO_CACHE_HORAS") or 24 * 7)
        ano_forcado = (ctx.env.get("DINHEIRO_RENUNCIAS_ANO") or "").strip()
        anos_tentar = ([int(ano_forcado)] if ano_forcado.isdigit()
                       else list(range(ano_atual, ano_atual - 5, -1)))
        for ano in anos_tentar:
            url = f"{BASE_SAIDA}/renuncias/{ano}_RenunciasFiscais.zip"
            resultado.urls_consultadas.append(url)
            try:
                conteudo, url_final, do_cache = self._baixar_com_cache(
                    ctx, url,
                    Path(ctx.dados_dir) / "dinheiro"
                    / f"{ano}_RenunciasFiscais.zip",
                    cache_horas)
                registros, stats = parse_renuncias_download(conteudo, url_final)
            except ErroFonte as e:
                falhas.append(f"renúncias {ano}: {e.mensagem}")
                continue
            resultado.registros += registros
            resultado.avisos.append(
                f"renúncias fiscais por empresa: ano-calendário "
                f"{stats['ano']} (arquivo mais recente publicado; gerado "
                f"pelo Portal em {stats['arquivoGeradoEm']}), "
                f"{stats['linhas']} beneficiários no arquivo"
                + (", zip do cache local" if do_cache else "")
                + ". Dado anual com defasagem — não é o ano corrente.")
            break

        # 2) Emendas por favorecido (mesmo zip do plano B).
        anos = {ano_atual, ano_atual - 1}
        resultado.urls_consultadas.append(URL_EMENDAS_ZIP)
        try:
            conteudo, url_final, do_cache = self._baixar_com_cache(
                ctx, URL_EMENDAS_ZIP,
                Path(ctx.dados_dir) / "transparencia"
                / "EmendasParlamentares.zip",
                float(ctx.env.get("TRANSPARENCIA_DOWNLOAD_CACHE_HORAS") or 20))
            registros, stats = parse_emendas_favorecido(
                conteudo, url_final, anos)
            resultado.registros += registros
            resultado.avisos.append(
                f"emendas por favorecido: empresas (natureza empresarial "
                f"privada) que mais receberam em "
                f"{' e '.join(str(a) for a in stats['anos'])}, somadas do "
                f"arquivo gerado pelo Portal em {stats['arquivoGeradoEm']}"
                + (", zip reaproveitado do cache" if do_cache else "")
                + ". Fundo público, município e pessoa física fora do "
                  "ranking de empresas.")
        except ErroFonte as e:
            falhas.append(f"emendas por favorecido: {e.mensagem}")

        if not resultado.registros:
            raise ErroFonte(
                "nenhum dado de empresas foi coletado. " + " | ".join(falhas),
                PAGINA_RENUNCIAS)
        resultado.avisos += [f"parte não coletada — {f}" for f in falhas]
        return resultado
