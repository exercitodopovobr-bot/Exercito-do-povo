# Cloudflare — pacotes para ligar o app (26/12/2026)

Nada aqui foi publicado. São os arquivos prontos para os passos 1, 2 e 3
que foi pedido (servidor cadastro/voto, robô diário, chave do Portal).

| Arquivo | O que é |
|---|---|
| `worker.js` | Worker sem dependências: `/api/*` no mesmo contrato do `backend/servidor.py` (o que `app/app.js` espera), resto delegado aos assets (`ASSETS`), banco D1 (`DB`). E-mail via Brevo (`BREVO_API_KEY`); sem chave, não envia nem expõe código. Celular: confirmação manual protegida por `ADMIN_SECRET` até existir o WhatsApp do projeto. |
| `schema.sql` | Tabelas do D1 + as 2 pautas reais. Colar no console do D1. |
| `wrangler.toml` | Exemplo sem segredos (assets + binding D1). Trocar o `database_id`. |
| `testes/teste-worker.mjs` | 25 testes locais com mock de D1: `node testes/teste-worker.mjs`. |
| `github/.github/workflows/robo-diario.yml` | Robô diário no GitHub Actions (cron 6h Brasília + botão manual), pronto para copiar para `.github/workflows/` na raiz do repositório, com `robo/` na raiz. Segredo opcional `PORTAL_TRANSPARENCIA_API_KEY`. |
| `guia-de-instalacao.md` | Ordem de cliques, em linguagem simples, com o que ainda falta. |


Publicado em 26/12/2026: Worker conectado a este repositório (branch main, pasta cloudflare/) com o banco D1 exercito-do-povo ligado.
