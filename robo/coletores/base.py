"""Base comum do robô de dados do Exército do Povo.

Regras que valem para todas as fontes:
- Só dado oficial, sempre gravado com fonte, URL consultada e data/hora da coleta.
- Se a fonte falhar, o erro é registrado e o dado anterior fica como está.
  Nunca se inventa dado substituto.
- Só biblioteca padrão do Python (urllib, json, sqlite3, csv...): custo R$ 0,
  roda em qualquer computador ou servidor gratuito.

Base local: um único SQLite (dados/robo.db). Motivo: permite cruzar fontes
(ex.: emenda x contrato), guardar o histórico de coletas/erros e continua
sendo um arquivo só, fácil de copiar e espelhar. A saída que o app lê é o
resumo por esfera, dados/resumo-<esfera>.json (ver resumo.py).
"""

from __future__ import annotations

import json
import os
import re
import sqlite3
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path

# Horário de Brasília (UTC-3, sem horário de verão desde 2019).
FUSO_BRASILIA = timezone(timedelta(hours=-3), "America/Sao_Paulo")
USER_AGENT = "ExercitoDoPovo-Robo/0.1 (dados abertos oficiais; contato pelo app)"


def agora_iso() -> str:
    return datetime.now(FUSO_BRASILIA).isoformat(timespec="seconds")


def hoje_brasilia():
    return datetime.now(FUSO_BRASILIA).date()


class ErroFonte(Exception):
    """A fonte oficial não respondeu ou respondeu algo inutilizável."""

    def __init__(self, mensagem: str, url: str = ""):
        super().__init__(mensagem)
        self.mensagem = mensagem
        self.url = url


@dataclass
class Registro:
    """Um item coletado. `dados` guarda o conteúdo como veio da fonte
    (campos selecionados quando o original é gigante), sem reescrever número."""

    tipo: str          # ex.: "proposicao", "votacao_camara", "emenda"
    chave: str         # identificador estável na fonte (id, código, número)
    dados: dict
    url: str           # URL oficial de onde este item veio


@dataclass
class Resultado:
    registros: list = field(default_factory=list)        # list[Registro]
    urls_consultadas: list = field(default_factory=list)
    avisos: list = field(default_factory=list)           # falhas parciais, limites
    status: str = "ok"                                   # ok | sem_chave | sem_fonte
    mensagem: str = ""


@dataclass
class Contexto:
    dados_dir: Path
    timeout: float = 20.0
    env: dict = field(default_factory=lambda: dict(os.environ))
    # Funções de rede injetáveis: os testes offline trocam por fixtures.
    baixar: object = None        # (url, headers, timeout, max_bytes) -> (bytes, url_final, tipo)
    baixar_json: object = None   # (url, headers, timeout) -> (objeto, url_final)
    # POST JSON p/ fonte oficial que só filtra assim (ALEP). Testes
    # injetam fixture; sem injeção, usa a rede de verdade.
    baixar_json_post: object = None  # (url, corpo, headers, timeout) -> (objeto, url_final)

    def __post_init__(self):
        if self.baixar is None:
            self.baixar = baixar_http
        if self.baixar_json is None:
            self.baixar_json = lambda url, headers=None, timeout=None: baixar_json_http(
                url, headers=headers, timeout=timeout or self.timeout
            )
        if self.baixar_json_post is None:
            self.baixar_json_post = (
                lambda url, corpo, headers=None, timeout=None:
                baixar_json_post_http(
                    url, corpo, headers=headers,
                    timeout=timeout or self.timeout))


def baixar_http(url, headers=None, timeout=20.0, max_bytes=60_000_000,
                dados=None):
    """Baixa bytes de uma URL oficial. Levanta ErroFonte com o erro exato.

    Com `dados` (bytes), vira POST — usado só onde a fonte oficial
    exige POST para filtrar (webservice da ALEP)."""
    cabecalhos = {"User-Agent": USER_AGENT}
    if headers:
        cabecalhos.update(headers)
    pedido = urllib.request.Request(url, headers=cabecalhos, data=dados)
    try:
        with urllib.request.urlopen(pedido, timeout=timeout) as resposta:
            corpo = resposta.read(max_bytes + 1)
            if len(corpo) > max_bytes:
                raise ErroFonte(
                    f"arquivo maior que o limite de {max_bytes} bytes; não baixado inteiro",
                    url,
                )
            return corpo, resposta.geturl(), resposta.headers.get_content_type()
    except urllib.error.HTTPError as e:
        trecho = ""
        try:
            trecho = e.read(300).decode("utf-8", "replace").strip()
        except Exception:
            pass
        raise ErroFonte(f"HTTP {e.code} {e.reason}" + (f" — {trecho[:200]}" if trecho else ""), url)
    except urllib.error.URLError as e:
        raise ErroFonte(f"sem conexão com a fonte: {e.reason}", url)
    except TimeoutError:
        raise ErroFonte(f"tempo esgotado ({timeout}s) esperando a fonte", url)
    except OSError as e:
        raise ErroFonte(f"erro de rede: {e}", url)


def baixar_json_http(url, headers=None, timeout=20.0):
    cabecalhos = {"Accept": "application/json"}
    if headers:
        cabecalhos.update(headers)
    corpo, url_final, _ = baixar_http(url, headers=cabecalhos, timeout=timeout)
    if not corpo.strip():
        # Corpo vazio (ex.: HTTP 204 do PNCP = zero itens no período).
        # Devolve None; cada coletor decide o que vazio significa na fonte.
        return None, url_final
    try:
        return json.loads(corpo.decode("utf-8", "replace")), url_final
    except json.JSONDecodeError as e:
        raise ErroFonte(f"a fonte não devolveu JSON válido: {e}", url)


def baixar_json_post_http(url, corpo, headers=None, timeout=20.0):
    """POST JSON em fonte oficial (filtro da ALEP) e lê o JSON de volta."""
    cabecalhos = {"Accept": "application/json",
                  "Content-Type": "application/json"}
    if headers:
        cabecalhos.update(headers)
    dados = json.dumps(corpo, ensure_ascii=False).encode("utf-8")
    resposta, url_final, _ = baixar_http(
        url, headers=cabecalhos, timeout=timeout, dados=dados)
    if not resposta.strip():
        return None, url_final
    try:
        return json.loads(resposta.decode("utf-8", "replace")), url_final
    except json.JSONDecodeError as e:
        raise ErroFonte(f"a fonte não devolveu JSON válido: {e}", url)


def numero_br(valor):
    """Converte número da fonte (float, int ou texto '1.234.567,89') p/ float.
    Devolve None quando não dá para ler com segurança (nunca chuta)."""
    if valor is None or valor == "":
        return None
    if isinstance(valor, (int, float)):
        return float(valor)
    texto = str(valor).strip().replace("R$", "").strip()
    if not re.fullmatch(r"-?[\d\.,]+", texto):
        return None
    if "," in texto:  # formato brasileiro: ponto = milhar, vírgula = decimal
        texto = texto.replace(".", "").replace(",", ".")
    try:
        return float(texto)
    except ValueError:
        return None


class Banco:
    """SQLite local: registros atuais + histórico de coletas (com erros)."""

    def __init__(self, caminho: Path):
        caminho.parent.mkdir(parents=True, exist_ok=True)
        self.conexao = sqlite3.connect(str(caminho))
        self.conexao.row_factory = sqlite3.Row
        self.conexao.executescript(
            """
            CREATE TABLE IF NOT EXISTS registros (
                fonte TEXT NOT NULL,
                tipo TEXT NOT NULL,
                chave TEXT NOT NULL,
                dados_json TEXT NOT NULL,
                url TEXT NOT NULL,
                coletado_em TEXT NOT NULL,
                PRIMARY KEY (fonte, tipo, chave)
            );
            CREATE TABLE IF NOT EXISTS coletas (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                fonte TEXT NOT NULL,
                iniciado_em TEXT NOT NULL,
                terminado_em TEXT NOT NULL,
                status TEXT NOT NULL,          -- ok | erro | sem_chave | sem_fonte
                qtd_registros INTEGER NOT NULL DEFAULT 0,
                urls_json TEXT NOT NULL DEFAULT '[]',
                avisos_json TEXT NOT NULL DEFAULT '[]',
                erro TEXT NOT NULL DEFAULT ''
            );
            """
        )
        self.conexao.commit()

    def gravar_registros(self, fonte: str, registros, coletado_em: str):
        """Insere/atualiza por chave. Só é chamado quando a coleta deu certo;
        registro que some da fonte não é apagado aqui (fica o último visto,
        com a data dele — o app mostra a data)."""
        linhas = [
            (fonte, r.tipo, str(r.chave), json.dumps(r.dados, ensure_ascii=False),
             r.url, coletado_em)
            for r in registros
        ]
        self.conexao.executemany(
            "INSERT INTO registros (fonte, tipo, chave, dados_json, url, coletado_em) "
            "VALUES (?, ?, ?, ?, ?, ?) "
            "ON CONFLICT(fonte, tipo, chave) DO UPDATE SET "
            "dados_json=excluded.dados_json, url=excluded.url, coletado_em=excluded.coletado_em",
            linhas,
        )
        self.conexao.commit()

    def registrar_coleta(self, fonte, iniciado_em, status, qtd=0, urls=None,
                         avisos=None, erro=""):
        self.conexao.execute(
            "INSERT INTO coletas (fonte, iniciado_em, terminado_em, status, "
            "qtd_registros, urls_json, avisos_json, erro) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (fonte, iniciado_em, agora_iso(), status, qtd,
             json.dumps(urls or [], ensure_ascii=False),
             json.dumps(avisos or [], ensure_ascii=False), erro),
        )
        self.conexao.commit()

    def ultima_coleta(self, fonte: str):
        linha = self.conexao.execute(
            "SELECT * FROM coletas WHERE fonte = ? ORDER BY id DESC LIMIT 1", (fonte,)
        ).fetchone()
        return dict(linha) if linha else None

    def contar(self, fonte: str = None, tipo: str = None) -> int:
        sql, params = "SELECT COUNT(*) FROM registros WHERE 1=1", []
        if fonte:
            sql += " AND fonte = ?"; params.append(fonte)
        if tipo:
            sql += " AND tipo = ?"; params.append(tipo)
        return self.conexao.execute(sql, params).fetchone()[0]

    def buscar(self, fonte: str, tipo: str, limite: int = 50):
        linhas = self.conexao.execute(
            "SELECT * FROM registros WHERE fonte = ? AND tipo = ? "
            "ORDER BY coletado_em DESC, chave DESC LIMIT ?",
            (fonte, tipo, limite),
        ).fetchall()
        resultado = []
        for linha in linhas:
            item = dict(linha)
            item["dados"] = json.loads(item.pop("dados_json"))
            resultado.append(item)
        return resultado

    def fechar(self):
        self.conexao.close()


class Coletor:
    nome = ""            # chave curta: camara, senado, transparencia, pncp, receita, tse
    titulo = ""          # nome para gente ler
    fonte_oficial = ""   # órgão + endereço base
    frequencia = ""      # frequência sugerida de coleta

    def coletar(self, ctx: Contexto) -> Resultado:
        raise NotImplementedError


def executar_coletor(banco: Banco, coletor: Coletor, ctx: Contexto) -> dict:
    """Roda um coletor com a regra central: falhou -> registra o erro e
    NÃO mexe nos registros anteriores; deu certo -> grava com fonte/data."""
    iniciado = agora_iso()
    try:
        resultado = coletor.coletar(ctx)
    except ErroFonte as e:
        banco.registrar_coleta(coletor.nome, iniciado, "erro",
                               urls=[e.url] if e.url else [], erro=e.mensagem)
        return {"fonte": coletor.nome, "status": "erro", "erro": e.mensagem,
                "qtd": 0, "avisos": []}
    except Exception as e:  # erro inesperado também vira registro, não quebra o robô
        mensagem = f"erro inesperado no coletor: {type(e).__name__}: {e}"
        banco.registrar_coleta(coletor.nome, iniciado, "erro", erro=mensagem)
        return {"fonte": coletor.nome, "status": "erro", "erro": mensagem,
                "qtd": 0, "avisos": []}
    if resultado.status == "ok" and resultado.registros:
        banco.gravar_registros(coletor.nome, resultado.registros, agora_iso())
    banco.registrar_coleta(
        coletor.nome, iniciado, resultado.status,
        qtd=len(resultado.registros), urls=resultado.urls_consultadas,
        avisos=resultado.avisos,
        erro=resultado.mensagem if resultado.status != "ok" else "",
    )
    return {"fonte": coletor.nome, "status": resultado.status,
            "qtd": len(resultado.registros), "avisos": resultado.avisos,
            "mensagem": resultado.mensagem}
