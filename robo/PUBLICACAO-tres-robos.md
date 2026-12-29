# Publicação — três robôs, um por esfera (28/12/2026)

O robô diário único foi separado em três independentes no GitHub Actions.
**Nada foi publicado ainda** — este arquivo é a ordem de subida para quando
a Sabrina aprovar.

| Robô | Workflow | Horário (America/Sao_Paulo) | Coleta | Resumo commitado | Importação |
|---|---|---|---|---|---|
| Federal | `robo-federal.yml` | 6h00 (09:00 UTC) | Câmara, Senado, Portal da Transparência/emendas, PNCP federal, Receita, TSE + pautas federais | `robo/dados/resumo-federal.json` + `pautas-federal.json` | pautas → `POST /api/admin/pautas` |
| Estadual | `robo-estadual.yml` | 6h20 (09:20 UTC) | Assembleias cadastradas (hoje ALEP/PR) + pautas estaduais | `robo/dados/resumo-estadual.json` + `pautas-estadual.json` | pautas → `POST /api/admin/pautas` |
| Municipal | `robo-municipal.yml` | 6h40 (09:40 UTC) | Câmaras cadastradas (Maringá SAPL; Paiçandu sem fonte aberta) + Observatório das prefeituras (PNCP) + pautas municipais | `robo/dados/resumo-municipal.json` + `pautas-municipal.json` | pautas → `POST /api/admin/pautas`; contratos do Observatório → `POST /api/admin/observatorio` |

A falha de um robô não derruba os outros: workflow, cache da base
(`robo-<esfera>-dados-`), resumo e importação são próprios de cada esfera.
Dentro de uma esfera, coletor que falha fica registrado no status e os
demais continuam; dado anterior é mantido.

## Onde os arquivos ficam

- **Neste pacote:** workflows em `cloudflare/github/.github/workflows/`
  (espelho), robô em `robo/`.
- **No repositório real:** workflows em `.github/workflows/` **na raiz**
  (`robo-federal.yml`, `robo-estadual.yml`, `robo-municipal.yml`), com a
  pasta `robo/` também na raiz.

## Ordem de publicação

1. **Pré-requisito da importação de pautas:** a migração de pautas do
   banco (`migracao-pautas.sql`) precisa ter rodado; sem ela,
   `POST /api/admin/pautas` responde 503 e a importação avisa no
   workflow (coleta e resumo funcionam mesmo assim).
2. **Secrets no GitHub** (Settings → Secrets and variables → Actions):
   - `ADMIN_SECRET` — mesmo valor configurado no worker; usado pelos três
     robôs só no header `x-admin-secret`. Nunca colar o valor em código,
     arquivo ou chat.
   - `PORTAL_TRANSPARENCIA_API_KEY` — grafia **com N**; só o robô federal
     usa. Se o secret antigo estiver sem o N (`PORTAL_TRANSPARECIA_...`),
     criar com o nome certo e apagar o antigo.
   - Variáveis opcionais: `EXERCITO_API_BASE_URL` (padrão já é o
     workers.dev do projeto), `ROBO_UFS_CADASTRADAS` (padrão `PR`),
     `ROBO_MUNICIPIOS_CADASTRADOS` (padrão `Maringá/PR;Paiçandu/PR`).
3. **Subir o código:** pasta `robo/` inteira (inclui
   `coletores/esferas.py` e `coletores/importacao.py` novos) e os três
   workflows para `.github/workflows/` na raiz.
4. **Apagar o workflow antigo no GitHub:** remover
   `.github/workflows/robo-diario.yml` do repositório **na mesma subida**
   (ele já foi apagado deste pacote). Se ele ficar, o robô antigo roda
   duplicado às 6h e volta a commitar o `resumo.json` legado.
5. **Primeira rodada na mão:** em Actions, rodar cada workflow com
   "Run workflow" (federal, estadual, municipal) e conferir: status da
   coleta, commit do `resumo-<esfera>.json`/`pautas-<esfera>.json` e o
   passo de importação (pautas/contratos enviados ou aviso honesto de
   sem itens/sem secret). A primeira rodada semeia a base de cada esfera
   do cache antigo `robo-dados-`, se ele ainda existir; se não existir,
   cada base começa vazia e enche na coleta — o app mantém o que já tem.
6. **Conferir no dia seguinte** os três horários (6h/6h20/6h40) e os
   commits de cada robô.

## O `resumo.json` antigo

Os workflows novos **não geram mais** `robo/dados/resumo.json` nem
`pautas.json` completos — só os arquivos por esfera. O arquivo legado que
está no repositório fica congelado na última geração; quem consome deve
migrar para `resumo-federal/estadual/municipal.json` (e
`pautas-<esfera>.json`). Rodando localmente sem filtro
(`python3 robo.py tudo` ou `python3 robo.py resumo`), o completo continua
sendo gerado, junto com os três por esfera — compatibilidade local.
Depois que nenhum consumidor usar o legado, apagar `resumo.json` e
`pautas.json` do repositório numa subida separada.

## Como adicionar UF ou município

Configuração em `robo/coletores/esferas.py`:

- **UF:** confirmar a API/dado aberto oficial da Assembleia, escrever o
  coletor e registrar em `ASSEMBLEIAS_POR_UF` (casa, coletor,
  fonte_oficial). Depois incluir a UF em `ROBO_UFS_CADASTRADAS`.
  UF cadastrada sem fonte aparece como `sem_fonte` no
  `resumo-estadual.json` — nada inventado.
- **Município:** registrar em `MUNICIPIOS` a Câmara (coletor SAPL/API
  confirmada ou `sem_fonte`) e a prefeitura com CNPJ oficial confirmado
  para o Observatório. Depois incluir em `ROBO_MUNICIPIOS_CADASTRADOS`
  no formato `Cidade/UF;Cidade/UF`. Município cadastrado fora da lista
  aparece como `sem_fonte` no `resumo-municipal.json`.
