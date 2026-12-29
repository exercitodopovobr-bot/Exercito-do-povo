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

from coletores import COLETORES, POR_ESFERA, coletores_da_esfera
from coletores.base import (Banco, Coletor, Contexto, ErroFonte, Registro,
                            Resultado, executar_coletor, numero_br)
from coletores.alep import (ColetorAlep, parse_parlamentares_alep,
                            parse_proposicoes_alep)
from coletores.camara import (ColetorCamara, parse_eventos,
                              parse_pauta_evento, parse_proposicoes,
                              parse_votacoes, parse_votos)
from coletores.maringa import (ColetorMaringa, parse_materias_sapl,
                               parse_ordem_dia_sapl, parse_parlamentares_sapl,
                               parse_sessoes_sapl)
from coletores.observatorio import (PREFEITURAS, ColetorObservatorio,
                                    agregar_observatorio,
                                    parse_contratos_prefeitura,
                                    parse_licitacoes_prefeitura)
from coletores.esferas import (fontes_da_esfera, status_assembleias,
                               status_municipios)
from coletores.dinheiro import (parse_emendas_favorecido,
                                parse_renuncias_download)
from coletores.fichas import agregar_fichas, parse_despesas
from coletores.importacao import (importar_esfera, payload_dinheiro,
                                  payload_observatorio, payload_pautas)
from coletores.paicandu import ColetorPaicandu
from coletores.pautas import escrever_pautas, gerar_pautas
from coletores.pncp import parse_licitacoes
from coletores.receita import (achar_demonstrativo_mais_recente,
                               extrair_totais_csv, extrair_totais_por_funcao,
                               ler_xlsx)
from coletores.resumo import escrever_resumo, gerar_resumo
from coletores.senado import ColetorSenado, parse_agenda, parse_materias
from coletores.transparencia import (ColetorTransparencia, limpar_chave,
                                     parse_emendas, parse_emendas_download)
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

    def test_transparencia_sem_chave_e_download_falhando_nao_coleta(self):
        # Plano B (28/12/2026): sem chave, o robô tenta o download
        # oficial; se ele também falhar, registra os dois erros e não
        # inventa emenda nenhuma.
        def baixar_que_falha(url, headers=None, timeout=None, max_bytes=None):
            raise ErroFonte("HTTP 503 fixture", url)
        ctx = Contexto(dados_dir=self.pasta, env={}, baixar=baixar_que_falha)
        resultado = executar_coletor(self.banco, ColetorTransparencia(), ctx)
        self.assertEqual(resultado["status"], "erro")
        self.assertEqual(self.banco.contar("transparencia"), 0)
        self.assertIn("sem chave", resultado["erro"])
        self.assertIn("download oficial", resultado["erro"])

    def test_transparencia_modo_api_sem_chave_explica(self):
        ctx = Contexto(dados_dir=self.pasta,
                       env={"TRANSPARENCIA_MODO": "api"})
        resultado = executar_coletor(self.banco, ColetorTransparencia(), ctx)
        self.assertEqual(resultado["status"], "sem_chave")
        self.assertEqual(self.banco.contar("transparencia"), 0)
        self.assertIn("portaldatransparencia.gov.br/api-de-dados",
                      resultado["mensagem"])

    def test_transparencia_limpar_chave_colada(self):
        # Sujeira de colagem no segredo não pode virar "chave inválida".
        self.assertEqual(limpar_chave('  "abc123"  '), "abc123")
        self.assertEqual(limpar_chave("abc\n123"), "abc123")
        self.assertEqual(limpar_chave(""), "")
        self.assertEqual(limpar_chave(None), "")

    def _zip_amostra_download(self):
        """Zip com amostra REAL do arquivo oficial (linhas extraídas sem
        alteração de EmendasParlamentares.zip baixado em 28/12/2026,
        arquivo gerado pelo Portal em 17/12/2026)."""
        csv_bytes = (FIXTURES / "transparencia_emendas_download_amostra.csv"
                     ).read_bytes()
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as pacote:
            pacote.writestr("EmendasParlamentares.csv", csv_bytes)
        return buffer.getvalue()

    def test_plano_b_parse_amostra_real(self):
        registros, stats = parse_emendas_download(
            self._zip_amostra_download(), "url-download-fixture",
            anos={2025, 2026})
        # 12 linhas na amostra: 1 de 2024 e 2 de 2020 ficam fora.
        self.assertEqual(stats["linhasLidas"], 12)
        self.assertEqual(stats["linhasForaDosAnos"], 3)
        self.assertEqual(len(registros), 9)
        por_codigo = {r.chave: r for r in registros}
        maringa = por_codigo["202640660013"]
        self.assertEqual(maringa.dados["nomeAutor"], "SARGENTO FAHUR")
        self.assertEqual(maringa.dados["municipio"], "MARINGÁ")
        self.assertEqual(maringa.dados["uf"], "PARANÁ")
        self.assertEqual(maringa.dados["valorEmpenhado"], 354492.00)
        self.assertEqual(maringa.dados["origemColeta"], "download_oficial")
        # "Múltiplo"/"Sem informação" nunca viram cidade.
        self.assertIsNone(por_codigo["202630410001"].dados["municipio"])
        self.assertIsNone(por_codigo["202542920009"].dados["uf"])
        # Código repetido no arquivo (anos antigos) soma as linhas.
        antigos, _ = parse_emendas_download(
            self._zip_amostra_download(), "url-download-fixture",
            anos={2020})
        self.assertEqual(len(antigos), 1)
        self.assertEqual(antigos[0].dados["linhasNoArquivo"], 2)
        self.assertEqual(antigos[0].dados["valorPago"], 3690000.00)

    def test_plano_b_api_401_cai_para_download(self):
        def baixar_json_401(url, headers=None, timeout=None):
            raise ErroFonte('HTTP 401 — {"Erro na API":"Chave de API inválida!"}',
                            url)
        zip_bytes = self._zip_amostra_download()
        ctx = Contexto(
            dados_dir=self.pasta,
            env={"TRANSPARENCIA_API_KEY": "chave-fixture-recusada",
                 "TRANSPARENCIA_ANOS": "2025,2026"},
            baixar_json=baixar_json_401,
            baixar=lambda url, headers=None, timeout=None, max_bytes=None:
                (zip_bytes, url, "application/zip"))
        resultado = executar_coletor(self.banco, ColetorTransparencia(), ctx)
        self.assertEqual(resultado["status"], "ok")
        self.assertEqual(resultado["qtd"], 9)
        self.assertTrue(any("plano B" in a and "401" in a
                            for a in resultado["avisos"]))
        resumo = gerar_resumo(self.banco, COLETORES, esfera="federal")
        secao = resumo["emendasAgregadas"]
        self.assertIn("download oficial, coletado em", secao["fonte"])
        self.assertEqual(secao["origensColeta"], {"download_oficial": 9})
        self.assertEqual(secao["anosNaBase"], {"2025": 1, "2026": 8})
        autores = {a["autor"]: a for a in secao["porAutor"]}
        self.assertEqual(autores["ALIEL MACHADO"]["emendas"], 6)
        municipios = {m["municipio"]: m for m in secao["porMunicipio"]}
        self.assertEqual(municipios["MARINGÁ (PARANÁ)"]["emendas"], 1)
        ufs = {u["uf"]: u for u in secao["porUf"]}
        self.assertEqual(ufs["PARANÁ"]["emendas"], 7)

    def test_plano_b_api_ok_nao_usa_download(self):
        def baixar_json_ok(url, headers=None, timeout=None):
            if "/emendas" in url and "pagina=1" in url:
                return fixture_json("transparencia_emendas.json"), url
            return [], url
        def baixar_proibido(url, headers=None, timeout=None, max_bytes=None):
            raise AssertionError("download não deveria ser chamado")
        ctx = Contexto(
            dados_dir=self.pasta,
            env={"TRANSPARENCIA_API_KEY": "chave-fixture",
                 "TRANSPARENCIA_CONTRATOS": "0"},
            baixar_json=baixar_json_ok, baixar=baixar_proibido)
        resultado = executar_coletor(self.banco, ColetorTransparencia(), ctx)
        self.assertEqual(resultado["status"], "ok")
        self.assertEqual(resultado["qtd"], 2)
        self.assertTrue(any("API do Portal" in a
                            for a in resultado["avisos"]))
        resumo = gerar_resumo(self.banco, COLETORES, esfera="federal")
        self.assertIn("API oficial, coletado em",
                      resumo["emendasAgregadas"]["fonte"])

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



class TesteEsferasEstadualMunicipal(unittest.TestCase):
    """ALEP (Paraná), Maringá (SAPL) e Paiçandu (sem fonte) — offline."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.pasta = Path(self.tmp.name)
        self.banco = Banco(self.pasta / "robo.db")

    def tearDown(self):
        self.banco.fechar()
        self.tmp.cleanup()

    def _ctx(self, baixar_json, env=None):
        return Contexto(dados_dir=self.pasta, env=env or {},
                        baixar_json=baixar_json)

    def test_alep_parse_envelope_sucesso_valor(self):
        props = parse_proposicoes_alep(fixture_json("alep_proposicoes.json"), "url-teste")
        self.assertEqual(len(props), 1)
        self.assertEqual(props[0].tipo, "proposicao_estadual")
        self.assertEqual(props[0].dados["nivel"], "estadual")
        self.assertEqual(props[0].dados["local"], "Paraná")
        self.assertEqual(props[0].dados["qtdTramites"], 2)
        parl = parse_parlamentares_alep(fixture_json("alep_parlamentares.json"), "url-teste")
        self.assertEqual(parl[0].tipo, "deputado_estadual")
        self.assertIn("Fictícia", parl[0].dados["nome"])

    def test_alep_envelope_invalido_e_erro_honesto(self):
        with self.assertRaises(ErroFonte):
            parse_proposicoes_alep({"dados": []}, "url-teste")
        with self.assertRaises(ErroFonte):
            parse_proposicoes_alep({"sucesso": False, "valor": "erro fixture"}, "url-teste")

    def test_alep_tenta_candidatos_ate_achar_e_registra(self):
        def baixar_json(url, headers=None, timeout=None):
            if url.endswith("/api/proposicoes"):
                raise ErroFonte("HTTP 404 Not Found (fixture)", url)
            if "proposicoes" in url:
                return fixture_json("alep_proposicoes.json"), url
            return fixture_json("alep_parlamentares.json"), url
        resultado = executar_coletor(self.banco, ColetorAlep(), self._ctx(baixar_json))
        self.assertEqual(resultado["status"], "ok")
        self.assertEqual(self.banco.contar("alep", "proposicao_estadual"), 1)
        self.assertEqual(self.banco.contar("alep", "deputado_estadual"), 1)
        self.assertTrue(any("404" in a for a in resultado["avisos"]))

    def test_alep_nenhum_endpoint_responde_erro_com_evidencia(self):
        def baixar_json(url, headers=None, timeout=None):
            raise ErroFonte("HTTP 404 Not Found (fixture)", url)
        resultado = executar_coletor(self.banco, ColetorAlep(), self._ctx(baixar_json))
        self.assertEqual(resultado["status"], "erro")
        self.assertIn("dados-abertos", resultado["erro"])
        self.assertEqual(self.banco.contar("alep"), 0)

    def test_maringa_parse_sapl_drf(self):
        materias, proxima = parse_materias_sapl(
            fixture_json("maringa_materias.json"), "url-teste")
        self.assertIsNone(proxima)
        self.assertEqual(materias[0].tipo, "materia_municipal")
        self.assertEqual(materias[0].dados["nivel"], "municipal")
        self.assertEqual(materias[0].dados["local"], "Maringá")
        vereadores, _ = parse_parlamentares_sapl(
            fixture_json("maringa_parlamentares.json"), "url-teste")
        self.assertEqual(vereadores[0].tipo, "vereador")
        with self.assertRaises(ErroFonte):
            parse_materias_sapl({"dados": []}, "url-teste")

    def test_maringa_coleta_materias_e_vereadores(self):
        def baixar_json(url, headers=None, timeout=None):
            if "materialegislativa" in url:
                return fixture_json("maringa_materias.json"), url
            return fixture_json("maringa_parlamentares.json"), url
        resultado = executar_coletor(self.banco, ColetorMaringa(), self._ctx(baixar_json))
        self.assertEqual(resultado["status"], "ok")
        self.assertEqual(self.banco.contar("maringa", "materia_municipal"), 1)
        self.assertEqual(self.banco.contar("maringa", "vereador"), 1)

    def test_maringa_api_fora_do_formato_erro_sem_inventar(self):
        def baixar_json(url, headers=None, timeout=None):
            return {"html": "página fixture, não é API"}, url
        resultado = executar_coletor(self.banco, ColetorMaringa(), self._ctx(baixar_json))
        self.assertEqual(resultado["status"], "erro")
        self.assertIn("results", resultado["erro"])
        self.assertEqual(self.banco.contar("maringa"), 0)

    def test_paicandu_sem_fonte_nao_coleta_nem_inventa(self):
        def baixar_json(url, headers=None, timeout=None):
            raise AssertionError("Paiçandu sem fonte não pode ir à rede")
        resultado = executar_coletor(
            self.banco, ColetorPaicandu(), self._ctx(baixar_json))
        self.assertEqual(resultado["status"], "sem_fonte")
        self.assertIn("cmpaicandu.pr.gov.br", resultado["mensagem"])
        self.assertIn("PAICANDU_SAPL_BASE", resultado["mensagem"])
        self.assertEqual(self.banco.contar("paicandu"), 0)
        ultima = self.banco.ultima_coleta("paicandu")
        self.assertEqual(ultima["status"], "sem_fonte")

    def test_paicandu_com_sapl_definido_coleta_igual_maringa(self):
        def baixar_json(url, headers=None, timeout=None):
            if "materialegislativa" in url:
                return fixture_json("maringa_materias.json"), url
            return fixture_json("maringa_parlamentares.json"), url
        ctx = self._ctx(baixar_json,
                        env={"PAICANDU_SAPL_BASE": "https://exemplo.invalid"})
        resultado = executar_coletor(self.banco, ColetorPaicandu(), ctx)
        self.assertEqual(resultado["status"], "ok")
        materias = self.banco.buscar("paicandu", "materia_municipal")
        self.assertEqual(materias[0]["dados"]["local"], "Paiçandu")

    def test_resumo_tem_secoes_estadual_e_municipal(self):
        resumo = gerar_resumo(self.banco, COLETORES)
        self.assertIn("proposicoesEstaduaisParana", resumo["pautas"])
        self.assertIn("materiasMunicipaisMaringa", resumo["pautas"])
        self.assertIn("materiasMunicipaisPaicandu", resumo["pautas"])
        # Vazio vem com aviso honesto e fonte, nunca com exemplo disfarçado.
        self.assertEqual(resumo["pautas"]["proposicoesEstaduaisParana"]["itens"], [])
        self.assertIn("ALEP", resumo["pautas"]["proposicoesEstaduaisParana"]["aviso"])
        self.assertIn("28/12/2026",
                      resumo["pautas"]["materiasMunicipaisPaicandu"]["aviso"])
        self.assertTrue(resumo["esferas"]["estadual"]["ativa"])
        self.assertTrue(resumo["esferas"]["municipal"]["ativa"])
        self.assertEqual(resumo["parlamentares"]["deputadosEstaduaisParana"], 0)
        self.assertEqual(resumo["parlamentares"]["vereadoresMaringa"], 0)
        self.assertEqual(resumo["parlamentares"]["vereadoresPaicandu"], 0)
        nomes = {c.nome for c in COLETORES}
        self.assertTrue({"alep", "maringa", "paicandu"} <= nomes)


class TesteObservatorio(unittest.TestCase):
    """Observatório Maringá/Paiçandu via PNCP — offline, fixtures."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.pasta = Path(self.tmp.name)
        self.banco = Banco(self.pasta / "robo.db")
        self.maringa, self.paicandu = PREFEITURAS

    def tearDown(self):
        self.banco.fechar()
        self.tmp.cleanup()

    def test_filtro_por_prefeitura_cnpj_e_criterio_fraco_rotulado(self):
        resposta = fixture_json("observatorio_contratos.json")
        maringa = parse_contratos_prefeitura(resposta, "url-teste", self.maringa)
        # 2 com CNPJ de Maringá + 1 sem CNPJ (nome+município+UF); o de
        # outro órgão e o de Paiçandu ficam fora.
        self.assertEqual(len(maringa), 3)
        self.assertEqual([r.dados["filtro"] for r in maringa],
                         ["cnpj", "cnpj", "nome_municipio_uf"])
        self.assertEqual(maringa[0].dados["valor"], 120000.0)  # valorGlobal
        self.assertEqual(maringa[0].dados["valorCampo"], "valorGlobal")
        self.assertEqual(maringa[1].dados["valor"], 50000.0)   # cai p/ inicial
        self.assertEqual(maringa[1].dados["valorCampo"], "valorInicial")
        self.assertEqual(maringa[0].dados["prefeitura"],
                         "Prefeitura Municipal de Maringá")
        self.assertTrue(maringa[0].dados["dataColeta"])
        paicandu = parse_contratos_prefeitura(resposta, "url-teste", self.paicandu)
        self.assertEqual(len(paicandu), 1)
        self.assertEqual(paicandu[0].dados["fornecedor"],
                         "Fornecedor Fictício Beta")

    def test_agregados_so_dos_coletados_sem_somar_licitacao(self):
        resposta = fixture_json("observatorio_contratos.json")
        registros = (parse_contratos_prefeitura(resposta, "url", self.maringa)
                     + parse_contratos_prefeitura(resposta, "url", self.paicandu)
                     + parse_licitacoes_prefeitura(
                         fixture_json("observatorio_licitacoes.json"),
                         "url", self.maringa))
        agregado = agregar_observatorio([r.dados for r in registros])
        self.assertEqual(agregado["qtdContratos"], 4)
        self.assertEqual(agregado["qtdLicitacoes"], 1)
        # 120k + 50k + 10k + 30k; estimado da licitação (80k) fora.
        self.assertEqual(agregado["totalContratado"], 210000.0)
        self.assertEqual(agregado["valorEstimadoLicitacoes"], 80000.0)
        self.assertEqual(agregado["maioresContratos"][0]["valor"], 120000.0)
        self.assertEqual(agregado["maioresFornecedores"][0]["fornecedor"],
                         "Fornecedor Fictício Alfa")
        self.assertEqual(agregado["maioresFornecedores"][0]["totalContratado"],
                         170000.0)
        self.assertEqual(
            [(e["mes"], e["totalContratado"]) for e in agregado["evolucaoMensal"]],
            [("2026-11", 120000.0), ("2026-12", 90000.0)])
        self.assertEqual(agregado["periodo"],
                         {"inicio": "2026-11-10", "fim": "2026-12-20"})

    def test_coleta_completa_e_resumo_com_status(self):
        def baixar_json(url, headers=None, timeout=None):
            if "/contratos?" in url:
                return fixture_json("observatorio_contratos.json"), url
            return fixture_json("observatorio_licitacoes.json"), url
        ctx = Contexto(dados_dir=self.pasta, env={}, baixar_json=baixar_json)
        resultado = executar_coletor(self.banco, ColetorObservatorio(), ctx)
        self.assertEqual(resultado["status"], "ok")
        # Contratos: 3 Maringá + 1 Paiçandu. Licitações: a fixture é de
        # Maringá e roda nas 3 modalidades p/ as 2 prefeituras, mas a
        # chave é a mesma e o filtro barra Paiçandu -> 1 registro.
        self.assertEqual(self.banco.contar("observatorio", "contrato_prefeitura"), 4)
        self.assertEqual(self.banco.contar("observatorio", "licitacao_prefeitura"), 1)
        self.assertTrue(any("TCE-PR" in a for a in resultado["avisos"]))
        resumo = gerar_resumo(self.banco, COLETORES)
        secao = resumo["observatorio"]
        self.assertEqual(secao["status"], "ok")
        self.assertEqual(secao["porPrefeitura"]["Maringá"]["totalContratado"],
                         180000.0)
        self.assertEqual(secao["porPrefeitura"]["Paiçandu"]["totalContratado"],
                         30000.0)
        self.assertIn("observatorio", {c.nome for c in COLETORES})

    def test_pncp_lento_timeout_proprio_e_retry(self):
        # 28/12/2026: PNCP levou ~20-30 s por página e o timeout geral
        # de 20 s esvaziava a coleta municipal (sem_itens) mesmo com
        # contratos publicados. O coletor pede 60 s e tenta 2x.
        from coletores.base import ErroFonte
        chamadas = []
        def baixar_json(url, headers=None, timeout=None):
            chamadas.append(timeout)
            if len(chamadas) == 1:
                raise ErroFonte("tempo esgotado (20s) esperando a fonte", url)
            if "/contratos?" in url:
                return fixture_json("observatorio_contratos.json"), url
            return fixture_json("observatorio_licitacoes.json"), url
        ctx = Contexto(dados_dir=self.pasta, env={}, baixar_json=baixar_json)
        resultado = executar_coletor(self.banco, ColetorObservatorio(), ctx)
        self.assertEqual(resultado["status"], "ok")
        self.assertTrue(chamadas and all(t == 60 for t in chamadas))
        self.assertEqual(
            self.banco.contar("observatorio", "contrato_prefeitura"), 4)

    def test_vazio_honesto_e_falha_mantem_anterior(self):
        # Nunca coletou: sem_fonte com aviso, agregados zerados rotulados.
        secao = gerar_resumo(self.banco, COLETORES)["observatorio"]
        self.assertEqual(secao["status"], "sem_fonte")
        self.assertIn("observatorio", secao["aviso"])
        self.assertEqual(secao["totalNaBase"], 0)

        # Coleta ok, depois fonte cai: erro registrado, dado anterior fica.
        def ok(url, headers=None, timeout=None):
            if "/contratos?" in url:
                return fixture_json("observatorio_contratos.json"), url
            return {"data": []}, url
        executar_coletor(self.banco, ColetorObservatorio(),
                         Contexto(dados_dir=self.pasta, env={}, baixar_json=ok))
        self.assertEqual(self.banco.contar("observatorio"), 4)

        def falha(url, headers=None, timeout=None):
            raise ErroFonte("HTTP 500 (fixture)", url)
        resultado = executar_coletor(
            self.banco, ColetorObservatorio(),
            Contexto(dados_dir=self.pasta, env={}, baixar_json=falha))
        self.assertEqual(resultado["status"], "erro")
        self.assertEqual(self.banco.contar("observatorio"), 4)
        secao = gerar_resumo(self.banco, COLETORES)["observatorio"]
        self.assertEqual(secao["status"], "erro")
        self.assertIn("dado anterior", secao["aviso"])
        self.assertEqual(secao["agregados"]["totalContratado"], 210000.0)

    def test_zero_no_periodo_nao_e_erro_nem_gasto_zero(self):
        def vazio(url, headers=None, timeout=None):
            return None, url  # corpo vazio/204 do PNCP
        resultado = executar_coletor(
            self.banco, ColetorObservatorio(),
            Contexto(dados_dir=self.pasta, env={}, baixar_json=vazio))
        self.assertEqual(resultado["status"], "ok")
        self.assertEqual(resultado["qtd"], 0)
        self.assertTrue(any("não significa gasto zero" in a
                            for a in resultado["avisos"]))


class TestePautasTresEsferas(unittest.TestCase):
    """Pautas automáticas por esfera, agenda oficial e Paiçandu vazio."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.pasta = Path(self.tmp.name)
        self.banco = Banco(self.pasta / "robo.db")

    def tearDown(self):
        self.banco.fechar()
        self.tmp.cleanup()

    def _gravar(self, fonte, registros):
        self.banco.gravar_registros(fonte, registros, "2026-12-28T09:00:00-03:00")

    def _popular_todas_esferas(self):
        self._gravar("camara", parse_proposicoes(
            fixture_json("camara_proposicoes.json"), "url-camara"))
        eventos = parse_eventos(fixture_json("camara_eventos.json"), "url-eventos")
        self._gravar("camara", eventos)
        self._gravar("camara", parse_pauta_evento(
            fixture_json("camara_pauta_evento.json"), "url-pauta",
            eventos[0].dados))
        materias, _ = parse_materias(fixture_json("senado_materias.json"), "url-senado")
        self._gravar("senado", materias)
        self._gravar("senado", parse_agenda(
            fixture_json("senado_agenda.json"), "url-agenda-senado"))
        self._gravar("alep", parse_proposicoes_alep(
            fixture_json("alep_proposicoes.json"), "url-alep"))
        materias_mga, _ = parse_materias_sapl(
            fixture_json("maringa_materias.json"), "url-maringa")
        self._gravar("maringa", materias_mga)
        sessoes, _ = parse_sessoes_sapl(
            fixture_json("maringa_sessoes.json"), "url-sessoes")
        self._gravar("maringa", sessoes)
        ordem, _ = parse_ordem_dia_sapl(
            fixture_json("maringa_ordem_dia.json"), "url-ordem-dia")
        self._gravar("maringa", ordem)

    def test_pauta_por_esfera_com_agenda_e_priorizacao(self):
        self._popular_todas_esferas()
        pautas = gerar_pautas(self.banco)
        self.assertEqual(pautas["total"], 4)  # Câmara, Senado, ALEP, Maringá
        por_id = {p["id"]: p for p in pautas["itens"]}
        camara = por_id["camara:999001"]
        self.assertEqual(camara["esfera"], "federal")
        self.assertEqual(camara["titulo"], "PL 1/2026")
        self.assertEqual(camara["dataVotacaoPrevista"], "2027-02-03T14:00")
        self.assertEqual(camara["origem"], "agenda_oficial")
        self.assertEqual(camara["linkOficial"],
                         "https://exemplo.invalid/proposicoes/999001")
        senado = por_id["senado:888001"]
        self.assertEqual(senado["dataVotacaoPrevista"], "2027-02-04T14:00")
        alep = por_id["alep:777001"]
        self.assertEqual(alep["esfera"], "estadual")
        self.assertIsNone(alep["dataVotacaoPrevista"])  # fonte não deu
        maringa = por_id["maringa:555001"]
        self.assertEqual(maringa["esfera"], "municipal")
        self.assertEqual(maringa["dataVotacaoPrevista"], "2027-02-02")
        # Priorização: data prevista mais próxima primeiro, sem data por último.
        self.assertEqual([p["id"] for p in pautas["itens"]],
                         ["maringa:555001", "camara:999001",
                          "senado:888001", "alep:777001"])
        self.assertEqual(pautas["paginacao"]["tamanhoPagina"], 50)
        self.assertEqual(pautas["porEsfera"]["federal"]["total"], 2)
        self.assertEqual(
            pautas["porEsfera"]["federal"]["comDataVotacaoPrevista"], 2)

    def test_paicandu_vazio_honesto_com_link(self):
        self._popular_todas_esferas()
        pautas = gerar_pautas(self.banco)
        bloco = pautas["porEsfera"]["municipalPaicandu"]
        self.assertEqual(bloco["total"], 0)
        self.assertIn("cmpaicandu.pr.gov.br", bloco["aviso"])
        self.assertIn("PAICANDU_SAPL_BASE", bloco["limitacao"])
        self.assertFalse(any(p["local"] == "Paiçandu" for p in pautas["itens"]))

    def test_resumo_e_pautas_json_escritos(self):
        self._popular_todas_esferas()
        destino = escrever_resumo(self.banco, COLETORES, self.pasta)
        resumo = json.loads(destino.read_text(encoding="utf-8"))
        self.assertEqual(resumo["pautasVotacao"]["total"], 4)
        self.assertEqual(len(resumo["pautasVotacao"]["primeiraPagina"]), 4)
        pautas = json.loads((self.pasta / "pautas.json").read_text(encoding="utf-8"))
        self.assertEqual(pautas["total"], 4)
        self.assertIn("nunca pauta inventada", pautas["regra"])

    def test_coletores_agenda_camara_e_senado(self):
        def baixar_camara(url, headers=None, timeout=None):
            if "/eventos/" in url and url.endswith("/pauta"):
                return fixture_json("camara_pauta_evento.json"), url
            if "/eventos" in url:
                return fixture_json("camara_eventos.json"), url
            if "/proposicoes" in url:
                return fixture_json("camara_proposicoes.json"), url
            if "/votacoes" in url:
                return fixture_json("camara_votacoes.json"), url
            return {"dados": [], "links": []}, url
        ctx = Contexto(dados_dir=self.pasta, env={}, baixar_json=baixar_camara)
        resultado = executar_coletor(self.banco, ColetorCamara(), ctx)
        self.assertEqual(resultado["status"], "ok")
        self.assertEqual(self.banco.contar("camara", "evento_camara"), 2)
        # Só o evento deliberativo tem pauta buscada.
        self.assertEqual(self.banco.contar("camara", "pauta_evento_camara"), 1)

        def baixar_senado(url, headers=None, timeout=None):
            if "agenda" in url:
                return fixture_json("senado_agenda.json"), url
            if "tramitando" in url:
                return fixture_json("senado_materias.json"), url
            if "votacao" in url:
                return {"Votacoes": {"Votacao": []}}, url
            return {"ListaParlamentarEmExercicio": {"Parlamentares": {"Parlamentar": []}}}, url
        ctx = Contexto(dados_dir=self.pasta, env={}, baixar_json=baixar_senado)
        resultado = executar_coletor(self.banco, ColetorSenado(), ctx)
        self.assertEqual(resultado["status"], "ok")
        self.assertEqual(self.banco.contar("senado", "pauta_agenda_senado"), 1)

class TesteTresRobosPorEsfera(unittest.TestCase):
    """Separação em três robôs (28/12/2026): seleção por esfera, resumo
    próprio, UF/município sem fonte honesto e importação por esfera."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.pasta = Path(self.tmp.name)
        self.banco = Banco(self.pasta / "robo.db")

    def tearDown(self):
        self.banco.fechar()
        self.tmp.cleanup()

    def _gravar(self, fonte, registros):
        self.banco.gravar_registros(fonte, registros, "2026-12-28T09:00:00-03:00")

    def _popular(self):
        self._gravar("camara", parse_proposicoes(
            fixture_json("camara_proposicoes.json"), "url-camara"))
        self._gravar("alep", parse_proposicoes_alep(
            fixture_json("alep_proposicoes.json"), "url-alep"))
        materias, _ = parse_materias_sapl(
            fixture_json("maringa_materias.json"), "url-maringa")
        self._gravar("maringa", materias)
        contratos = parse_contratos_prefeitura(
            fixture_json("observatorio_contratos.json"), "url-obs",
            PREFEITURAS[0], "2026-12-28T09:00:00-03:00")
        self._gravar("observatorio", contratos)

    def test_fontes_de_cada_esfera_sem_misturar(self):
        self.assertEqual(
            fontes_da_esfera("federal", {}),
            ["camara", "senado", "transparencia", "dinheiro", "fichas",
             "pncp", "receita", "tse"])
        self.assertEqual(fontes_da_esfera("estadual", {}), ["alep"])
        self.assertEqual(fontes_da_esfera("municipal", {}),
                         ["maringa", "paicandu", "observatorio"])
        # Nenhuma fonte em duas esferas; juntas, são todos os coletores.
        todas = (fontes_da_esfera("federal", {})
                 + fontes_da_esfera("estadual", {})
                 + fontes_da_esfera("municipal", {}))
        self.assertEqual(sorted(todas),
                         sorted(c.nome for c in COLETORES))
        self.assertEqual([c.nome for c in POR_ESFERA["federal"]],
                         fontes_da_esfera("federal", {}))
        with self.assertRaises(ValueError):
            fontes_da_esfera("distrital", {})

    def test_uf_e_municipio_cadastrados_sem_fonte_honesto(self):
        env = {"ROBO_UFS_CADASTRADAS": "PR,SP"}
        status = status_assembleias(env)
        self.assertEqual(status["PR"]["status"], "com_fonte")
        self.assertEqual(status["PR"]["coletor"], "alep")
        self.assertEqual(status["SP"]["status"], "sem_fonte")
        self.assertIsNone(status["SP"]["coletor"])
        self.assertIn("nada é inventado", status["SP"]["aviso"])
        # SP cadastrada sem fonte não gera coletor; PR fora do cadastro,
        # o robô estadual não roda coletor nenhum (só o status honesto).
        self.assertEqual(fontes_da_esfera("estadual", env), ["alep"])
        self.assertEqual(
            fontes_da_esfera("estadual", {"ROBO_UFS_CADASTRADAS": "SP"}), [])

        env_mun = {"ROBO_MUNICIPIOS_CADASTRADOS":
                   "Maringá/PR;Paiçandu/PR;Cidade Nova/PR"}
        status_mun = status_municipios(env_mun)
        self.assertEqual(
            status_mun["Maringá/PR"]["camara"]["status"], "com_fonte")
        self.assertEqual(
            status_mun["Paiçandu/PR"]["camara"]["status"], "sem_fonte")
        self.assertEqual(
            status_mun["Paiçandu/PR"]["observatorio"]["status"], "com_fonte")
        self.assertEqual(
            status_mun["Cidade Nova/PR"]["camara"]["status"], "sem_fonte")
        self.assertEqual(
            status_mun["Cidade Nova/PR"]["observatorio"]["status"],
            "sem_fonte")
        # Cidade sem fonte não entra nos coletores municipais.
        self.assertEqual(fontes_da_esfera("municipal", env_mun),
                         ["maringa", "paicandu", "observatorio"])
        self.assertEqual(
            fontes_da_esfera(
                "municipal",
                {"ROBO_MUNICIPIOS_CADASTRADOS": "Cidade Nova/PR"}), [])

    def test_resumo_e_pautas_proprios_por_esfera(self):
        self._popular()
        federal = gerar_resumo(
            self.banco, coletores_da_esfera("federal", {}), "federal", {})
        self.assertEqual(federal["esfera"], "federal")
        self.assertEqual(sorted(federal["fontes"]),
                         sorted(fontes_da_esfera("federal", {})))
        self.assertIn("emendasAgregadas", federal)
        self.assertNotIn("observatorio", federal)
        self.assertEqual(list(federal["pautasVotacao"]["porEsfera"]),
                         ["federal"])
        self.assertEqual(federal["pautasVotacao"]["total"], 1)
        self.assertEqual(federal["pautasVotacao"]["arquivoCompleto"],
                         "dados/pautas-federal.json")

        estadual = gerar_resumo(
            self.banco, coletores_da_esfera("estadual", {}), "estadual",
            {"ROBO_UFS_CADASTRADAS": "PR,SP"})
        self.assertEqual(list(estadual["fontes"]), ["alep"])
        self.assertNotIn("emendasAgregadas", estadual)
        self.assertNotIn("observatorio", estadual)
        self.assertEqual(
            estadual["esferas"]["estadual"]["statusPorUf"]["SP"]["status"],
            "sem_fonte")
        self.assertEqual(estadual["pautasVotacao"]["total"], 1)

        municipal = gerar_resumo(
            self.banco, coletores_da_esfera("municipal", {}), "municipal", {})
        self.assertIn("observatorio", municipal)
        self.assertNotIn("emendasAgregadas", municipal)
        self.assertEqual(
            sorted(municipal["pautasVotacao"]["porEsfera"]),
            ["municipalMaringa", "municipalPaicandu"])
        self.assertEqual(
            municipal["esferas"]["municipal"]["statusPorMunicipio"]
            ["Paiçandu/PR"]["camara"]["status"], "sem_fonte")

        # Arquivos próprios escritos; o completo continua existindo sem filtro.
        destino = escrever_resumo(
            self.banco, coletores_da_esfera("municipal", {}), self.pasta,
            "municipal", {})
        self.assertEqual(destino.name, "resumo-municipal.json")
        self.assertTrue((self.pasta / "pautas-municipal.json").exists())
        pautas_mun = json.loads(
            (self.pasta / "pautas-municipal.json").read_text(encoding="utf-8"))
        self.assertEqual(pautas_mun["esfera"], "municipal")
        self.assertTrue(all(p["esfera"] == "municipal"
                            for p in pautas_mun["itens"]))
        completo = escrever_resumo(self.banco, COLETORES, self.pasta)
        self.assertEqual(completo.name, "resumo.json")
        self.assertEqual(
            json.loads(completo.read_text(encoding="utf-8"))["esfera"],
            "todas")
        destino_pautas = escrever_pautas(self.banco, self.pasta, "estadual")
        self.assertEqual(destino_pautas.name, "pautas-estadual.json")

    def test_pautas_filtradas_por_esfera(self):
        self._popular()
        self.assertEqual(gerar_pautas(self.banco, "federal")["total"], 1)
        self.assertEqual(gerar_pautas(self.banco, "estadual")["total"], 1)
        self.assertEqual(gerar_pautas(self.banco, "municipal")["total"], 1)
        self.assertEqual(gerar_pautas(self.banco)["total"], 3)
        with self.assertRaises(ValueError):
            gerar_pautas(self.banco, "distrital")

    def test_falha_de_um_coletor_nao_aborta_os_outros(self):
        # Mesmo laço do robo.py: executar_coletor registra o erro e o
        # próximo coletor da esfera roda normalmente.
        ctx = Contexto(dados_dir=self.pasta, env={})
        resultados = [executar_coletor(self.banco, coletor, ctx)
                      for coletor in (ColetorQueFalha(), ColetorOk())]
        self.assertEqual([r["status"] for r in resultados], ["erro", "ok"])
        self.assertEqual(self.banco.contar("falha"), 1)

    def test_importacao_por_esfera_formato_admin(self):
        self._popular()
        chamadas = []

        def enviar_falso(url, corpo, segredo, timeout=30.0):
            chamadas.append((url, corpo, segredo))
            return {"mensagem": "ok (fixture)"}

        federal = importar_esfera(
            self.banco, "federal", "https://exemplo.invalid", "segredo-teste",
            enviar=enviar_falso, env={})
        self.assertEqual(federal["pautas"]["enviados"], 1)
        self.assertNotIn("observatorio", federal)
        url, corpo, segredo = chamadas[-1]
        self.assertEqual(url, "https://exemplo.invalid/api/admin/pautas")
        self.assertEqual(segredo, "segredo-teste")
        pauta = corpo["pautas"][0]
        self.assertEqual(pauta["esfera"], "federal")
        self.assertEqual(pauta["id_oficial"], "camara:999001")
        self.assertTrue(pauta["titulo"] and pauta["fonte"]
                        and pauta["data_fonte"])
        self.assertNotIn("uf", pauta)

        estadual = importar_esfera(
            self.banco, "estadual", "https://exemplo.invalid",
            "segredo-teste", enviar=enviar_falso, env={})
        self.assertEqual(estadual["pautas"]["enviados"], 1)
        self.assertEqual(chamadas[-1][1]["pautas"][0]["uf"], "PR")

        municipal = importar_esfera(
            self.banco, "municipal", "https://exemplo.invalid",
            "segredo-teste", enviar=enviar_falso, env={})
        self.assertEqual(municipal["pautas"]["enviados"], 1)
        pauta_mun = chamadas[-2][1]["pautas"][0]
        self.assertEqual((pauta_mun["uf"], pauta_mun["municipio"]),
                         ("PR", "Maringá"))
        url_obs, corpo_obs, _ = chamadas[-1]
        self.assertEqual(url_obs,
                         "https://exemplo.invalid/api/admin/observatorio")
        self.assertGreaterEqual(municipal["observatorio"]["enviados"], 1)
        contrato = corpo_obs["contratos"][0]
        for campo in ("uf", "municipio", "objeto", "valor", "fonte",
                      "data_fonte", "chave_externa"):
            self.assertIn(campo, contrato)

    def test_importacao_sem_configuracao_e_sem_itens_nao_chama_api(self):
        chamadas = []

        def enviar_falso(url, corpo, segredo, timeout=30.0):
            chamadas.append(url)
            return {}

        sem_config = importar_esfera(
            self.banco, "federal", "", "", enviar=enviar_falso, env={})
        self.assertEqual(sem_config["status"], "nao_configurado")
        self.assertEqual(chamadas, [])
        # Base vazia: lote vazio não é enviado (endpoint exige 1..500).
        vazio = importar_esfera(
            self.banco, "municipal", "https://exemplo.invalid",
            "segredo-teste", enviar=enviar_falso, env={})
        self.assertEqual(vazio["pautas"]["status"], "sem_itens")
        self.assertEqual(vazio["observatorio"]["status"], "sem_itens")
        self.assertEqual(chamadas, [])
        itens, puladas = payload_pautas(self.banco, "federal", {})
        self.assertEqual((itens, puladas), ([], 0))
        itens_obs, pulados_obs = payload_observatorio(self.banco)
        self.assertEqual((itens_obs, pulados_obs), ([], 0))


def _zip_csv(nome, conteudo):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as pacote:
        pacote.writestr(nome, conteudo.encode("latin-1"))
    return buffer.getvalue()


class TesteDinheiroEmpresas(unittest.TestCase):
    """Tela Dinheiro: renúncias por empresa, emendas por favorecido e
    ranking — fixtures rotuladas, sem rede."""

    def test_renuncias_por_beneficiario_ordena_e_resume(self):
        csv_texto = (
            "Ano-calendário;CNPJ;Razão Social;Nome Fantasia;Código CNAE;"
            "CNAE;Município;UF;Valor Renúncia Fiscal (R$)\n"
            "2024;11111111000111;EMPRESA MENOR LTDA;;00000;Sem informação;"
            "MARINGÁ;PR;1000,00\n"
            "2024;22222222000122;EMPRESA MAIOR S/A;;00000;Sem informação;"
            "CURITIBA;PR;5000,50\n")
        registros, stats = parse_renuncias_download(
            _zip_csv("2024_RenúnciasFiscaisPorBeneficiário.csv", csv_texto),
            "url-teste")
        self.assertEqual(stats["ano"], "2024")
        self.assertEqual(stats["linhas"], 2)
        self.assertEqual(registros[0].dados["empresa"], "EMPRESA MAIOR S/A")
        self.assertEqual(registros[-1].tipo, "renuncia_resumo")
        self.assertEqual(registros[-1].dados["totalRenunciado"], 6000.50)

    def test_emendas_favorecido_so_empresa_privada(self):
        csv_texto = (
            "Código da Emenda;Código do Autor da Emenda;"
            "Nome do Autor da Emenda;Número da emenda;Tipo de Emenda;"
            "Ano/Mês;Código do Favorecido;Favorecido;Natureza Jurídica;"
            "Tipo Favorecido;UF Favorecido;Município Favorecido;"
            "Valor Recebido\n"
            "20260001;1;AUTOR;0001;Individual;202601;11111111000111;"
            "EMPRESA LTDA;Sociedade Empresária Limitada;"
            "Pessoa Jurídica;PR;MARINGÁ;3000,00\n"
            "20260002;1;AUTOR;0002;Individual;202602;11111111000111;"
            "EMPRESA LTDA;Sociedade Empresária Limitada;"
            "Pessoa Jurídica;PR;MARINGÁ;2000,00\n"
            "20260003;1;AUTOR;0003;Individual;202601;33333333000133;"
            "FUNDO MUNICIPAL DE SAUDE;"
            "Fundo Público da Administração Direta Municipal;"
            "Pessoa Jurídica;PR;MARINGÁ;999999,00\n"
            "20260004;1;AUTOR;0004;Individual;202601;44444444444;"
            "PESSOA FISICA;Sem informação;Pessoa Fisica;PR;MARINGÁ;"
            "888888,00\n"
            "20240005;1;AUTOR;0005;Individual;202401;11111111000111;"
            "EMPRESA LTDA;Sociedade Empresária Limitada;"
            "Pessoa Jurídica;PR;MARINGÁ;777777,00\n")
        registros, stats = parse_emendas_favorecido(
            _zip_csv("EmendasParlamentares_PorFavorecido.csv", csv_texto),
            "url-teste", {2026, 2025})
        self.assertEqual(len(registros), 1)
        self.assertEqual(registros[0].dados["empresa"], "EMPRESA LTDA")
        self.assertEqual(registros[0].dados["valor"], 5000.00)
        self.assertEqual(stats["empresas"], 1)

    def test_resumo_e_payload_dinheiro_com_fonte_e_data(self):
        with tempfile.TemporaryDirectory() as pasta:
            banco = Banco(Path(pasta) / "robo.db")
            banco.gravar_registros("dinheiro", [
                Registro("renuncia_empresa", "22222222000122", {
                    "empresa": "EMPRESA MAIOR S/A", "cnpj": "22222222000122",
                    "municipio": "CURITIBA", "uf": "PR", "valor": 5000.50,
                    "anoCalendario": 2024, "arquivoGeradoEm": "2024-11-28"},
                    "url-teste"),
                Registro("emenda_favorecido", "11111111000111", {
                    "empresa": "EMPRESA LTDA", "cnpj": "11111111000111",
                    "valor": 5000.00, "emendas": 2, "anos": [2025, 2026],
                    "municipio": "MARINGÁ", "uf": "PR",
                    "arquivoGeradoEm": "2026-12-17"}, "url-teste"),
            ], "2026-12-28T09:00:00-03:00")
            banco.gravar_registros("pncp", [
                Registro("contrato_pncp", "c1", {
                    "nomeRazaoSocialFornecedor": "FORNECEDORA LTDA",
                    "niFornecedor": "55555555000155", "valorGlobal": 9000.00,
                    "dataAssinatura": "2026-12-20"}, "url-teste"),
            ], "2026-12-28T09:00:00-03:00")
            resumo = gerar_resumo(banco, [], "federal", {})
            empresas = resumo["empresas"]
            self.assertEqual(
                empresas["renunciasFiscais"]["itens"][0]["empresa"],
                "EMPRESA MAIOR S/A")
            self.assertIn("2024", empresas["renunciasFiscais"]["periodo"])
            self.assertEqual(
                empresas["emendasFavorecido"]["itens"][0]["valor"], 5000.00)
            self.assertEqual(
                empresas["contratosPncp"]["itens"][0]["empresa"],
                "FORNECEDORA LTDA")
            itens = payload_dinheiro(banco)
            self.assertEqual([i["chave"] for i in itens], ["empresas"])
            banco.fechar()

    def test_ficha_liga_emenda_voto_cota_e_tse_sem_chutar_selo(self):
        with tempfile.TemporaryDirectory() as pasta:
            banco = Banco(Path(pasta) / "robo.db")
            banco.gravar_registros("tse", [
                Registro("candidato_tse", "1", {
                    "SQ_CANDIDATO": "1", "NM_CANDIDATO": "GILSON CARDOSO FAHUR",
                    "NM_URNA_CANDIDATO": "SARGENTO FAHUR",
                    "DS_CARGO": "DEPUTADO FEDERAL", "SG_UF": "PR",
                    "SG_PARTIDO": "PL", "DS_SITUACAO_CANDIDATURA": "#NE",
                    "DS_SIT_TOT_TURNO": "ELEITO POR QP", "anoEleicao": 2026},
                    "url-teste"),
                Registro("candidato_tse", "2", {
                    "SQ_CANDIDATO": "2", "NM_CANDIDATO": "ANA JULIA PIRES RIBEIRO",
                    "NM_URNA_CANDIDATO": "ANA JÚLIA",
                    "DS_CARGO": "DEPUTADO FEDERAL", "SG_UF": "PR",
                    "SG_PARTIDO": "PT", "DS_SITUACAO_CANDIDATURA": "#NE",
                    "DS_SIT_TOT_TURNO": "ELEITO POR QP", "anoEleicao": 2026},
                    "url-teste"),
            ], "2026-12-28T09:00:00-03:00")
            banco.gravar_registros("transparencia", [
                Registro("emenda", "202640660001", {
                    "codigoEmenda": "202640660001", "ano": 2026,
                    "nomeAutor": "SARGENTO FAHUR", "codigoAutor": "4066",
                    "municipio": "MARINGÁ", "uf": "PR", "funcao": "Saúde",
                    "valorEmpenhado": 1000.0, "valorPago": 400.0,
                    "origemColeta": "download_oficial",
                    "arquivoGeradoEm": "2026-12-17"}, "url-teste"),
                Registro("emenda", "202640660002", {
                    "codigoEmenda": "202640660002", "ano": 2026,
                    "nomeAutor": "SARGENTO FAHUR", "codigoAutor": "4066",
                    "valorEmpenhado": 500.0, "valorPago": 500.0,
                    "origemColeta": "download_oficial",
                    "arquivoGeradoEm": "2026-12-17"}, "url-teste"),
            ], "2026-12-28T09:00:00-03:00")
            banco.gravar_registros("camara", [
                Registro("votacao_camara", "v1", {
                    "id": "v1", "data": "2026-12-10",
                    "dataHoraRegistro": "2026-12-10T20:00",
                    "descricao": "Votação de teste"}, "url-teste"),
                Registro("voto_camara", "v1:9", {
                    "votacaoId": "v1", "tipoVoto": "Sim",
                    "deputadoNome": "Sargento Fahur", "siglaUf": "PR"},
                    "url-teste"),
            ], "2026-12-28T09:00:00-03:00")
            despesas = parse_despesas({"dados": [{
                "ano": 2026, "mes": 11, "tipoDespesa": "Combustíveis",
                "dataDocumento": "2026-11-05", "numDocumento": "123",
                "valorDocumento": 300.0, "valorLiquido": 300.0,
                "nomeFornecedor": "POSTO EXEMPLO LTDA",
                "cnpjCpfFornecedor": "00000000000100",
                "urlDocumento": "https://www.camara.leg.br/exemplo.pdf"}]},
                "url-teste", "fahur", 9)
            self.assertNotIn("cnpjCpfFornecedor", despesas[0].dados)
            banco.gravar_registros("fichas", despesas,
                                   "2026-12-28T09:00:00-03:00")
            fichas = agregar_fichas(banco)["fichas"]
            fahur = fichas["fahur"]
            self.assertEqual(fahur["emendas"]["localizadas"], 2)
            self.assertEqual(fahur["emendas"]["totalPago"], 900.0)
            self.assertEqual(fahur["votosCamara"]["coletados"], 1)
            self.assertEqual(fahur["cota"]["totalDocumentos"], 300.0)
            self.assertEqual(fahur["tse"]["fichaLimpaSuja"],
                             "nao-consultada")
            self.assertIsNone(fahur["tse"]["situacaoCandidatura"])
            ana = fichas["anajulia"]
            self.assertEqual(ana["emendas"]["localizadas"], 0)
            self.assertIn("Sem emenda localizada", ana["emendas"]["aviso"])
            itens = payload_dinheiro(banco)
            self.assertIn("fichas", [i["chave"] for i in itens])
            banco.fechar()


if __name__ == "__main__":
    unittest.main()
