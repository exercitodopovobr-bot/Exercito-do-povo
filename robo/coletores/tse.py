"""TSE — candidatos (dados abertos eleitorais) e o caminho da ficha.

Arquivo oficial por eleição (padrão confirmado na página do conjunto):
https://cdn.tse.jus.br/estatistica/sead/odsele/consulta_cand/consulta_cand_<ano>.zip
Página do conjunto: https://dadosabertos.tse.jus.br/dataset/candidatos-<ano>

O coletor baixa o zip, lê o CSV de candidatos (latin-1, separador ";") e
indexa nome, cargo, UF, partido e a SITUAÇÃO OFICIAL da candidatura exatamente
como o TSE publica. Ele NÃO cria selo de "ficha limpa/suja": esse julgamento
depende de decisão da Justiça Eleitoral (Lei da Ficha Limpa, LC 64/1990) e
só pode aparecer no app com a fonte oficial consultada pessoa a pessoa.

Caminho oficial da ficha (DivulgaCandContas):
https://divulgacandcontas.tse.jus.br — buscar o candidato e ver situação do
registro, bens declarados e contas de campanha. Enquanto não houver consulta
oficial registrada, o app mostra "situação não consultada", nunca um selo chutado.
"""

from __future__ import annotations

import csv
import io
import zipfile

from .base import Coletor, Contexto, ErroFonte, Resultado, Registro, hoje_brasilia

CAMPOS_GUARDADOS = [
    "SQ_CANDIDATO", "NM_CANDIDATO", "NM_URNA_CANDIDATO", "DS_CARGO",
    "SG_UF", "SG_PARTIDO", "NM_PARTIDO", "DS_SITUACAO_CANDIDATURA",
    "DS_SIT_TOT_TURNO", "NR_CANDIDATO", "DT_NASCIMENTO",
]


def url_consulta_cand(ano: int) -> str:
    return ("https://cdn.tse.jus.br/estatistica/sead/odsele/consulta_cand/"
            f"consulta_cand_{ano}.zip")


def parse_consulta_cand_csv(conteudo: bytes, url: str, ano: int, limite: int = 0):
    """Lê o CSV oficial de candidatos. Devolve (registros, total_lido)."""
    texto = conteudo.decode("latin-1", "replace")
    leitor = csv.DictReader(io.StringIO(texto), delimiter=";", quotechar='"')
    if not leitor.fieldnames or "SQ_CANDIDATO" not in leitor.fieldnames:
        raise ErroFonte("CSV do TSE sem a coluna SQ_CANDIDATO esperada", url)
    registros, total = [], 0
    for linha in leitor:
        total += 1
        if limite and len(registros) >= limite:
            continue
        dados = {campo: (linha.get(campo) or "").strip() for campo in CAMPOS_GUARDADOS}
        dados["anoEleicao"] = ano
        dados["ficha"] = ("não consultada — ver situação oficial no DivulgaCandContas "
                          "(divulgacandcontas.tse.jus.br); nenhum selo é calculado aqui")
        registros.append(Registro("candidato_tse", dados["SQ_CANDIDATO"], dados, url))
    return registros, total


def extrair_csv_do_zip(conteudo_zip: bytes, ano: int, url: str):
    try:
        pacote = zipfile.ZipFile(io.BytesIO(conteudo_zip))
    except zipfile.BadZipFile:
        raise ErroFonte("arquivo do TSE não é um zip legível", url)
    nomes = [n for n in pacote.namelist() if n.lower().endswith(".csv")]
    if not nomes:
        raise ErroFonte("zip do TSE sem arquivo CSV dentro", url)
    # Prefere o arquivo nacional (BRASIL); senão junta os por UF.
    nacional = [n for n in nomes if "BRASIL" in n.upper()]
    escolhidos = nacional or nomes
    return [(nome, pacote.read(nome)) for nome in escolhidos]


class ColetorTse(Coletor):
    nome = "tse"
    titulo = "TSE (candidatos)"
    fonte_oficial = "Dados Abertos do TSE — https://dadosabertos.tse.jus.br"
    frequencia = "semanal em ano eleitoral; mensal fora dele"

    def coletar(self, ctx: Contexto) -> Resultado:
        ano = int(ctx.env.get("TSE_ANO") or hoje_brasilia().year)
        limite = int(ctx.env.get("TSE_LIMITE") or 0)  # 0 = todos
        max_mb = int(ctx.env.get("TSE_MAX_MB") or 200)
        url = url_consulta_cand(ano)
        resultado = Resultado(urls_consultadas=[url])
        conteudo, url_final, _ = ctx.baixar(
            url, timeout=max(ctx.timeout, 60), max_bytes=max_mb * 1_000_000)
        total_lido = 0
        for nome_csv, conteudo_csv in extrair_csv_do_zip(conteudo, ano, url):
            registros, lidos = parse_consulta_cand_csv(
                conteudo_csv, url_final, ano,
                limite=(limite - len(resultado.registros)) if limite else 0)
            resultado.registros += registros
            total_lido += lidos
            resultado.avisos.append(
                f"{nome_csv}: {lidos} candidatos no arquivo oficial de {ano}")
        chaves_unicas = len({r.chave for r in resultado.registros})
        if chaves_unicas < len(resultado.registros):
            resultado.avisos.append(
                f"{len(resultado.registros) - chaves_unicas} linhas do arquivo repetem "
                "o mesmo SQ_CANDIDATO; na base fica uma por candidato (a última lida)")
        if limite and total_lido > len(resultado.registros):
            resultado.avisos.append(
                f"indexados {len(resultado.registros)} de {total_lido} candidatos "
                f"(teto TSE_LIMITE={limite}); zere o teto para indexar todos")
        if not resultado.registros:
            raise ErroFonte(f"nenhum candidato lido do arquivo do TSE de {ano}", url)
        return resultado
