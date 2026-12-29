"""Coletores oficiais do robô de dados do Exército do Povo (um módulo por fonte).

Três robôs, um por esfera (ver coletores/esferas.py): federal, estadual
e municipal rodam separados (workflow, resumo e importação próprios).
COLETORES continua sendo todos, para rodar tudo localmente sem filtro.
"""

from .alep import ColetorAlep
from .camara import ColetorCamara
from .dinheiro import ColetorDinheiro
from .fichas import ColetorFichas
from .esferas import (ESFERAS, ESFERA_DA_FONTE, FONTES_POR_ESFERA,
                      fontes_da_esfera)
from .maringa import ColetorMaringa
from .observatorio import ColetorObservatorio
from .paicandu import ColetorPaicandu
from .pncp import ColetorPncp
from .receita import ColetorReceita
from .senado import ColetorSenado
from .transparencia import ColetorTransparencia
from .tse import ColetorTse

# Ordem de execução do comando "tudo" (sem filtro de esfera).
COLETORES = [
    ColetorCamara(),
    ColetorSenado(),
    ColetorAlep(),
    ColetorMaringa(),
    ColetorPaicandu(),
    ColetorTransparencia(),
    ColetorDinheiro(),
    ColetorFichas(),
    ColetorPncp(),
    ColetorObservatorio(),
    ColetorReceita(),
    ColetorTse(),
]

POR_NOME = {coletor.nome: coletor for coletor in COLETORES}

# Coletores de cada esfera na configuração padrão (sem olhar cadastros).
POR_ESFERA = {
    esfera: [POR_NOME[nome] for nome in FONTES_POR_ESFERA[esfera]]
    for esfera in ESFERAS
}


def coletores_da_esfera(esfera, env=None):
    """Instâncias que o robô da esfera roda, respeitando os cadastros
    de UF/município (ver esferas.fontes_da_esfera). UF/município
    cadastrado sem fonte não gera coletor — vira status sem_fonte no
    resumo, nunca dado inventado."""
    return [POR_NOME[nome] for nome in fontes_da_esfera(esfera, env)]
