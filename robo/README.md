# Robô de dados — Exército do Povo

Este robô busca os dados do app **direto nas fontes oficiais** e guarda tudo
com **fonte, link consultado e data/hora da coleta**. Ele não opina, não
acusa e não inventa: se uma fonte falhar, ele registra o erro e **mantém o
dado anterior** (com a data dele). Alerta no app é sempre "sinal para olhar",
com link da fonte — nunca acusação.

Custo: **R$ 0**. Python 3.12 só com biblioteca padrão (nada para instalar),
roda em qualquer computador ou servidor gratuito. Nenhum nome pessoal no código.

## Três robôs, um por esfera

Desde 28/12/2026 o robô diário único virou **três robôs independentes**
no GitHub Actions — workflow, cache da base, resumo e importação próprios;
a falha de um não derruba os outros, e dentro de uma esfera o coletor que
falha fica registrado sem abortar os demais:

| Robô | Workflow | Horário | Coleta | Arquivos |
|---|---|---|---|---|
| **Federal** | `robo-federal.yml` | 6h00 (09:00 UTC) | Câmara, Senado, Portal da Transparência/emendas, empresas que mais recebem (renúncias + emendas por favorecido), fichas dos políticos exibidos (emendas do autor, votos/cota da Câmara, situação TSE), PNCP federal, Receita, TSE + pautas federais | `dados/resumo-federal.json`, `dados/pautas-federal.json` |
| **Estadual** | `robo-estadual.yml` | 6h20 (09:20 UTC) | Assembleias cadastradas (hoje ALEP/PR: proposições + planilhas oficiais de votação nominal) + pautas estaduais explicadas | `dados/resumo-estadual.json`, `dados/pautas-estadual.json` |
| **Municipal** | `robo-municipal.yml` | 6h40 (09:40 UTC) | Câmaras cadastradas (Maringá SAPL com votações nominais e presença; Paiçandu sem fonte aberta = vazio honesto) + Observatório das prefeituras (PNCP) + pautas municipais explicadas | `dados/resumo-municipal.json`, `dados/pautas-municipal.json` |

Horários em America/Sao_Paulo; os três também têm botão "Run workflow"
(`workflow_dispatch`). No repositório real os workflows ficam em
`.github/workflows/` na raiz; neste pacote ficam em
`cloudflare/github/.github/workflows/` como espelho. O workflow antigo
`robo-diario.yml` foi apagado do pacote — **ao subir, apagar
`.github/workflows/robo-diario.yml` no GitHub** para não rodar duplicado
(ordem completa em `PUBLICACAO-tres-robos.md`).

Estrutura por cadastro (`coletores/esferas.py`): a esfera estadual lê
`ROBO_UFS_CADASTRADAS` (ex.: `PR,SP`; padrão `PR`) e a municipal lê
`ROBO_MUNICIPIOS_CADASTRADOS` (ex.: `Maringá/PR;Paiçandu/PR`). UF ou
município cadastrado **sem fonte oficial coletável confirmada** aparece
como `sem_fonte` no resumo da esfera (`statusPorUf`/`statusPorMunicipio`)
— nada é inventado nem raspado. Para adicionar: confirmar a API/dado
aberto oficial, escrever/registrar o coletor em `coletores/esferas.py`
(`ASSEMBLEIAS_POR_UF` ou `MUNICIPIOS`, com fonte e, no município, o CNPJ
oficial da prefeitura para o Observatório) e incluir a UF/cidade na
variável de cadastro.

## Como rodar

```bash
cd robo
python3 robo.py federal         # robô federal + resumo/pautas-federal.json
python3 robo.py estadual        # robô estadual + resumo/pautas-estadual.json
python3 robo.py municipal       # robô municipal + resumo/pautas-municipal.json
ROBO_ESFERA=federal python3 robo.py tudo   # seleção por ambiente
python3 robo.py tudo            # tudo localmente, sem filtro: as 3 esferas
                                # + resumo.json/pautas.json completos
                                # + os três resumos por esfera
python3 robo.py camara          # uma fonte só: camara, senado, alep, maringa,
                                # paicandu, transparencia, pncp, observatorio,
                                # receita, tse
python3 robo.py status [esfera] # última coleta, quantos registros, erros
python3 robo.py resumo [esfera] # regenera resumo(s) + pautas da base
python3 robo.py pautas [esfera] # regenera só pautas[-<esfera>].json da base
python3 robo.py importar <esfera|tudo>  # envia pautas (e, no municipal,
                                # contratos do Observatório) à API admin
python3 -m unittest discover -s testes -v   # testes offline (fixtures rotuladas)
```

Código de saída: `0` = tudo certo (ou só faltando chave/fonte/importação
não configurada); `1` = alguma fonte ou a importação falhou — o erro fica
no `status` e o dado anterior continua na base; `2` = comando/esfera
desconhecido.

## O que cada coletor busca

| Fonte | O que busca | De onde (oficial) | Frequência sugerida | Chave? |
|---|---|---|---|---|
| **Câmara** | Proposições recentes paginadas (pautas), agenda de eventos dos próximos dias + pauta oficial dos eventos deliberativos, votações recentes com votos nominais das 5 mais novas, deputados em exercício | `dadosabertos.camara.leg.br/api/v2` | Diária (em dia de sessão, pode rodar de hora em hora) | Não |
| **Senado** | Matérias em tramitação, agenda do Plenário do mês atual e do próximo (pauta prevista), votações do Plenário (60 dias), senadores em exercício | `legis.senado.leg.br/dadosabertos` | Diária | Não |
| **ALEP (Paraná)** | Proposições estaduais (pautas do Paraná) pelo webservice oficial e votos nominais das planilhas oficiais de sessão (zip XLSX) | `webservices.assembleia.pr.leg.br/api/public/proposicao/filtrar` + `storage2.assembleia.pr.leg.br` (Controle de Votações) | Diária | Não |
| **Câmara de Maringá** | Matérias municipais, autorias, votações nominais por vereador, sessões/ordem do dia, presença e vereadores ativos | `sapl.cmm.pr.gov.br/api/` (SAPL/Interlegis) | Diária | Não |
| **Câmara de Paiçandu** | Esfera pronta, ainda sem coleta: nenhuma API/dado aberto legislativo localizado em 28/12/2026 (transparência via ingadigital) — registra `sem_fonte`, não raspa HTML nem inventa | `cmpaicandu.pr.gov.br` | Diária (revisar a fonte) | Não |
| **Portal da Transparência (CGU)** | Emendas parlamentares (autor, tipo, localidade, município/UF, função, empenhado/liquidado/pago) e, pela API, contratos federais recentes | API: `api.portaldatransparencia.gov.br/api-de-dados`; plano B sem chave: download oficial `portaldatransparencia.gov.br/download-de-dados/emendas-parlamentares` (zip `EmendasParlamentares.zip` em `dadosabertos-download.cgu.gov.br`) | Diária | Não (chave gratuita é o caminho preferencial, abaixo) |
| **Empresas que mais recebem** | Ranking da tela Dinheiro, três fontes separadas e nunca somadas: renúncias fiscais por beneficiário (isenção por empresa, ano mais recente publicado — 2024 em 28/12/2026), emendas por favorecido (só natureza empresarial privada; fundo/município/pessoa física fora) e contratos PNCP já coletados (amostra rotulada) | Download oficial sem chave do Portal da Transparência: `download-de-dados/renuncias` (`{ano}_RenunciasFiscais.zip`) e o CSV por favorecido do zip de emendas, em `dadosabertos-download.cgu.gov.br` | Diária (renúncia é anual, com defasagem rotulada) | Não |
| **PNCP** | Licitações publicadas nos últimos 3 dias (pregão eletrônico) e contratos recentes | `pncp.gov.br/api/consulta` | Diária | Não |
| **Observatório (prefeituras)** | Contratos e licitações das prefeituras de Maringá e Paiçandu no PNCP, filtrados pelo CNPJ oficial de cada prefeitura (Maringá 76.282.656/0001-06; Paiçandu 76.282.664/0001-52 — confirmados em fonte oficial em 28/12/2026) e conferidos item a item; agregados por prefeitura (total contratado, maiores contratos/fornecedores, evolução mensal, **por área**) só dos registros coletados. **Área do contrato** (filtro da tela, 29/12/2026): classificação nossa e transparente — unidade/órgão comprador do PNCP (`unidadeOrgao.nomeUnidade`), depois categoria do processo (`categoriaProcesso.nome`, quando temática), depois palavras do objeto; sem segurança, `outras` (Outras / não classificada). Mesma regra no robô, no worker e no app; contrato antigo é classificado na leitura, sem reimportação | `pncp.gov.br/api/consulta` (`/v1/contratos?cnpjOrgao=…` e `/v1/contratacoes/publicacao?cnpj=…`) | Diária | Não |
| **Receita Federal** | Demonstrativo de Gastos Tributários (renúncia fiscal): baixa a planilha mais recente e extrai os totais por função orçamentária | `gov.br/receitafederal` (página do DGT/PLOA) | Mensal basta (é anual) | Não |
| **TSE** | Candidatos da eleição: nome, cargo, UF, partido e a situação oficial da candidatura | `dadosabertos.tse.jus.br` / arquivo `consulta_cand_<ano>.zip` | Semanal em ano eleitoral; mensal fora dele | Não |

## A chave do Portal da Transparência (grátis)

A API de emendas exige uma chave pessoal gratuita e é o caminho
preferencial (dado mais fresco). **Plano B ativado em 28/12/2026**
(ordem da Sabrina, depois de a chave ser recusada com HTTP 401): sem
chave, ou se a API recusar, o coletor baixa o arquivo oficial de
emendas da área de download do Portal — sem chave — e coleta dele
(anos atual e anterior; `TRANSPARENCIA_ANOS` ajusta). Cada registro
guarda `origemColeta` (`api` ou `download_oficial`) e o resumo rotula
a fonte: "Portal da Transparência — download oficial, coletado em
<data> (arquivo gerado pelo Portal em <data>)". O arquivo é fotografia
gerada pelo Portal (em 28/12/2026, de 17/12/2026), não o dado do dia.
`TRANSPARENCIA_MODO=api|download` força um caminho; padrão `auto`.

Passo a passo para a dona do projeto (2 minutos, com o e-mail do projeto):

1. Entrar em **https://portaldatransparencia.gov.br/api-de-dados/cadastrar-email**
2. Logar com conta gov.br (prata/ouro, ou sem selo com verificação em duas etapas).
3. A chave chega no e-mail da conta gov.br. Guardar como segredo: não postar, não salvar em arquivo do projeto.
4. Rodar o robô com a chave na variável de ambiente:

```bash
TRANSPARENCIA_API_KEY="a-chave-que-chegou" python3 robo.py transparencia
```

Ajustes opcionais: `TRANSPARENCIA_ANO` (ano das emendas) e
`TRANSPARENCIA_PAGINAS` (a API pagina de 15 em 15; padrão 5 páginas —
aumentar para varrer o ano inteiro). Ao ativar a chave, conferir os
parâmetros de contratos na documentação oficial da API. No GitHub
Actions a chave é o secret **`PORTAL_TRANSPARENCIA_API_KEY`** (grafia com
N) e **só o robô federal** a recebe.

## Onde os dados ficam

- **`dados/robo.db`** — base local em SQLite (um arquivo só): tabela
  `registros` (fonte, tipo, chave, dados como vieram, URL, data da coleta) e
  tabela `coletas` (histórico de cada rodada, com status e erro exato).
  Escolha: SQLite permite cruzar fontes (emenda × contrato), guarda o
  histórico de erros e continua sendo um arquivo fácil de copiar/espelhar.
  No GitHub Actions cada esfera tem seu cache de base
  (`robo-<esfera>-dados-`); a primeira rodada semeia do cache antigo
  `robo-dados-`, se ele ainda existir.
- **`dados/resumo-federal.json` / `resumo-estadual.json` /
  `resumo-municipal.json`** — a saída que o app/backend consome, um
  arquivo por robô, só com as seções da esfera (campo `esfera` no topo):
  fontes/status da esfera, pautas, parlamentares, `pautasVotacao` da
  esfera; o federal traz ainda votações, emendas agregadas por autor,
  a seção **`empresas`** (ranking quem-mais-recebe por contratos PNCP,
  emendas por favorecido e renúncias fiscais, cada bloco com período,
  fonte e data), licitações/contratos PNCP, renúncias e candidatos TSE;
  o municipal traz
  a seção **`observatorio`** (status honesto ok/erro/sem_fonte, contagens,
  agregados e por prefeitura, limitações); estadual/municipal trazem
  `statusPorUf`/`statusPorMunicipio` dos cadastros. **Cada item carrega
  fonte, URL e data da coleta.** Seção sem coleta vem vazia com aviso —
  nunca preenchida com exemplo disfarçado de dado.
- **`dados/pautas-federal.json` / `pautas-estadual.json` /
  `pautas-municipal.json`** — as pautas de votação da esfera, geradas das
  proposições/agendas oficiais (federal Câmara+Senado, estadual ALEP,
  municipal Maringá; Paiçandu vazio honesto com link), priorizadas por
  data de votação prevista da agenda oficial, com metadados de paginação
  (50/página) e volume/status/limitação. Pauta só de dado oficial
  coletado — nunca inventada.
- **`dados/resumo.json` e `dados/pautas.json` (legado)** — o completo das
  três esferas. Os workflows diários **não os geram mais**; o arquivo que
  estiver no repositório fica congelado na última geração e quem consome
  deve migrar para os arquivos por esfera. Rodando localmente sem filtro
  (`tudo`/`resumo`), o completo continua sendo gerado junto com os três
  por esfera, para compatibilidade.
- **`dados/receita/`** — a planilha oficial do demonstrativo, guardada com
  hash SHA-256 registrado na base (só robô federal).

## Importação para a API (endpoints admin existentes)

Cada robô importa a sua esfera nos endpoints admin do worker
(`coletores/importacao.py`; comando `python3 robo.py importar <esfera>`):

- **Federal/estadual/municipal** → `POST /api/admin/pautas` com
  `{pautas: [...]}`: `id_oficial`, `esfera`, `titulo`, `texto` (ementa),
  `fonte` (casa), `data_fonte` (coleta) e, quando houver, `tema`,
  `fonte_url` (https), `data_prevista` (agenda oficial) e `situacao`
  (só se a fonte deu um valor do enum do worker; senão o worker assume
  "aberta"). Estadual leva `uf`; municipal leva `uf` + `municipio`.
  Upsert por esfera+`id_oficial` — votos nunca são apagados.
- **Estadual/municipal** também → `POST /api/admin/dados` com
  `votos-estadual`/`votos-municipal`: bloco agregado com políticos,
  contagem/recentes, votações nominais ligadas à pauta e cobertura/janela.
  Leitura pública `GET /api/votos-politicos?esfera=...&uf=...` (municipal
  exige `municipio`) só devolve bloco da região pedida; outra região recebe
  vazio honesto. Sem migração nova: usa `dados_publicos` existente.
- **Pauta explicada:** o título importado é em linguagem comum; `texto`
  leva `EDP_EXPLICACAO_V1:` + JSON (o que é, como impacta, autor, situação,
  próximo passo, código oficial e ementa completa) e o worker separa na
  leitura. Resumo por regra a partir da ementa oficial, rotulado; ementa
  vaga diz que não detalha o impacto. Sem migração.
- **Municipal** também → `POST /api/admin/observatorio` com
  `{contratos: [...]}`: só **contratos** das prefeituras (licitação é
  valor estimado e fica só no `resumo-municipal.json`), com
  `chave_externa` (número de controle PNCP), `uf`, `municipio`, `orgao`,
  `unidade`, `categoria`, `area`, `fornecedor`, `objeto`, `valor`,
  `data_contrato`, `fonte`, `fonte_url`, `data_fonte`. Upsert por
  `chave_externa`. Leitura pública `GET /api/observatorio` aceita
  `area` (filtro) e `ordem` (`valor-desc` padrão, `valor-asc`,
  `data-desc`, `data-asc`) e devolve contagens/soma por área. A
  migração `cloudflare/migracao-observatorio-areas.sql` é **opcional**:
  sem ela o worker guarda a unidade junto do órgão e classifica na
  leitura; com ela, unidade/categoria/area ficam guardadas.

Regras: header `x-admin-secret` com `ADMIN_SECRET` vindo **só do secret
do GitHub** (`secrets.ADMIN_SECRET`; nenhum valor no código); base da API
em `EXERCITO_API_BASE_URL` (variável do GitHub, com padrão do projeto nos
workflows). Lotes de 100 (endpoint aceita 1–500); lote vazio não é
enviado; item sem campo obrigatório é pulado e contado, nunca completado
por chute; sem secret/base configurados, a importação avisa e não envia
nada — coleta e resumo não dependem dela. Sem a migração de pautas no
banco, `/api/admin/pautas` responde 503 e o workflow avisa.

## Agendamento

GitHub Actions, um workflow por esfera (ver tabela no topo): federal
6h00, estadual 6h20, municipal 6h40 de Brasília, mais `workflow_dispatch`
para rodar na mão. Cada um commita só `resumo-<esfera>.json` e
`pautas-<esfera>.json` (com rebase/retry se outro robô commitou no meio)
e depois importa a sua esfera. Ordem de publicação e troca do workflow
antigo: `PUBLICACAO-tres-robos.md`.

(Em dia de votação importante, rodar `python3 robo.py federal` de novo à
noite para pegar o voto nominal do dia.)

## Ficha limpa/suja: a regra

O robô **não calcula selo nenhum**. Do TSE ele guarda a situação oficial da
candidatura exatamente como publicada. "Ficha limpa" depende de decisão da
Justiça Eleitoral (Lei Complementar 64/1990) e só pode aparecer no app com a
fonte oficial consultada pessoa a pessoa, pelo **DivulgaCandContas**
(https://divulgacandcontas.tse.jus.br — situação do registro, bens e contas
de campanha). Enquanto não houver consulta registrada, o app mostra
"situação não consultada". Nunca selo chutado.

## Votos nominais estadual/municipal e linguagem simples (29/12/2026)

- **ALEP:** proposições pelo webservice oficial
  (`POST webservices.assembleia.pr.leg.br/api/public/proposicao/filtrar`,
  ano atual + anterior; teto `ALEP_PAUTAS_LIMITE`, padrão 500, mais a
  proposição exata de cada votação nominal). Voto nominal vem das
  planilhas oficiais de sessão em zip XLSX do Controle de Votações
  (`storage2.assembleia.pr.leg.br`); `ALEP_VOTACOES_ZIP_URLS` aceita URLs
  oficiais separadas por vírgula/ponto-e-vírgula/linha e só esse host
  HTTPS é aceito. Limite honesto: a página do Controle de Votações não
  expôs listagem/API de sessões na investigação de 29/12/2026 e a URL do
  zip tem trecho variável — o robô **não adivinha** URL de sessão nova;
  coleta a semente/configuradas e declara a janela. “NÃO VOTOU” é
  preservado e nunca vira falta. Presença/faltas e emendas estaduais por
  deputado não têm fonte estruturada confirmada: vazio honesto com link.
- **Maringá SAPL:** `registrovotacao` + `votoparlamentar` dão o voto de
  cada vereador; matéria/autoria/tipo ligam à pauta; filiação/partido dão
  o partido na data do voto mais recente coletado; presença vem de
  `sessaoplenariapresenca` (não constar não diz motivo/justificativa).
  Janelas: pautas em tramitação de 365 dias (`SAPL_PAUTAS_LIMITE`, padrão
  300) e votações de 180 dias (`SAPL_VOTACOES_DIAS`/`SAPL_VOTACOES_LIMITE`,
  padrão 60). Paiçandu segue sem fonte: vazio honesto, link oficial.
- **Linguagem simples:** `coletores/linguagem.py` traduz sigla/tipo e
  monta título comum, “o que é”, “como impacta você”, autor, situação e
  próximo passo só da ementa oficial. Sem opinião; impacto só quando a
  ementa sustenta, senão “a ementa oficial não detalha o impacto”.

## Limites honestos por fonte

- **Câmara/Senado:** coleta limitada às janelas descritas (proposições de
  60 dias, votos nominais das 5 votações mais novas, matérias até 1.000).
  Para histórico completo, aumentar as janelas/páginas nos coletores.
- **Transparência:** sem a chave, zero emenda — é o gargalo conhecido do
  lançamento. Com a chave, a coleta pagina; soma por autor no `resumo.json`
  é soma **do que já foi coletado** (rotulada assim), não o total do país.
- **PNCP:** licitações só da modalidade configurada (`PNCP_MODALIDADE`,
  padrão pregão eletrônico) e da janela de dias (`PNCP_DIAS`). A consulta de
  contratos é pesada na fonte e às vezes demora/falha; nesse caso vira aviso
  e as licitações entram normalmente. Desligar com `PNCP_CONTRATOS=0`.
- **Observatório (Maringá/Paiçandu):** só o que as prefeituras publicaram
  no PNCP (Lei 14.133/2021) na janela (`OBSERVATORIO_DIAS`, padrão 90,
  teto 365) e até o teto de páginas (`OBSERVATORIO_PAGINAS`, padrão
  5×50 por prefeitura/tipo); licitações só nas modalidades varridas
  (`OBSERVATORIO_MODALIDADES`, padrão pregão/dispensa/inexigibilidade).
  Valor de licitação é **estimado** e nunca soma com contrato. Zero no
  período **não** é gasto zero. TCE-PR: há download municipal por ano
  (todos os municípios, semanal) no Portal Informação para Todos
  (`pit.tce.pr.gov.br/Dados/DadosConsulta/Consolidado`), mas nenhuma API
  com filtro por município foi confirmada em 28/12/2026 — não coletado,
  nenhum endpoint inventado. Portais municipais de transparência:
  nenhuma API de contratos confirmada na mesma pesquisa; nada raspado.
- **Pautas das três esferas:** "todas" = tudo o que a agenda oficial +
  proposições em tramitação/recentes trouxeram dentro das janelas/tetos
  de cada coletor (Câmara 60 dias/`CAMARA_PROPOSICOES_PAGINAS` + agenda
  `CAMARA_AGENDA_DIAS`; Senado tramitando/`SENADO_MATERIAS_LIMITE` +
  agenda do mês atual e do próximo; ALEP sem agenda confirmada — data
  prevista só se a fonte mandar; Maringá SAPL
  `SAPL_PAGINAS_MATERIAS` + sessões/ordem do dia em melhor esforço;
  Paiçandu sem fonte aberta = vazio honesto com link oficial). Volume,
  status e limitação por esfera vão em `pautas-<esfera>.json`/`porEsfera` e os
  cortes de teto viram aviso na coleta.
- **Receita:** os valores são **estimativas oficiais** de imposto que o
  governo deixa de cobrar (projeção do PLOA), não dinheiro pago. A extração
  lê o quadro "Consolidação por Função Orçamentária"; se o formato mudar, o
  arquivo fica guardado e o robô avisa em vez de chutar número.
- **TSE:** arquivo por eleição (`TSE_ANO`); linhas que repetem o mesmo
  candidato ficam uma só na base. Situação da candidatura é a do arquivo na
  data da coleta — conferir no DivulgaCandContas antes de destacar alguém.

## O que foi testado de verdade (24/12/2026, neste ambiente)

Rodada real de `python3 robo.py tudo` às 09h25–09h26 (Brasília):

- **PNCP — respondeu:** 100 licitações + 10 contratos reais gravados com fonte/data.
- **Receita — respondeu:** demonstrativo PLOA 2026 baixado (487.784 bytes,
  guardado em `dados/receita/`) e totais por função extraídos do Quadro V —
  ex.: Agricultura R$ 91,6 bilhões estimados; total R$ 612,8 bilhões.
- **TSE — respondeu:** arquivo oficial `consulta_cand_2026.zip` baixado e
  indexado: 21.017 candidatos lidos (20.989 únicos na base).
- **Câmara e Senado — bloqueados aqui:** o ambiente de construção barra a
  conexão com esses domínios (`Tunnel connection failed: 403 Forbidden`,
  erro exato registrado no `status`). Os coletores estão prontos e testados
  offline; precisam da primeira rodada fora daqui para confirmar o formato
  ao vivo.
- **Portal da Transparência — sem chave:** a API responde (401 "Chave de API
  não informada" na sondagem), mas sem a chave gratuita nada é coletado,
  como manda a regra.
- **Observatório + pautas das três esferas (28/12/2026):** coletor novo
  e agenda/pauta de Câmara, Senado e SAPL de Maringá, testados só
  offline (fixtures). CNPJs das prefeituras e filtros do PNCP
  (`cnpjOrgao`/`cnpj`) e endpoints de agenda (Câmara `/eventos/{id}/pauta`,
  Senado `/plenario/agenda/mes/{AAAAMM}.json`) confirmados por pesquisa
  web em 28/12/2026; a primeira rodada real ainda precisa confirmar o
  formato ao vivo. `dados/resumo.json`/`dados/pautas.json` regenerados
  da base atual: Observatório `sem_fonte` (nunca coletou) e pautas
  zeradas com aviso por esfera — honesto, porque Câmara/Senado ainda não
  coletaram neste ambiente e ALEP/Maringá/Paiçandu nunca rodaram.
- **Três robôs por esfera (28/12/2026):** separação feita e testada
  offline; `resumo-federal/estadual/municipal.json` e
  `pautas-<esfera>.json` gerados da base atual (federal com PNCP/Receita/
  TSE já coletados; estadual/municipal zerados com aviso honesto, porque
  ALEP/Maringá/Observatório ainda não coletaram neste ambiente). Nada
  publicado; workflows e importação aguardam a subida
  (`PUBLICACAO-tres-robos.md`).
- **ALEP, Maringá e Paiçandu (28/12/2026):** coletores novos, testados só
  offline. A ALEP tem API de Dados Abertos oficial (envelope sucesso/valor),
  mas o caminho exato de listagem ainda precisa ser confirmado na página de
  documentação — o coletor tenta os caminhos prováveis e registra o erro com
  evidência se nenhum responder. Maringá usa SAPL (API REST padrão em
  `/api/`). Paiçandu não tem API/dado aberto legislativo localizado: registra
  `sem_fonte` e não inventa nada.

**Testado só offline** (fixtures rotuladas em `testes/fixtures/`, dado
inventado só para teste, nunca exibido como real): parsing de Câmara,
Senado, ALEP (envelope sucesso/valor), SAPL de Maringá, PNCP, emendas,
CSV do TSE (latin-1) e planilha da Receita; gravação na base;
comportamento quando a fonte falha (mantém o dado anterior e registra o
erro); fonte sem chave; fonte sem dado aberto (Paiçandu, `sem_fonte`);
geração do `resumo.json` com agregação de emendas e seções estadual/
municipal; Observatório (filtro por prefeitura/CNPJ e critério fraco
rotulado, agregados, vazio honesto, falha mantém anterior, zero no
período); pautas das três esferas (geração por esfera com agenda
oficial, priorização por data prevista, Paiçandu vazio honesto,
`pautas.json` escrito); e a separação em três robôs (fontes por esfera
sem mistura, UF/município cadastrado sem fonte = `sem_fonte`, resumo/
pautas próprios por esfera, falha de um coletor sem abortar os outros,
payload de importação admin por esfera e importação sem configuração/
sem itens sem chamar a API). **39 testes, todos passando**
(28/12/2026). Os três workflows foram conferidos como YAML (cron,
`workflow_dispatch`, secrets e arquivos por esfera); a primeira rodada
real no GitHub e a importação contra a API de produção ainda não foram
feitas — nada foi publicado nesta etapa.

## Estrutura

```
robo/
├── robo.py                  comandos: federal|estadual|municipal | tudo |
│                            <fonte> | status | resumo | pautas | importar
├── PUBLICACAO-tres-robos.md ordem de subida + apagar robo-diario.yml antigo
├── coletores/
│   ├── base.py              interface comum, HTTP, SQLite, regra "falhou, mantém"
│   ├── esferas.py           config dos 3 robôs: fontes, UFs, municípios
│   ├── camara.py  senado.py  alep.py  maringa.py  paicandu.py
│   ├── transparencia.py  pncp.py  observatorio.py  receita.py  tse.py
│   ├── pautas.py            pautas por esfera -> dados/pautas-<esfera>.json
│   ├── linguagem.py         pauta em linguagem simples (regra, sem opinião)
│   ├── votos_politicos.py   agregados de voto nominal estadual/municipal
│   ├── resumo.py            gera dados/resumo-<esfera>.json (+ pautas)
│   └── importacao.py        pautas/observatório -> endpoints admin da API
├── testes/                  testes offline + fixtures rotuladas
└── dados/                   robo.db, resumo-<esfera>.json,
                             pautas-<esfera>.json, receita/
                             (+ resumo.json/pautas.json legado, só local)
```
