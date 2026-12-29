#!/usr/bin/env python3
"""Robô de dados do Exército do Povo — coleta só dado oficial, com fonte e data.

Três robôs, um por esfera (cada um com workflow, resumo e importação
próprios no GitHub Actions; a falha de um não derruba os outros):

    python3 robo.py federal     Câmara, Senado, Portal da Transparência/
                                emendas, PNCP federal, Receita, TSE
                                + pautas federais
                                -> dados/resumo-federal.json
                                   dados/pautas-federal.json
    python3 robo.py estadual    Assembleias cadastradas (hoje ALEP/PR;
                                UF sem fonte = sem_fonte honesto)
                                -> dados/resumo-estadual.json
                                   dados/pautas-estadual.json
    python3 robo.py municipal   Câmaras cadastradas (Maringá SAPL;
                                Paiçandu sem fonte aberta = vazio honesto)
                                + Observatório das prefeituras (PNCP)
                                -> dados/resumo-municipal.json
                                   dados/pautas-municipal.json

Rodar tudo localmente, sem filtro:

    python3 robo.py tudo        as três esferas + dados/resumo.json e
                                dados/pautas.json completos (compatibilidade;
                                os workflows diários geram só os arquivos
                                por esfera) + os três resumos por esfera
    ROBO_ESFERA=federal python3 robo.py tudo
                                seleção por ambiente, igual ao argumento
    python3 robo.py camara      uma fonte só (camara, senado, alep, maringa,
                                paicandu, transparencia, pncp, observatorio,
                                receita, tse) + resumo da esfera dela e o
                                completo
    python3 robo.py status [esfera]
                                última coleta de cada fonte, registros e erros
    python3 robo.py resumo [esfera]
                                regenera resumo(s) + pautas da base
    python3 robo.py pautas [esfera]
                                regenera só pautas-<esfera>.json (ou pautas.json)
    python3 robo.py importar <esfera|tudo>
                                envia pautas da esfera (e, no municipal, os
                                contratos do Observatório) para os endpoints
                                admin da API; exige EXERCITO_API_BASE_URL e
                                ADMIN_SECRET no ambiente

Variáveis de ambiente:
    ROBO_ESFERA                   federal | estadual | municipal (filtro)
    TRANSPARENCIA_API_KEY         chave gratuita do Portal da Transparência
                                  (só robô federal; sem ela, essa fonte não
                                  coleta e explica o que falta)
    ROBO_UFS_CADASTRADAS          UFs da esfera estadual (ex.: "PR,SP")
    ROBO_MUNICIPIOS_CADASTRADOS   municípios da esfera municipal
                                  (ex.: "Maringá/PR;Paiçandu/PR")
    EXERCITO_API_BASE_URL         base da API para importar (sem barra final)
    ADMIN_SECRET                  segredo dos endpoints admin (nunca no código)
    ROBO_DADOS_DIR                pasta da base (padrão: ./dados)
    ROBO_TIMEOUT                  segundos de espera por fonte (padrão: 20)

Código de saída: 0 = tudo certo (ou só faltando chave/fonte/importação não
configurada); 1 = alguma fonte ou a importação falhou (o erro fica
registrado e o dado anterior é mantido); 2 = comando/esfera desconhecido.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from coletores import COLETORES, POR_NOME, coletores_da_esfera
from coletores.base import Banco, Contexto, executar_coletor
from coletores.esferas import (ESFERAS, ESFERA_DA_FONTE, esfera_valida,
                               status_assembleias, status_municipios)
from coletores.importacao import ErroImportacao, importar_esfera
from coletores.pautas import escrever_pautas
from coletores.resumo import escrever_resumo


def dados_dir() -> Path:
    configurado = os.environ.get("ROBO_DADOS_DIR")
    if configurado:
        return Path(configurado)
    return Path(__file__).resolve().parent / "dados"


def abrir_banco(pasta: Path) -> Banco:
    pasta.mkdir(parents=True, exist_ok=True)
    return Banco(pasta / "robo.db")


def mostrar_resultado(resultado: dict):
    linha = f"[{resultado['fonte']}] {resultado['status']}"
    if resultado["status"] == "ok":
        linha += f" — {resultado['qtd']} registros gravados/atualizados"
    print(linha)
    if resultado.get("erro"):
        print(f"    erro: {resultado['erro']}")
    if resultado.get("mensagem"):
        print(f"    {resultado['mensagem']}")
    for aviso in resultado.get("avisos", []):
        print(f"    aviso: {aviso}")


def comando_status(banco: Banco, esfera=None):
    print("Status do robô de dados — Exército do Povo"
          + (f" (esfera {esfera})" if esfera else ""))
    print("(só dado oficial com fonte e data; erro não apaga dado anterior)\n")
    coletores = coletores_da_esfera(esfera) if esfera else COLETORES
    for coletor in coletores:
        ultima = banco.ultima_coleta(coletor.nome)
        total = banco.contar(coletor.nome)
        print(f"{coletor.titulo} [{coletor.nome}]")
        print(f"  fonte: {coletor.fonte_oficial}")
        print(f"  registros na base: {total}")
        if not ultima:
            print("  última coleta: nunca rodou")
        else:
            print(f"  última coleta: {ultima['terminado_em']} — {ultima['status']}"
                  f" ({ultima['qtd_registros']} registros na rodada)")
            if ultima["erro"]:
                print(f"  erro/motivo: {ultima['erro']}")
            for aviso in json.loads(ultima["avisos_json"]):
                print(f"  aviso: {aviso}")
        print()
    if esfera in (None, "estadual"):
        for uf, fonte in status_assembleias().items():
            if fonte["status"] == "sem_fonte":
                print(f"Assembleia de {uf}: sem_fonte — {fonte['aviso']}\n")
    if esfera in (None, "municipal"):
        for chave, municipio in status_municipios().items():
            camara = municipio["camara"]
            if camara["status"] == "sem_fonte":
                print(f"Câmara de {chave}: sem_fonte — "
                      f"{camara.get('aviso') or 'sem fonte aberta coletável ainda'}\n")
            if municipio["observatorio"]["status"] == "sem_fonte":
                print(f"Observatório de {chave}: sem_fonte — "
                      f"{municipio['observatorio']['aviso']}\n")


def rodar_coletores(banco, coletores, pasta) -> bool:
    """Roda cada coletor isolado: erro de um fica registrado e os demais
    da mesma esfera continuam. Devolve True se alguma fonte falhou."""
    ctx = Contexto(dados_dir=pasta,
                   timeout=float(os.environ.get("ROBO_TIMEOUT") or 20))
    houve_erro = False
    for coletor in coletores:
        resultado = executar_coletor(banco, coletor, ctx)
        mostrar_resultado(resultado)
        if resultado["status"] == "erro":
            houve_erro = True
    return houve_erro


def gerar_resumos(banco, pasta, esfera=None):
    """Esfera: só resumo-<esfera>.json + pautas-<esfera>.json.
    Sem esfera (local): o completo + os três por esfera."""
    if esfera:
        destino = escrever_resumo(
            banco, coletores_da_esfera(esfera), pasta, esfera)
        print(f"\nresumo {esfera} para o app: {destino}")
        print(f"pautas {esfera}: {pasta / f'pautas-{esfera}.json'}")
        return destino
    destino = escrever_resumo(banco, COLETORES, pasta)
    print(f"\nresumo completo para o app: {destino}")
    print(f"pautas completas: {pasta / 'pautas.json'}")
    for nome in ESFERAS:
        escrever_resumo(banco, coletores_da_esfera(nome), pasta, nome)
        print(f"resumo {nome}: {pasta / f'resumo-{nome}.json'} "
              f"+ pautas-{nome}.json")
    return destino


def comando_importar(banco, esfera) -> int:
    base_url = os.environ.get("EXERCITO_API_BASE_URL") or ""
    segredo = os.environ.get("ADMIN_SECRET") or ""
    esferas = ESFERAS if esfera == "tudo" else (esfera,)
    houve_erro = False
    for nome in esferas:
        try:
            resultado = importar_esfera(banco, nome, base_url, segredo)
        except ErroImportacao as e:
            print(f"[importar {nome}] erro: {e}")
            houve_erro = True
            continue
        if resultado["status"] == "nao_configurado":
            print(f"[importar {nome}] {resultado['mensagem']}")
            continue
        pautas = resultado["pautas"]
        print(f"[importar {nome}] pautas: {pautas['status']} — "
              f"{pautas['enviados']} enviadas em {pautas['lotes']} lote(s), "
              f"{pautas['puladas']} puladas (sem campo obrigatório)")
        for resposta in pautas["respostas"]:
            print(f"    API: {resposta}")
        if "dinheiro" in resultado:
            din = resultado["dinheiro"]
            print(f"[importar {nome}] dinheiro: {din['status']} — "
                  f"{din['enviados']} bloco(s) enviado(s)")
            for resposta in din["respostas"]:
                print(f"    API: {resposta}")
        if "observatorio" in resultado:
            obs = resultado["observatorio"]
            print(f"[importar {nome}] observatório: {obs['status']} — "
                  f"{obs['enviados']} contratos enviados em "
                  f"{obs['lotes']} lote(s), {obs['pulados']} pulados")
            for resposta in obs["respostas"]:
                print(f"    API: {resposta}")
    return 1 if houve_erro else 0


def _esfera_do_ambiente():
    esfera = (os.environ.get("ROBO_ESFERA") or "").strip().lower()
    return esfera or None


def main(argv) -> int:
    comando = argv[1] if len(argv) > 1 else "status"
    argumento = argv[2].strip().lower() if len(argv) > 2 else None
    esfera_env = _esfera_do_ambiente()
    if esfera_env and not esfera_valida(esfera_env):
        print(__doc__)
        print(f"ROBO_ESFERA desconhecida: {esfera_env} "
              f"(use uma de: {', '.join(ESFERAS)})")
        return 2

    pasta = dados_dir()
    banco = abrir_banco(pasta)
    try:
        # Robô de uma esfera: argumento direto ou ROBO_ESFERA + tudo.
        esfera = None
        if comando in ESFERAS:
            esfera = comando
        elif comando == "tudo" and esfera_env:
            esfera = esfera_env
        if esfera:
            print(f"Robô {esfera} — Exército do Povo")
            houve_erro = rodar_coletores(
                banco, coletores_da_esfera(esfera), pasta)
            gerar_resumos(banco, pasta, esfera)
            return 1 if houve_erro else 0

        if comando == "status":
            esfera_status = argumento or esfera_env
            if esfera_status and not esfera_valida(esfera_status):
                print(__doc__)
                print(f"esfera desconhecida: {esfera_status}")
                return 2
            comando_status(banco, esfera_status)
            return 0
        if comando == "resumo":
            esfera_resumo = argumento or esfera_env
            if esfera_resumo and not esfera_valida(esfera_resumo):
                print(__doc__)
                print(f"esfera desconhecida: {esfera_resumo}")
                return 2
            gerar_resumos(banco, pasta, esfera_resumo)
            return 0
        if comando == "pautas":
            esfera_pautas = argumento or esfera_env
            if esfera_pautas and not esfera_valida(esfera_pautas):
                print(__doc__)
                print(f"esfera desconhecida: {esfera_pautas}")
                return 2
            destino = escrever_pautas(banco, pasta, esfera_pautas)
            print(f"pautas geradas: {destino}")
            return 0
        if comando == "importar":
            alvo = argumento or esfera_env
            if alvo != "tudo" and not esfera_valida(alvo or ""):
                print(__doc__)
                print("uso: python3 robo.py importar <federal|estadual|"
                      "municipal|tudo>")
                return 2
            return comando_importar(banco, alvo)
        if comando == "tudo":
            houve_erro = rodar_coletores(banco, COLETORES, pasta)
            gerar_resumos(banco, pasta)
            return 1 if houve_erro else 0
        if comando in POR_NOME:
            houve_erro = rodar_coletores(banco, [POR_NOME[comando]], pasta)
            # Fonte avulsa (uso local): resumo da esfera dela + completo.
            gerar_resumos(banco, pasta, ESFERA_DA_FONTE[comando])
            gerar_resumos(banco, pasta)
            return 1 if houve_erro else 0
        print(__doc__)
        print(f"comando desconhecido: {comando}")
        return 2
    finally:
        banco.fechar()


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
