"""Coletores oficiais do robô de dados do Exército do Povo (um módulo por fonte)."""

from .camara import ColetorCamara
from .pncp import ColetorPncp
from .receita import ColetorReceita
from .senado import ColetorSenado
from .transparencia import ColetorTransparencia
from .tse import ColetorTse

# Ordem de execução do comando "tudo".
COLETORES = [
    ColetorCamara(),
    ColetorSenado(),
    ColetorTransparencia(),
    ColetorPncp(),
    ColetorReceita(),
    ColetorTse(),
]

POR_NOME = {coletor.nome: coletor for coletor in COLETORES}
