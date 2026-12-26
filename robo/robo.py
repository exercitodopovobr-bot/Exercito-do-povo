#!/usr/bin/env python3
"""Robô de dados do Exército do Povo — coleta só dado oficial, com fonte e data.

Uso:
    python3 robo.py tudo            roda todos os coletores e gera dados/resumo.json
    python3 robo.py camara          roda um coletor (camara, senado, transparencia,
                                    pncp, receita, tse)
    python3 robo.py status          última coleta de cada fonte, registros e erros
    python3 robo.py resumo          regenera dados/resumo.json a partir da base

Variáveis de ambiente:
    TRANSPARENCIA_API_KEY   chave gratuita do Portal da Transparência (sem ela,
                            essa fonte não coleta e explica o que falta)
    ROBO_DADOS_DIR          pasta da base (padrão: ./dados ao lado deste arquivo)
    ROBO_TIMEOUT            segundos de espera por fonte (padrão: 20)

Código de saída: 0 = tudo certo (ou só faltando chave); 1 = alguma fonte falhou
(o erro fica registrado no status e o dado anterior é mantido).
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from coletores import COLETORES, POR_NOME
from coletores.base import Banco, Contexto, executar_coletor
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


def comando_status(banco: Banco):
    print("Status do robô de dados — Exército do Povo")
    print("(só dado oficial com fonte e data; erro não apaga dado anterior)\n")
    for coletor in COLETORES:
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


def main(argv) -> int:
    comando = argv[1] if len(argv) > 1 else "status"
    pasta = dados_dir()
    banco = abrir_banco(pasta)
    try:
        if comando == "status":
            comando_status(banco)
            return 0
        if comando == "resumo":
            destino = escrever_resumo(banco, COLETORES, pasta)
            print(f"resumo gerado: {destino}")
            return 0
        if comando == "tudo":
            selecionados = COLETORES
        elif comando in POR_NOME:
            selecionados = [POR_NOME[comando]]
        else:
            print(__doc__)
            print(f"comando desconhecido: {comando}")
            return 2
        ctx = Contexto(dados_dir=pasta,
                       timeout=float(os.environ.get("ROBO_TIMEOUT") or 20))
        houve_erro = False
        for coletor in selecionados:
            resultado = executar_coletor(banco, coletor, ctx)
            mostrar_resultado(resultado)
            if resultado["status"] == "erro":
                houve_erro = True
        destino = escrever_resumo(banco, COLETORES, pasta)
        print(f"\nresumo para o app: {destino}")
        return 1 if houve_erro else 0
    finally:
        banco.fechar()


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
