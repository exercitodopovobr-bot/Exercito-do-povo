"""Assembleia Legislativa do Paraná (ALEP) — proposições e voto nominal.

Fontes oficiais confirmadas em 29/12/2026:

1. Proposições: webservice público da ALEP
   POST http://webservices.assembleia.pr.leg.br/api/public/proposicao/filtrar
   com JSON {"ano": AAAA}. Resposta {"sucesso": true, "lista": [...]}
   com codigo, numero, ano, autor, dataRecebimento, tipoProposicao,
   assunto, ementa, status, localAtual e tramites. (O HTTPS desse host
   desconectou sem resposta na sonda de 29/12/2026; o HTTP oficial
   respondeu. Nenhum dado pessoal vai no corpo — só o ano.)
   Volume real: 4.136 proposições em 2026, a maioria requerimento.
   Pauta do app = tipos legislativos em tramitação (projeto de lei,
   complementar, PEC, decreto legislativo e resolução), mais recentes
   primeiro, teto ALEP_PAUTAS_LIMITE (padrão 500), mais toda
   proposição ligada a uma votação nominal coletada.

2. Voto nominal: a ALEP publica, por sessão plenária, um .zip oficial
   com planilhas .xlsx por item votado (metadados da proposição +
   tabela PARLAMENTAR | PARTIDO | VOTO), no Controle de Votações
   https://transparencia.assembleia.pr.leg.br/plenario/controle-de-votacao
   Exemplo oficial conferido em 29/12/2026 (24ª Sessão Ordinária,
   01/04/2026, 8 itens): ver URL_ZIP_SEMENTE abaixo.
   LIMITE HONESTO: não foi confirmada API/listagem estruturada para
   descobrir as sessões recentes e baixar os zips sozinho — a página
   de controle é interativa. O robô baixa os zips oficiais cujas URLs
   estiverem em ALEP_VOTACOES_ZIP_URLS (separadas por vírgula) e, sem
   variável, a semente oficial acima, sempre rotulada por sessão/data
   e nunca como histórico completo do mandato. URL de sessão nova
   NÃO é gerada por analogia: o nome do arquivo varia e chutar
   endereço seria inventar fonte.

Presença/faltas e emendas estaduais por deputado: as páginas oficiais
existem (Presença em Plenário; emendas no Portal da Transparência do
Governo do Paraná), mas nenhuma fonte estruturada coletável por
deputado foi confirmada em 29/12/2026. A ficha mostra vazio honesto
com link oficial. "NÃO VOTOU" na planilha NÃO vira falta: a planilha
não diz o motivo.
"""

from __future__ import annotations

import io
import os
import re
import unicodedata
import zipfile
import xml.etree.ElementTree as ET
from datetime import date
from urllib.parse import urlparse

from .base import Coletor, Contexto, ErroFonte, Resultado, Registro

BASE = "https://transparencia.assembleia.pr.leg.br"
DOCUMENTACAO = BASE + "/servicos/dados-abertos"
CONTROLE_VOTACOES = BASE + "/plenario/controle-de-votacao"
PRESENCA = BASE + "/plenario/presenca-em-plenario"
WEBSERVICE_PROPOSICOES = (
    "http://webservices.assembleia.pr.leg.br/api/public/proposicao/filtrar")
HOST_ZIP_OFICIAL = "storage2.assembleia.pr.leg.br"
# Semente oficial conferida em 29/12/2026 (sessão de 01/04/2026).
# É uma sessão real, rotulada como tal — não é "as últimas votações".
URL_ZIP_SEMENTE = (
    "https://storage2.assembleia.pr.leg.br/file/public-media/"
    "transparencia/sessoes/2026/"
    "dados_abertos_24_SESS_O_ORDIN_RIA_sess_o_antecipada_do_dia_01_04_1692.zip")

TIPOS_PAUTA = {
    "PROJETO DE LEI", "PROJETO DE LEI COMPLEMENTAR",
    "PROPOSTA DE EMENDA À CONSTITUIÇÃO", "PROJETO DECRETO LEGISLATIVO",
    "PROJETO DE RESOLUÇÃO",
}
LIMITE_PAUTAS_PADRAO = 500


def _sem_acento(texto):
    normalizado = unicodedata.normalize("NFKD", str(texto or ""))
    return "".join(c for c in normalizado
                   if not unicodedata.combining(c)).strip().lower()


def slug_nome(nome):
    """Chave estável do deputado a partir do nome civil da planilha."""
    return re.sub(r"[^a-z0-9]+", "-", _sem_acento(nome)).strip("-")


def _lista_proposicoes(resposta, url):
    if not isinstance(resposta, dict) or resposta.get("sucesso") is not True \
            or not isinstance(resposta.get("lista"), list):
        raise ErroFonte(
            "webservice da ALEP sem o envelope esperado "
            "sucesso=true + lista de proposições", url)
    return resposta["lista"]


def parse_proposicoes_alep(resposta, url):
    """Proposições do envelope documentado (lista; valor = legado)."""
    if isinstance(resposta, dict) and isinstance(resposta.get("lista"), list):
        itens = _lista_proposicoes(resposta, url)
    elif isinstance(resposta, dict) and resposta.get("sucesso") is True \
            and isinstance(resposta.get("valor"), list):
        itens = resposta["valor"]
    else:
        raise ErroFonte(
            "resposta da ALEP sem lista de proposições no formato "
            "documentado (sucesso + lista/valor)", url)
    registros = []
    for item in itens:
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
                "tipoProposicao": item.get("tipoProposicao"),
                "tema": item.get("assunto") or item.get("tema"),
                "dataApresentacao": (item.get("dataRecebimento")
                                     or item.get("dataApresentacao")
                                     or item.get("dataProtocolo")),
                "dataVotacaoPrevista": (item.get("dataVotacaoPrevista")
                                        or item.get("dataVotacao")
                                        or item.get("dataPauta")),
                "qtdTramites": len(tramites) if isinstance(tramites, list) else None,
                "ultimoTramite": tramites[-1] if isinstance(tramites, list) and tramites else None,
            },
            url=url,
        ))
    return registros


def parse_parlamentares_alep(resposta, url):
    """Compatibilidade com o formato antigo sucesso/valor."""
    if not isinstance(resposta, dict) or resposta.get("sucesso") is not True \
            or not isinstance(resposta.get("valor"), list):
        raise ErroFonte(
            "resposta da ALEP sem lista de parlamentares no formato "
            "documentado (sucesso + valor)", url)
    registros = []
    for item in resposta["valor"]:
        if not isinstance(item, dict):
            continue
        registros.append(Registro(
            tipo="deputado_estadual",
            chave=str(item.get("codigo") if item.get("codigo") is not None
                      else item.get("id") if item.get("id") is not None
                      else item.get("nome")),
            dados={
                "nivel": "estadual", "local": "Paraná",
                "codigo": item.get("codigo", item.get("id")),
                "nome": item.get("nome"),
                "partido": item.get("partido", item.get("siglaPartido")),
                "email": item.get("email"),
            },
            url=url,
        ))
    return registros


# ---- planilha oficial de votação nominal (.xlsx dentro do .zip) ----

_NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
_TAG_T = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t"
_TAG_R = ("{http://schemas.openxmlformats.org/officeDocument/2006/"
          "relationships}id")


def _texto_celula(celula, compartilhados):
    tipo = celula.get("t")
    if tipo == "inlineStr":
        return "".join(t.text or "" for t in celula.iter(_TAG_T))
    valor = celula.find("m:v", _NS)
    if valor is None or valor.text is None:
        return ""
    if tipo == "s":
        try:
            return compartilhados[int(valor.text)]
        except (ValueError, IndexError):
            return ""
    return valor.text


def ler_xlsx_linhas(conteudo):
    """Primeira planilha do .xlsx como lista de linhas de texto.

    Só biblioteca padrão (zipfile + XML). Célula vazia vira "".
    """
    pacote = zipfile.ZipFile(io.BytesIO(conteudo))
    compartilhados = []
    if "xl/sharedStrings.xml" in pacote.namelist():
        raiz = ET.fromstring(pacote.read("xl/sharedStrings.xml"))
        for item in raiz.findall("m:si", _NS):
            compartilhados.append(
                "".join(t.text or "" for t in item.iter(_TAG_T)))
    caminho_folha = "xl/worksheets/sheet1.xml"
    try:
        workbook = ET.fromstring(pacote.read("xl/workbook.xml"))
        rels = ET.fromstring(pacote.read("xl/_rels/workbook.xml.rels"))
        destinos = {rel.get("Id"): rel.get("Target") for rel in rels}
        folha = workbook.find(".//m:sheet", _NS)
        destino = destinos.get(folha.get(_TAG_R))
        if destino:
            caminho_folha = destino if destino.startswith("xl/") \
                else "xl/" + destino.lstrip("/")
    except Exception:
        pass
    if caminho_folha not in pacote.namelist():
        folhas = [n for n in pacote.namelist()
                  if n.startswith("xl/worksheets/") and n.endswith(".xml")]
        if not folhas:
            raise ErroFonte("planilha da ALEP sem folha de dados")
        caminho_folha = sorted(folhas)[0]
    raiz = ET.fromstring(pacote.read(caminho_folha))
    linhas = []
    for linha in raiz.findall(".//m:sheetData/m:row", _NS):
        celulas = {}
        maior = -1
        for celula in linha.findall("m:c", _NS):
            letras = re.match(r"([A-Z]+)", celula.get("r") or "")
            if not letras:
                continue
            coluna = 0
            for letra in letras.group(1):
                coluna = coluna * 26 + (ord(letra) - 64)
            coluna -= 1
            celulas[coluna] = _texto_celula(celula, compartilhados).strip()
            maior = max(maior, coluna)
        linhas.append([celulas.get(i, "") for i in range(maior + 1)])
    return linhas


def _rotulo(texto):
    return re.sub(r"[^a-z0-9]+", " ", _sem_acento(texto)).strip()


def parse_planilha_votacao_alep(linhas, nome_arquivo, url_zip):
    """Uma planilha = um item votado, com voto nominal por deputado.

    Formato oficial conferido: linhas de metadado "Rótulo: valor" (ou
    rótulo numa célula e valor na seguinte) e depois a tabela
    PARLAMENTAR | PARTIDO | VOTO. Campo ausente fica None — nada é
    completado por chute, e "NÃO VOTOU" nunca vira falta.
    """
    metadados = {}
    votos = []
    na_tabela = False
    for linha in linhas:
        celulas = [c.strip() for c in linha]
        if not any(celulas):
            continue
        rotulos = [_rotulo(c) for c in celulas]
        if "parlamentar" in rotulos and "voto" in rotulos:
            na_tabela = True
            continue
        if na_tabela:
            if len(celulas) >= 3 and celulas[0] and celulas[2]:
                votos.append({"nome": celulas[0], "partido": celulas[1],
                              "voto": celulas[2].upper()})
            continue
        primeira = celulas[0]
        if ":" in primeira and primeira.split(":", 1)[1].strip() \
                and len(primeira.split(":", 1)[0]) <= 60:
            rotulo, valor = primeira.split(":", 1)
            metadados[_rotulo(rotulo)] = valor.strip()
        elif len(celulas) >= 2 and celulas[1]:
            metadados[_rotulo(primeira.rstrip(":"))] = celulas[1]

    def campo(*rotulos):
        for rotulo in rotulos:
            if metadados.get(rotulo):
                return metadados[rotulo]
        return None

    titulo = campo("proposicao", "projeto", "materia", "titulo",
                   "descricao")
    if not titulo:
        for rotulo, valor in metadados.items():
            if rotulo.startswith("item") and valor:
                titulo = valor
                break
    achado_arquivo = re.search(
        r"ITEM-(\d+)-(\d+)-(.+)\.xlsx$", nome_arquivo, flags=re.IGNORECASE)
    numero = ano = tipo = None
    if titulo:
        achado = re.search(r"(\d{1,6})\s*/\s*(\d{4})", titulo)
        if achado:
            numero, ano = int(achado.group(1)), int(achado.group(2))
            tipo = re.sub(r"(?:n[ºo.]?\s*)?\d+\s*/\s*\d{4}.*$", "",
                          titulo, flags=re.IGNORECASE).strip(" -–—")
    if achado_arquivo and not tipo:
        tipo = achado_arquivo.group(3).strip()
    sessao = campo("sessao reuniao", "sessao", "sessao plenaria", "reuniao")
    data_hora = campo("data", "data e hora", "data hora", "data da sessao")
    if data_hora:
        m = re.search(r"(\d{2})/(\d{2})/(\d{4})(?:\D+(\d{2}):(\d{2}))?",
                      data_hora)
        if m:
            data_hora = (f"{m.group(3)}-{m.group(2)}-{m.group(1)}"
                         + (f"T{m.group(4)}:{m.group(5)}:00"
                            if m.group(4) else ""))
    chave_item = (achado_arquivo.group(2) if achado_arquivo
                  else slug_nome(titulo or nome_arquivo))
    votacao_id = f"alep-votacao:{chave_item}:{(data_hora or '')[:10]}"
    dados_votacao = {
        "nivel": "estadual", "local": "Paraná", "uf": "PR",
        "id": votacao_id,
        "sessao": sessao,
        "dataHora": data_hora,
        "item": achado_arquivo.group(1) if achado_arquivo else None,
        "codigoPlanilha": achado_arquivo.group(2) if achado_arquivo else None,
        "tipoProposicao": tipo,
        "numero": numero, "ano": ano,
        "tituloOficial": titulo,
        "autor": campo("autor", "autores", "autoria"),
        "ementa": campo("ementa", "assunto da proposicao"),
        "assunto": campo("assunto", "tema"),
        "observacao": campo("observacao", "observacoes"),
        "tipoVotacao": campo("tipo de votacao", "votacao"),
        "turno": campo("turno", "modelo", "modelo turno"),
        "quorum": campo("quorum"),
        "totalPresentes": campo("total de presentes", "presentes",
                                "total presentes"),
        "resultado": campo("resultado da votacao", "resultado"),
        "sim": campo("votos sim", "sim"), "nao": campo("voto nao", "nao"),
        "abstencoes": campo("voto abster", "abster", "abstencoes", "abstencao"),
        "arquivo": nome_arquivo,
        "metadados": metadados,
    }
    registros = [Registro("votacao_estadual", votacao_id,
                          dados_votacao, url_zip)]
    for voto in votos:
        registros.append(Registro(
            "voto_estadual", f"{votacao_id}:{slug_nome(voto['nome'])}",
            {"nivel": "estadual", "local": "Paraná", "uf": "PR",
             "votacaoId": votacao_id, "nome": voto["nome"],
             "partido": voto["partido"], "voto": voto["voto"],
             "dataHora": data_hora},
            url_zip))
        registros.append(Registro(
            "deputado_estadual", slug_nome(voto["nome"]),
            {"nivel": "estadual", "local": "Paraná", "uf": "PR",
             "nome": voto["nome"], "partido": voto["partido"],
             "partidoRotulo": "partido impresso na planilha oficial "
                              "da votação coletada"},
            url_zip))
    return registros


def parse_zip_votacoes_alep(conteudo, url_zip):
    try:
        pacote = zipfile.ZipFile(io.BytesIO(conteudo))
    except zipfile.BadZipFile as e:
        raise ErroFonte(f"arquivo oficial da ALEP não é um zip válido: {e}",
                        url_zip)
    registros = []
    for nome in sorted(pacote.namelist()):
        if nome.lower().endswith(".xlsx"):
            registros += parse_planilha_votacao_alep(
                ler_xlsx_linhas(pacote.read(nome)), nome, url_zip)
    if not registros:
        raise ErroFonte(
            "zip oficial da ALEP sem planilha de votação nominal", url_zip)
    return registros


class ColetorAlep(Coletor):
    nome = "alep"
    titulo = "Assembleia Legislativa do Paraná (ALEP)"
    fonte_oficial = ("Webservice de proposições + Controle de Votações "
                     f"da ALEP — {DOCUMENTACAO}")
    frequencia = "diária"

    def _urls_zip(self, ctx):
        bruto = (ctx.env.get("ALEP_VOTACOES_ZIP_URLS")
                 or os.environ.get("ALEP_VOTACOES_ZIP_URLS") or "")
        urls = [u.strip() for u in re.split(r"[,\n;]+", bruto) if u.strip()]
        return urls or [URL_ZIP_SEMENTE]

    def coletar(self, ctx: Contexto) -> Resultado:
        resultado = Resultado()
        falhas = []

        # 1) Votações nominais primeiro: elas definem quais proposições
        #    entram na pauta mesmo arquivadas (ligação voto × pauta).
        votacoes = []
        for url in self._urls_zip(ctx):
            resultado.urls_consultadas.append(url)
            if urlparse(url).scheme != "https" \
                    or (urlparse(url).hostname or "") != HOST_ZIP_OFICIAL:
                falhas.append(
                    f"zip de votações fora do host oficial da ALEP "
                    f"({HOST_ZIP_OFICIAL}): {url}")
                continue
            try:
                conteudo, _url_final, _tipo = ctx.baixar(
                    url, timeout=max(ctx.timeout, 30.0),
                    max_bytes=20_000_000)
                novos = parse_zip_votacoes_alep(conteudo, url)
                votacoes += novos
                resultado.registros += novos
            except ErroFonte as e:
                falhas.append(f"votações nominais ({url}): {e.mensagem}")
            except AttributeError as e:
                # Contexto antigo sem o método (base.py desencontrado do
                # alep.py, 29/12/2026): falha parcial registrada, nunca
                # aborta o coletor nem perde o que já foi coletado.
                falhas.append(f"votações nominais ({url}): {e}")
        if votacoes:
            resultado.avisos.append(
                "voto nominal estadual coletado das planilhas oficiais "
                "das sessões configuradas em ALEP_VOTACOES_ZIP_URLS "
                "(sem variável, a sessão oficial de 01/04/2026). A ALEP "
                "não expõe listagem estruturada das sessões recentes "
                f"em {CONTROLE_VOTACOES} — sessão nova entra quando a "
                "URL oficial do zip for configurada; nenhuma URL é "
                "gerada por analogia.")
        chaves_votadas = {
            (str(r.dados.get("tipoProposicao") or "").upper(),
             r.dados.get("numero"), r.dados.get("ano"))
            for r in votacoes if r.tipo == "votacao_estadual"}

        # 2) Proposições do ano atual e do anterior (pauta aberta +
        #    proposição votada). Falha aqui não apaga o voto coletado.
        ano_atual = date.today().year
        proposicoes = []
        for ano in (ano_atual, ano_atual - 1):
            resultado.urls_consultadas.append(WEBSERVICE_PROPOSICOES)
            try:
                baixar_post = getattr(ctx, "baixar_json_post", None)
                if not callable(baixar_post):
                    raise ErroFonte(
                        "Contexto sem baixar_json_post — base.py "
                        "desencontrado do alep.py; publicar os dois "
                        "juntos", WEBSERVICE_PROPOSICOES)
                resposta, _ = baixar_post(
                    WEBSERVICE_PROPOSICOES, {"ano": ano},
                    timeout=max(ctx.timeout, 60.0))
                proposicoes += parse_proposicoes_alep(
                    resposta, WEBSERVICE_PROPOSICOES)
            except ErroFonte as e:
                falhas.append(f"proposições {ano}: {e.mensagem}")
            except AttributeError as e:
                # Idem: sem baixar_json_post no Contexto, as proposições
                # viram falha parcial e o voto nominal coletado importa.
                falhas.append(f"proposições {ano}: {e}")
        if proposicoes:
            limite = max(1, int(ctx.env.get("ALEP_PAUTAS_LIMITE")
                                or LIMITE_PAUTAS_PADRAO))
            abertas = [r for r in proposicoes
                       if str(r.dados.get("tipoProposicao") or "").upper()
                       in TIPOS_PAUTA
                       and str(r.dados.get("status") or "").upper()
                       == "TRAMITANDO"]
            abertas.sort(
                key=lambda r: str(r.dados.get("dataApresentacao") or ""),
                reverse=True)
            escolhidas = {r.chave: r for r in abertas[:limite]}
            if len(abertas) > limite:
                resultado.avisos.append(
                    f"pautas estaduais cortadas nas {limite} mais "
                    f"recentes de {len(abertas)} em tramitação "
                    "(ALEP_PAUTAS_LIMITE)")
            for registro in proposicoes:
                chave = (str(registro.dados.get("tipoProposicao") or "").upper(),
                         registro.dados.get("numero"),
                         registro.dados.get("ano"))
                if chave in chaves_votadas:
                    escolhidas[registro.chave] = registro
            resultado.registros += list(escolhidas.values())

        if not resultado.registros:
            raise ErroFonte(
                "nenhum dado da ALEP foi coletado. " + " | ".join(falhas)
                + f" (documentação oficial: {DOCUMENTACAO})",
                DOCUMENTACAO)
        resultado.avisos += [f"parte não coletada — {f}" for f in falhas]
        resultado.avisos.append(
            "presença/faltas e emendas estaduais por deputado sem "
            "fonte estruturada coletável confirmada em 29/12/2026 — "
            f"ficha mostra vazio honesto com link oficial ({PRESENCA}).")
        return resultado
