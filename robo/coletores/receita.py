"""Receita Federal — renúncias fiscais (Demonstrativo de Gastos Tributários).

Página oficial: https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/
publicacoes/relatorios/renuncia/gastos-tributarios-ploa
O demonstrativo sai 1x por ano (acompanha o PLOA) em planilha de "quadros".
O coletor acha o arquivo mais recente na página, baixa, guarda em
dados/receita/ com hash, e extrai os totais por função orçamentária do
quadro "Consolidação por Função Orçamentária" quando o formato é o esperado.
Se o formato mudar e a extração não for segura, guarda o arquivo e avisa —
nunca estima número.
"""

from __future__ import annotations

import csv
import hashlib
import html as html_lib
import io
import re
import unicodedata
import zipfile
import xml.etree.ElementTree as ET
from urllib.parse import urljoin

from .base import Coletor, Contexto, ErroFonte, Resultado, Registro, numero_br

PAGINA = ("https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/"
          "publicacoes/relatorios/renuncia/gastos-tributarios-ploa")


def _sem_acento(texto: str) -> str:
    return unicodedata.normalize("NFKD", texto or "").encode("ascii", "ignore").decode().lower()


def achar_demonstrativo_mais_recente(pagina_html: str, url_pagina: str = PAGINA):
    """Devolve (ano, url_do_arquivo) do demonstrativo mais novo da página."""
    candidatos = []
    for href in re.findall(r'href="([^"]+)"', pagina_html):
        href = html_lib.unescape(href)
        if not re.search(r"quadros", href, re.I):
            continue
        if not re.search(r"\.(xlsx|ods|csv)(/|$|\?)", href, re.I):
            continue
        ano = re.search(r"(20\d{2})", href)
        if not ano:
            continue
        url = urljoin(url_pagina, href)
        # No gov.br (Plone), /view abre a página do arquivo; o download é @@download/file.
        if url.endswith("/view"):
            url = url[: -len("/view")] + "/@@download/file"
        candidatos.append((int(ano.group(1)), url))
    if not candidatos:
        raise ErroFonte("nenhum arquivo de demonstrativo (quadros) achado na página "
                        "oficial da Receita", url_pagina)
    return max(candidatos)


# --- Leitor mínimo de .xlsx só com biblioteca padrão (zip + XML) ---

_NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def ler_xlsx(conteudo: bytes):
    """Devolve {nome_da_aba: [[célula, ...], ...]} com textos e números."""
    try:
        pacote = zipfile.ZipFile(io.BytesIO(conteudo))
    except zipfile.BadZipFile:
        raise ErroFonte("arquivo .xlsx inválido (não é um zip legível)")
    textos = []
    if "xl/sharedStrings.xml" in pacote.namelist():
        raiz = ET.fromstring(pacote.read("xl/sharedStrings.xml"))
        for si in raiz.findall(f"{_NS}si"):
            textos.append("".join(t.text or "" for t in si.iter(f"{_NS}t")))
    nomes_abas = []
    if "xl/workbook.xml" in pacote.namelist():
        raiz = ET.fromstring(pacote.read("xl/workbook.xml"))
        nomes_abas = [s.get("name") for s in raiz.iter(f"{_NS}sheet")]
    abas = {}
    arquivos = sorted(
        (n for n in pacote.namelist()
         if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", n)),
        key=lambda n: int(re.search(r"(\d+)", n).group(1)),
    )
    for indice, arquivo in enumerate(arquivos):
        nome = nomes_abas[indice] if indice < len(nomes_abas) else arquivo
        raiz = ET.fromstring(pacote.read(arquivo))
        linhas = []
        for linha in raiz.iter(f"{_NS}row"):
            celulas = {}
            for celula in linha.findall(f"{_NS}c"):
                referencia = celula.get("r") or ""
                coluna = re.match(r"([A-Z]+)", referencia)
                if not coluna:
                    continue
                # A=0, B=1, ... AA=26
                posicao = 0
                for letra in coluna.group(1):
                    posicao = posicao * 26 + (ord(letra) - 64)
                posicao -= 1
                valor_el = celula.find(f"{_NS}v")
                if celula.get("t") == "inlineStr":
                    valor = "".join(t.text or "" for t in celula.iter(f"{_NS}t"))
                elif valor_el is None or valor_el.text is None:
                    valor = ""
                elif celula.get("t") == "s":
                    valor = textos[int(valor_el.text)] if int(valor_el.text) < len(textos) else ""
                else:
                    numero = numero_br(valor_el.text)
                    valor = numero if numero is not None else valor_el.text
                celulas[posicao] = valor
            if celulas:
                largura = max(celulas) + 1
                linhas.append([celulas.get(i, "") for i in range(largura)])
        abas[nome] = linhas
    return abas


def extrair_totais_por_funcao(abas: dict):
    """Acha o quadro 'Consolidação por Função Orçamentária' e devolve
    (totais {função: valor}, titulo_do_quadro) ou (None, motivo)."""
    for nome_aba, linhas in abas.items():
        titulo = " ".join(str(c) for linha in linhas[:4] for c in linha)
        if "consolidacao por funcao" not in _sem_acento(titulo):
            continue
        # Linha de cabeçalho: FUNÇÃO ORÇAMENTÁRIA | VALOR | %
        for i, linha in enumerate(linhas):
            textos = [_sem_acento(str(c)) for c in linha]
            # Cabeçalho de verdade tem FUNÇÃO ORÇAMENTÁRIA e VALOR na mesma linha
            # (o título do quadro também cita "função", mas não tem coluna VALOR).
            if not any("funcao orcamentaria" in t for t in textos):
                continue
            coluna_valor = next((j for j, t in enumerate(textos) if t.strip() == "valor"), None)
            if coluna_valor is None:
                continue
            totais = {}
            for linha_dados in linhas[i + 1:]:
                if not linha_dados or not str(linha_dados[0]).strip():
                    if totais:
                        break
                    continue
                funcao = str(linha_dados[0]).strip()
                valor = (numero_br(linha_dados[coluna_valor])
                         if coluna_valor < len(linha_dados) else None)
                if valor is None:
                    continue
                totais[funcao] = valor
            if totais:
                return totais, f"{nome_aba} — Consolidação por Função Orçamentária"
            return None, f"quadro {nome_aba}: nenhuma linha de função com valor legível"
    return None, "quadro 'Consolidação por Função Orçamentária' não encontrado no arquivo"


def extrair_totais_csv(texto: str):
    """Mesma extração para demonstrativo em CSV (; ou ,)."""
    linhas = [linha for linha in csv.reader(io.StringIO(texto),
                                             delimiter=";" if ";" in texto[:500] else ",")]
    return extrair_totais_por_funcao({"csv": linhas})


class ColetorReceita(Coletor):
    nome = "receita"
    titulo = "Receita Federal (renúncias fiscais)"
    fonte_oficial = "Demonstrativo de Gastos Tributários (DGT) — gov.br/receitafederal"
    frequencia = "mensal basta (o demonstrativo é anual, acompanha o PLOA)"

    def coletar(self, ctx: Contexto) -> Resultado:
        resultado = Resultado(urls_consultadas=[PAGINA])
        corpo, _, _ = ctx.baixar(PAGINA, timeout=ctx.timeout)
        ano, url_arquivo = achar_demonstrativo_mais_recente(
            corpo.decode("utf-8", "replace"))
        resultado.urls_consultadas.append(url_arquivo)
        conteudo, url_final, tipo = ctx.baixar(url_arquivo, timeout=max(ctx.timeout, 30))

        pasta = ctx.dados_dir / "receita"
        pasta.mkdir(parents=True, exist_ok=True)
        nome_arquivo = f"dgt-ploa-{ano}-quadros.xlsx" if url_arquivo.lower().find(".xlsx") >= 0 \
            else f"dgt-ploa-{ano}-quadros.bin"
        destino = pasta / nome_arquivo
        destino.write_bytes(conteudo)
        resumo_hash = hashlib.sha256(conteudo).hexdigest()

        dados = {
            "ano": ano,
            "arquivoLocal": f"receita/{nome_arquivo}",
            "tamanhoBytes": len(conteudo),
            "sha256": resumo_hash,
            "tipoConteudo": tipo,
            "paginaOficial": PAGINA,
            "observacao": ("Estimativas oficiais da Receita Federal (projeção do PLOA), "
                           "não é dinheiro pago; é imposto que o governo deixa de cobrar."),
        }
        totais, detalhe = None, ""
        try:
            if nome_arquivo.endswith(".xlsx"):
                totais, detalhe = extrair_totais_por_funcao(ler_xlsx(conteudo))
            else:
                totais, detalhe = extrair_totais_csv(conteudo.decode("utf-8", "replace"))
        except ErroFonte as e:
            detalhe = e.mensagem
        if totais:
            dados["totaisPorFuncao"] = totais
            dados["quadroExtraido"] = detalhe
            dados["unidade"] = "R$ (valor nominal estimado para o ano do PLOA)"
        else:
            resultado.avisos.append(
                f"demonstrativo {ano} baixado e guardado, mas os totais por função "
                f"não foram extraídos com segurança ({detalhe}); conferir o quadro "
                "manualmente antes de exibir qualquer número")
        resultado.registros.append(Registro(
            "demonstrativo_receita", f"dgt-ploa-{ano}", dados, url_final))
        return resultado
