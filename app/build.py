#!/usr/bin/env python3
"""Gera o index.html autossuficiente do Exército do Povo (versão de lançamento).

Por quê: quem testa abre o app pelo link do chat, que entrega só o
index.html — arquivos externos (styles.css, app.js) não vêm junto e os
botões ficam mortos. Então CSS e JS vão embutidos no próprio HTML.

Fontes editáveis: styles.css e app.js. Depois de editar qualquer um,
rode:  python3 build.py
A pasta continua servindo como PWA (manifest + sw.js) quando hospedada.
"""
import base64
import pathlib

AQUI = pathlib.Path(__file__).parent
css = (AQUI / "styles.css").read_text(encoding="utf-8")
js = (AQUI / "app.js").read_text(encoding="utf-8")
icone = base64.b64encode((AQUI / "icons" / "icon-192.png").read_bytes()).decode()

# Segurança do embutimento: nada pode fechar as tags <style>/<script> antes da hora.
assert "</style" not in css.lower(), "styles.css contém </style"
assert "</script" not in js.lower(), "app.js contém </script"

html = f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0a2a44">
<title>Exército do Povo — Você vota. Ele vota. Você compara.</title>
<meta name="description" content="Você vota. Ele vota. Você compara. O povo vota nas pautas antes do Congresso e confere como cada político votou.">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="data:image/png;base64,{icone}">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<style>
{css}
</style>
</head>
<body>
<div id="phone">
  <header id="topbar">
    <button id="backBtn" aria-label="Voltar" hidden>←</button>
    <div class="brand">
      <span class="shield" aria-hidden="true">★</span>
      <div>
        <strong>Exército do Povo</strong>
        <small id="topSub">Maringá · Paraná · Brasil</small>
      </div>
    </div>
    <span class="demo-dot" title="Exército do Povo"></span>
  </header>

  <div id="demoBanner">DEMONSTRAÇÃO — servidor fora do ar, nenhum dado real é coletado</div>

  <main id="view" tabindex="-1"></main>

  <nav id="tabbar" aria-label="Navegação principal">
    <button data-tab="inicio"><span class="ic">⌂</span>Início</button>
    <button data-tab="votar"><span class="ic">✓</span>Votar</button>
    <button data-tab="espelho"><span class="ic">◐</span>Espelho</button>
    <button data-tab="dinheiro"><span class="ic rs">R$</span>Dinheiro</button>
    <button data-tab="denunciar"><span class="ic">!</span>Denunciar</button>
    <button data-tab="meuvoto"><span class="ic">✎</span>Meu voto</button>
  </nav>
</div>

<div id="toast" role="status" aria-live="polite"></div>
<script>
{js}
</script>
</body>
</html>
"""

(AQUI / "index.html").write_text(html, encoding="utf-8")
print(f"index.html gerado: {len(html)} bytes (CSS+JS embutidos)")
