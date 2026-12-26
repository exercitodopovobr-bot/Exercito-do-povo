#!/usr/bin/env python3
"""Testes offline do robô de dados.

Tudo aqui usa FIXTURES rotuladas (dado inventado só para testar parser e
gravação) — nenhum teste depende de rede e nenhum número daqui é dado real.

Rodar:  python3 -m unittest discover -s testes -v
"""

from __future__ import annotations

import io
import json
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
FIXTURES = Path(__file__).resolve().parent / "fixtures"

from coletores import COLETORES
from coletores.base import (Banco, Coletor, Contexto, ErroFonte, Registro,
                            Resultado, executar_coletor, numero_br)
from coletores.camara import parse_proposicoes, parse_votacoes, parse_votos
from coletores.pncp import parse_licitacoes
from coletores.receita import (achar_demonstrativo_mais_recente,
                               extrair_totais_csv, extrair_totais_por_funcao,
                               ler_xlsx)
from coletores.resumo import gerar_resumo
from coletores.senado import parse_materias
from coletores.transparencia import ColetorTransparencia, parse_emendas
from coletores.tse import parse_consulta_cand_csv


def fixture_json(nome):
    return json.loads((FIXTURES / nome).read_text(encoding="utf-8"))


class TesteParsers(unittest.TestCase):
    def test_camara_proposicoes_e_votacoes(self):
        props = parse_proposicoes(fixture_json("camara_proposicoes.json"), "url-teste")
        self.assertEqual(len(props), 1)
        self.assertEqual(props[0].dados["siglaTipo"], "PL")
        vots = parse_votacoes(fixture_json("camara_votacoes.json"), "url-teste")
        self.assertEqual(vots[0].chave, "999001-1")

    def test_camara_placar_contado_dos_votos_nominais(self):
        votos, placar = parse_votos(fixture_json("camara_votos.json"), "url-teste", "999001-1")
        self.assertEqual(len(votos), 3)
        self.assertEqual(placar, {"Sim": 2, "Não": 1})
        self.assertEqual(votos[0].dados["siglaUf"], "PR")

    def test_senado_materias_aninhado(self):
        materias, cortou = parse_materias(fixture_json("senado_materias.json"), "url-teste")
        self.assertFalse(cortou)
        self.assertEqual(materias[0].dados["codigoMateria"], 888001)
        self.assertIn("fictícia", materias[0].dados["ementa"])

    def test_pncp_licitacoes(self):
        itens = parse_licitacoes(fixture_json("pncp_licitacoes.json"), "url-teste")
        self.assertEqual(itens[0].dados["orgao"], "Órgão Fictício")
        self.assertEqual(itens[0].dados["valorTotalEstimado"], 12345.67)

    def test_transparencia_emendas_e_numero_br(self):
        emendas = parse_emendas(fixture_json("transparencia_emendas.json"), "url-teste")
        self.assertEqual(len(emendas), 2)
        self.assertEqual(numero_br(emendas[0].dados["valorPago"]), 500000.00)
        self.assertIsNone(numero_br("não é número"))
        self.assertIsNone(numero_br(None))

    def test_tse_csv_latin1_sem_selo(self):
        conteudo = (FIXTURES / "tse_consulta_cand_fixture.csv").read_bytes()
        registros, total = parse_consulta_cand_csv(conteudo, "url-teste", 2026)
        self.assertEqual(total, 2)
        self.assertEqual(registros[0].dados["NM_CANDIDATO"], "CANDIDATA FICTÍCIA UM")
        self.assertEqual(registros[0].dados["DS_SITUACAO_CANDIDATURA"], "APTO")
        # Regra: nenhum selo de ficha calculado pelo robô.
        self.assertIn("não consultada", registros[0].dados["ficha"])

    def test_receita_acha_arquivo_mais_recente(self):
        html_fixture = (
            '<a href="/dgt-previsao-ploa-2025-quadros.xlsx/view">2025</a>'
            '<a href="/dgt-previsao-ploa-2026-quadros.xlsx/view">2026</a>'
            '<a href="/outra-coisa.pdf">pdf</a>'
        )
        ano, url = achar_demonstrativo_mais_recente(
            html_fixture, "https://exemplo.invalid/pagina")
        self.assertEqual(ano, 2026)
        self.assertTrue(url.endswith("dgt-previsao-ploa-2026-quadros.xlsx/@@download/file"))

    def test_receita_extrai_totais_csv(self):
        csv_fixture = (
            "QUADRO V\nCONSOLIDAÇÃO POR FUNÇÃO ORÇAMENTÁRIA\n"
            "FUNÇÃO ORÇAMENTÁRIA;VALOR;%\n"
            "Agricultura;111,50;0,1\nSaúde;222,50;0,2\n"
        )
        totais, _ = extrair_totais_csv(csv_fixture)
        self.assertEqual(totais, {"Agricultura": 111.50, "Saúde": 222.50})

    def test_receita_sem_quadro_nao_inventa(self):
        totais, motivo = extrair_totais_csv("a;b\n1;2\n")
        self.assertIsNone(totais)
        self.assertIn("não encontrado", motivo)

    def test_receita_le_xlsx_e_extrai(self):
        xlsx_fixture = _xlsx_fixture()
        abas = ler_xlsx(xlsx_fixture)
        totais, quadro = extrair_totais_por_funcao(abas)
        self.assertEqual(totais, {"Agricultura": 111.5, "Saúde": 222.5})
        self.assertIn("Consolidação", quadro)


def _xlsx_fixture() -> bytes:
    """Monta um .xlsx mínimo de FIXTURE (valores inventados) no formato do DGT."""
    textos = ["QUADRO V", "CONSOLIDAÇÃO POR FUNÇÃO ORÇAMENTÁRIA",
              "FUNÇÃO ORÇAMENTÁRIA", "VALOR", "%", "Agricultura", "Saúde"]
    shared = ('<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/'
              'spreadsheetml/2006/main" count="7" uniqueCount="7">'
              + "".join(f"<si><t>{t}</t></si>" for t in textos) + "</sst>")
    sheet = (
        '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/'
        'spreadsheetml/2006/main"><sheetData>'
        '<row r="1"><c r="A1" t="s"><v>0</v></c></row>'
        '<row r="2"><c r="A2" t="s"><v>1</v></c></row>'
        '<row r="3"><c r="A3" t="s"><v>2</v></c><c r="B3" t="s"><v>3</v></c>'
        '<c r="C3" t="s"><v>4</v></c></row>'
        '<row r="4"><c r="A4" t="s"><v>5</v></c><c r="B4"><v>111.5</v></c></row>'
        '<row r="5"><c r="A5" t="s"><v>6</v></c><c r="B5"><v>222.5</v></c></row>'
        "</sheetData></worksheet>"
    )
    workbook = (
        '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/'
        'spreadsheetml/2006/main"><sheets><sheet name="Q V" sheetId="1"/></sheets></workbook>'
    )
    pacote = io.BytesIO()
    with zipfile.ZipFile(pacote, "w") as z:
        z.writestr("xl/sharedStrings.xml", shared)
        z.writestr("xl/workbook.xml", workbook)
        z.writestr("xl/worksheets/sheet1.xml", sheet)
    return pacote.getvalue()


class ColetorQueFalha(Coletor):
    nome = "falha"
    titulo = "Fonte fictícia que falha"
    fonte_oficial = "fixture"
    frequencia = "-"

    def coletar(self, ctx):
        raise ErroFonte("HTTP 403 Forbidden (fixture de falha)", "https://exemplo.invalid")


class ColetorOk(Coletor):
    nome = "falha"  # mesmo nome: prova que a falha não apaga o que já existia
    titulo = "Fonte fictícia que funciona"
    fonte_oficial = "fixture"
    frequencia = "-"

    def coletar(self, ctx):
        return Resultado(
            registros=[Registro("item", "1", {"valor": "fixture"}, "https://exemplo.invalid")],
            urls_consultadas=["https://exemplo.invalid"],
        )


class TesteBancoEResumo(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.pasta = Path(self.tmp.name)
        self.banco = Banco(self.pasta / "robo.db")
        self.ctx = Contexto(dados_dir=self.pasta, env={})

    def tearDown(self):
        self.banco.fechar()
        self.tmp.cleanup()

    def test_falha_mantem_dado_anterior_e_registra_erro(self):
        ok = executar_coletor(self.banco, ColetorOk(), self.ctx)
        self.assertEqual(ok["status"], "ok")
        self.assertEqual(self.banco.contar("falha"), 1)

        falhou = executar_coletor(self.banco, ColetorQueFalha(), self.ctx)
        self.assertEqual(falhou["status"], "erro")
        self.assertIn("403", falhou["erro"])
        # O dado anterior continua lá, intacto.
        self.assertEqual(self.banco.contar("falha"), 1)
        ultima = self.banco.ultima_coleta("falha")
        self.assertEqual(ultima["status"], "erro")
        self.assertIn("403", ultima["erro"])

    def test_transparencia_sem_chave_nao_coleta(self):
        resultado = executar_coletor(self.banco, ColetorTransparencia(), self.ctx)
        self.assertEqual(resultado["status"], "sem_chave")
        self.assertEqual(self.banco.contar("transparencia"), 0)
        self.assertIn("portaldatransparencia.gov.br/api-de-dados", resultado["mensagem"])

    def test_resumo_com_fonte_data_e_agregacao(self):
        emendas = parse_emendas(fixture_json("transparencia_emendas.json"), "url-fixture")
        self.banco.gravar_registros("transparencia", emendas, "2026-12-24T09:00:00-03:00")
        resumo = gerar_resumo(self.banco, COLETORES)
        agregado = resumo["emendasAgregadas"]["porAutor"][0]
        self.assertEqual(agregado["autor"], "Parlamentar Fictício")
        self.assertEqual(agregado["valorPago"], 550000.00)
        # Seção sem coleta vem vazia com aviso, nunca com exemplo disfarçado.
        self.assertEqual(resumo["pautas"]["proposicoesCamara"]["itens"], [])
        self.assertIn("aviso", resumo["pautas"]["proposicoesCamara"])
        self.assertIn("nunca", resumo["regra"])


if __name__ == "__main__":
    unittest.main()
