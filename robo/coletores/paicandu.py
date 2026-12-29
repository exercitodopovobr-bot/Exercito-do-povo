"""Câmara Municipal de Paiçandu — esfera pronta, fonte ainda sem dado aberto.

Pesquisa de 28/12/2026: a Câmara de Paiçandu (cmpaicandu.pr.gov.br) tem
portal da transparência via ingadigital, mas nenhuma API nem dado aberto
legislativo (matérias/vereadores em formato coletável) foi localizado.
Sem fonte oficial coletável, este coletor NÃO raspa HTML frágil e NÃO
inventa pauta nem vereador: registra a limitação com evidência
(status "sem_fonte") e a esfera municipal de Paiçandu fica pronta para
receber assim que houver fonte.

O que destrava, qualquer um destes:
- a Câmara publicar um SAPL (Interlegis) ou API de dados abertos —
  aí basta definir a variável de ambiente PAICANDU_SAPL_BASE com o
  endereço base e este coletor passa a coletar no mesmo formato de
  Maringá, sem mudar código;
- ou uma exportação oficial periódica (CSV/JSON) das matérias.
"""

from __future__ import annotations

import os

from .base import Coletor, Contexto, ErroFonte, Resultado
from .maringa import coletar_sapl

SITE_OFICIAL = "https://cmpaicandu.pr.gov.br"

SEM_FONTE = (
    "sem fonte oficial coletável ainda: a Câmara de Paiçandu "
    "(cmpaicandu.pr.gov.br) tem portal da transparência via ingadigital, "
    "mas na pesquisa de 28/12/2026 nenhuma API/dado aberto legislativo "
    "(matérias e vereadores) foi localizado. Nada é raspado de HTML nem "
    "inventado. A esfera está pronta: quando houver SAPL/API oficial, "
    "definir PAICANDU_SAPL_BASE com o endereço e o robô coleta igual a "
    "Maringá. Acompanhar pelo site oficial: " + SITE_OFICIAL
)


class ColetorPaicandu(Coletor):
    nome = "paicandu"
    titulo = "Câmara Municipal de Paiçandu"
    fonte_oficial = f"Site oficial da Câmara de Paiçandu — {SITE_OFICIAL} (sem API/dado aberto legislativo localizado em 28/12/2026)"
    frequencia = "diária (revisar a fonte de tempos em tempos)"

    def coletar(self, ctx: Contexto) -> Resultado:
        base = (ctx.env.get("PAICANDU_SAPL_BASE")
                or os.environ.get("PAICANDU_SAPL_BASE") or "").strip()
        if not base:
            # Limitação registrada, sem rede e sem dado inventado. O
            # status sem_fonte não apaga registro anterior nem conta
            # como falha do robô — é a verdade sobre a fonte hoje.
            return Resultado(status="sem_fonte", mensagem=SEM_FONTE,
                             urls_consultadas=[SITE_OFICIAL])
        resultado = Resultado()
        try:
            return coletar_sapl(ctx, resultado, base, "Paiçandu")
        except ErroFonte as e:
            raise ErroFonte(
                f"PAICANDU_SAPL_BASE está definido ({base}), mas as "
                f"matérias não vieram no formato SAPL esperado: "
                f"{e.mensagem}", e.url or base)
