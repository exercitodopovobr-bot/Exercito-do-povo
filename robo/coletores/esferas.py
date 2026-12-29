"""Configuração dos três robôs — um por esfera (federal/estadual/municipal).

Separação pedida em 28/12/2026: cada esfera roda no seu próprio workflow
do GitHub Actions, com seu resumo e sua importação; a falha de uma não
derruba as outras. Este módulo é só configuração (nomes de coletores,
fontes por UF e por município) — nenhum coletor é importado aqui, para
não criar ciclo; quem monta as instâncias é coletores/__init__.py.

Como cresce, conforme os cadastros do app:
- Estadual: ASSEMBLEIAS_POR_UF guarda a fonte oficial coletável de cada
  UF que já tem coletor. UF cadastrada sem fonte aqui = status
  "sem_fonte" honesto no resumo (nada é inventado nem raspado). As UFs
  cadastradas vêm de ROBO_UFS_CADASTRADAS (ex.: "PR,SP"); padrão: só PR.
- Municipal: MUNICIPIOS guarda, por cidade/UF, a Câmara (coletor ou
  sem_fonte) e a prefeitura do Observatório (CNPJ oficial confirmado).
  Os municípios cadastrados vêm de ROBO_MUNICIPIOS_CADASTRADOS
  (ex.: "Maringá/PR;Paiçandu/PR"); padrão: Maringá e Paiçandu.
  Município cadastrado fora desta lista = sem_fonte honesto até alguém
  confirmar a fonte oficial e cadastrar aqui.

Para adicionar uma UF/município com fonte de verdade: confirmar a API/
dado aberto oficial, escrever o coletor, registrar aqui (coletor +
fonte_oficial) e incluir a UF/cidade na variável de cadastro.
"""

from __future__ import annotations

import os
import unicodedata

ESFERAS = ("federal", "estadual", "municipal")

# Coletores de cada robô, na ordem de execução dentro da esfera.
# - Federal: Câmara, Senado, Portal da Transparência/emendas, PNCP
#   federal, Receita, TSE (+ pautas federais, geradas de Câmara/Senado).
# - Estadual: Assembleias Legislativas com fonte cadastrada (hoje ALEP/PR).
# - Municipal: Câmaras municipais cadastradas + Observatório das
#   prefeituras (PNCP por CNPJ da prefeitura).
FONTES_POR_ESFERA = {
    "federal": ["camara", "senado", "transparencia", "dinheiro", "fichas",
                "pncp", "receita", "tse"],
    "estadual": ["alep"],
    "municipal": ["maringa", "paicandu", "observatorio"],
}

ESFERA_DA_FONTE = {
    fonte: esfera
    for esfera, fontes in FONTES_POR_ESFERA.items()
    for fonte in fontes
}

UFS_BRASIL = {
    "AC": "Acre", "AL": "Alagoas", "AP": "Amapá", "AM": "Amazonas",
    "BA": "Bahia", "CE": "Ceará", "DF": "Distrito Federal",
    "ES": "Espírito Santo", "GO": "Goiás", "MA": "Maranhão",
    "MT": "Mato Grosso", "MS": "Mato Grosso do Sul", "MG": "Minas Gerais",
    "PA": "Pará", "PB": "Paraíba", "PR": "Paraná", "PE": "Pernambuco",
    "PI": "Piauí", "RJ": "Rio de Janeiro", "RN": "Rio Grande do Norte",
    "RS": "Rio Grande do Sul", "RO": "Rondônia", "RR": "Roraima",
    "SC": "Santa Catarina", "SP": "São Paulo", "SE": "Sergipe",
    "TO": "Tocantins",
}

# Assembleias com fonte oficial coletável já confirmada e coletor pronto.
# UF que não está aqui não tem coleta estadual ainda (sem_fonte honesto).
ASSEMBLEIAS_POR_UF = {
    "PR": {
        "uf": "PR",
        "estado": "Paraná",
        "casa": "Assembleia Legislativa do Paraná (ALEP)",
        "coletor": "alep",
        "fonte_oficial": ("https://transparencia.assembleia.pr.leg.br"
                          "/servicos/dados-abertos"),
        "status": "com_fonte",
    },
}

# Municípios com fonte confirmada. A prefeitura entra no Observatório
# pelo CNPJ oficial (confirmado em fonte oficial em 28/12/2026 — ver
# coletores/observatorio.py); a Câmara, pelo coletor indicado ou
# sem_fonte quando ainda não há dado aberto legislativo coletável.
MUNICIPIOS = [
    {
        "municipio": "Maringá",
        "uf": "PR",
        "camara": {
            "casa": "Câmara Municipal de Maringá",
            "coletor": "maringa",
            "fonte_oficial": "https://sapl.cmm.pr.gov.br/api/",
            "status": "com_fonte",
        },
        "prefeitura": {
            "prefeitura": "Prefeitura Municipal de Maringá",
            "municipio": "Maringá",
            "uf": "PR",
            "cnpj": "76282656000106",  # 76.282.656/0001-06
        },
    },
    {
        "municipio": "Paiçandu",
        "uf": "PR",
        "camara": {
            "casa": "Câmara Municipal de Paiçandu",
            "coletor": "paicandu",
            "fonte_oficial": "https://cmpaicandu.pr.gov.br",
            # Nenhuma API/dado aberto legislativo localizado em
            # 28/12/2026: o coletor registra sem_fonte, sem inventar.
            "status": "sem_fonte",
        },
        "prefeitura": {
            "prefeitura": "Prefeitura Municipal de Paiçandu",
            "municipio": "Paiçandu",
            "uf": "PR",
            "cnpj": "76282664000152",  # 76.282.664/0001-52
        },
    },
]


def _env(env):
    return os.environ if env is None else env


def _sem_acento(texto) -> str:
    normalizado = unicodedata.normalize("NFKD", str(texto or ""))
    return "".join(c for c in normalizado
                   if not unicodedata.combining(c)).strip().lower()


def esfera_valida(esfera) -> bool:
    return esfera in ESFERAS


def ufs_cadastradas(env=None) -> list:
    """UFs com cadastro no app (ROBO_UFS_CADASTRADAS="PR,SP").
    Padrão: só PR, que é a UF com fonte estadual hoje."""
    bruto = (_env(env).get("ROBO_UFS_CADASTRADAS") or "").strip()
    if not bruto:
        return ["PR"]
    ufs = []
    for parte in bruto.replace(";", ",").split(","):
        uf = parte.strip().upper()
        if uf and uf not in ufs:
            ufs.append(uf)
    return ufs or ["PR"]


def status_assembleias(env=None) -> dict:
    """Status honesto da esfera estadual por UF cadastrada."""
    status = {}
    for uf in ufs_cadastradas(env):
        fonte = ASSEMBLEIAS_POR_UF.get(uf)
        if fonte:
            status[uf] = dict(fonte)
        else:
            status[uf] = {
                "uf": uf,
                "estado": UFS_BRASIL.get(uf),
                "casa": None,
                "coletor": None,
                "fonte_oficial": None,
                "status": "sem_fonte",
                "aviso": (
                    f"nenhuma fonte oficial coletável da Assembleia de "
                    f"{UFS_BRASIL.get(uf, uf)} cadastrada ainda — nada é "
                    "inventado nem raspado. Quando a API/dado aberto "
                    "oficial for confirmado, cadastrar em "
                    "coletores/esferas.py (ASSEMBLEIAS_POR_UF) com o "
                    "coletor da UF."),
            }
    return status


def _municipio_conhecido(municipio, uf):
    for config in MUNICIPIOS:
        if (_sem_acento(config["municipio"]) == _sem_acento(municipio)
                and config["uf"] == uf):
            return config
    return None


def municipios_cadastrados(env=None) -> list:
    """Municípios com cadastro no app
    (ROBO_MUNICIPIOS_CADASTRADOS="Maringá/PR;Paiçandu/PR").
    Padrão: Maringá/PR e Paiçandu/PR. Município fora de MUNICIPIOS
    volta com Câmara e prefeitura sem_fonte (vazio honesto)."""
    bruto = (_env(env).get("ROBO_MUNICIPIOS_CADASTRADOS") or "").strip()
    if not bruto:
        return [dict(config) for config in MUNICIPIOS]
    cadastrados = []
    vistos = set()
    for parte in bruto.split(";"):
        parte = parte.strip()
        if not parte:
            continue
        if "/" in parte:
            municipio, uf = parte.rsplit("/", 1)
            municipio, uf = municipio.strip(), uf.strip().upper()
        else:
            municipio, uf = parte, ""
        chave = (_sem_acento(municipio), uf)
        if not municipio or chave in vistos:
            continue
        vistos.add(chave)
        conhecido = _municipio_conhecido(municipio, uf)
        if conhecido:
            cadastrados.append(dict(conhecido))
        else:
            cadastrados.append({
                "municipio": municipio,
                "uf": uf or None,
                "camara": {
                    "casa": f"Câmara Municipal de {municipio}",
                    "coletor": None,
                    "fonte_oficial": None,
                    "status": "sem_fonte",
                    "aviso": (
                        "município cadastrado, mas nenhuma fonte oficial "
                        "coletável da Câmara foi confirmada/cadastrada "
                        "ainda — vazio honesto, nada inventado. "
                        "Confirmar SAPL/API oficial e cadastrar em "
                        "coletores/esferas.py (MUNICIPIOS)."),
                },
                "prefeitura": None,
            })
    return cadastrados or [dict(config) for config in MUNICIPIOS]


def status_municipios(env=None) -> dict:
    """Status honesto da esfera municipal por município cadastrado,
    chave "Município/UF"."""
    status = {}
    for config in municipios_cadastrados(env):
        chave = f"{config['municipio']}/{config['uf']}" if config["uf"] \
            else config["municipio"]
        status[chave] = {
            "municipio": config["municipio"],
            "uf": config["uf"],
            "camara": dict(config["camara"]),
            "observatorio": (
                {"status": "com_fonte",
                 "prefeitura": config["prefeitura"]["prefeitura"],
                 "cnpj": config["prefeitura"]["cnpj"],
                 "fonte_oficial": "https://pncp.gov.br/api/consulta"}
                if config.get("prefeitura") else
                {"status": "sem_fonte",
                 "aviso": ("prefeitura sem CNPJ oficial confirmado/"
                           "cadastrado para o Observatório (PNCP) — "
                           "nada é coletado nem inventado.")}),
        }
    return status


def prefeituras_cadastradas(env=None) -> list:
    """Prefeituras do Observatório entre os municípios cadastrados
    (formato que coletores/observatorio.py consome)."""
    return [dict(config["prefeitura"])
            for config in municipios_cadastrados(env)
            if config.get("prefeitura")]


def fontes_da_esfera(esfera, env=None) -> list:
    """Nomes dos coletores que a esfera roda, respeitando os cadastros:
    estadual só roda a Assembleia de UF cadastrada com fonte; municipal
    só roda Câmara de município cadastrado (+ Observatório se houver
    prefeitura cadastrada). Federal roda sempre as suas fontes."""
    if esfera == "federal":
        return list(FONTES_POR_ESFERA["federal"])
    if esfera == "estadual":
        return [fonte["coletor"]
                for fonte in status_assembleias(env).values()
                if fonte.get("coletor")]
    if esfera == "municipal":
        fontes = []
        for config in municipios_cadastrados(env):
            coletor = config["camara"].get("coletor")
            if coletor and coletor not in fontes:
                fontes.append(coletor)
        if prefeituras_cadastradas(env):
            fontes.append("observatorio")
        return fontes
    raise ValueError(f"esfera desconhecida: {esfera!r} "
                     f"(use uma de: {', '.join(ESFERAS)})")
