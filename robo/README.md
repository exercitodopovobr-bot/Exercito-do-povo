# Robô de dados — Exército do Povo

Este robô busca os dados do app **direto nas fontes oficiais** e guarda tudo
com **fonte, link consultado e data/hora da coleta**. Ele não opina, não
acusa e não inventa: se uma fonte falhar, ele registra o erro e **mantém o
dado anterior** (com a data dele). Alerta no app é sempre "sinal para olhar",
com link da fonte — nunca acusação.

Custo: **R$ 0**. Python 3.12 só com biblioteca padrão (nada para instalar),
roda em qualquer computador ou servidor gratuito. Nenhum nome pessoal no código.

## Como rodar

```bash
cd robo
python3 robo.py tudo            # todas as fontes + gera dados/resumo.json
python3 robo.py camara          # uma fonte só: camara, senado, transparencia,
                                # pncp, receita, tse
python3 robo.py status          # última coleta, quantos registros, erros
python3 robo.py resumo          # regenera dados/resumo.json a partir da base
python3 -m unittest discover -s testes -v   # testes offline (fixtures rotuladas)
```

Código de saída: `0` = tudo certo (ou só faltando a chave); `1` = alguma
fonte falhou — o erro fica no `status` e o dado anterior continua na base.

## O que cada coletor busca

| Fonte | O que busca | De onde (oficial) | Frequência sugerida | Chave? |
|---|---|---|---|---|
| **Câmara** | Proposições recentes (pautas), votações recentes com votos nominais das 5 mais novas, deputados em exercício | `dadosabertos.camara.leg.br/api/v2` | Diária (em dia de sessão, pode rodar de hora em hora) | Não |
| **Senado** | Matérias em tramitação, votações do Plenário (60 dias), senadores em exercício | `legis.senado.leg.br/dadosabertos` | Diária | Não |
| **Portal da Transparência (CGU)** | Emendas parlamentares do ano (autor, localidade, função, empenhado/liquidado/pago) e contratos federais recentes | `api.portaldatransparencia.gov.br/api-de-dados` | Diária | **Sim, gratuita** (abaixo) |
| **PNCP** | Licitações publicadas nos últimos 3 dias (pregão eletrônico) e contratos recentes | `pncp.gov.br/api/consulta` | Diária | Não |
| **Receita Federal** | Demonstrativo de Gastos Tributários (renúncia fiscal): baixa a planilha mais recente e extrai os totais por função orçamentária | `gov.br/receitafederal` (página do DGT/PLOA) | Mensal basta (é anual) | Não |
| **TSE** | Candidatos da eleição: nome, cargo, UF, partido e a situação oficial da candidatura | `dadosabertos.tse.jus.br` / arquivo `consulta_cand_<ano>.zip` | Semanal em ano eleitoral; mensal fora dele | Não |

## A chave do Portal da Transparência (grátis)

A API de emendas exige uma chave pessoal gratuita. Sem ela, o coletor
**não coleta nada dessa fonte** e explica o que falta — nenhum número é inventado.

Passo a passo para a dona do projeto (2 minutos, com o e-mail do projeto):

1. Entrar em **https://portaldatransparencia.gov.br/api-de-dados**
2. Cadastrar o e-mail do projeto e confirmar pelo link que chega na caixa de entrada.
3. A chave chega por e-mail. Guardar como segredo: não postar, não salvar em arquivo do projeto.
4. Rodar o robô com a chave na variável de ambiente:

```bash
TRANSPARENCIA_API_KEY="a-chave-que-chegou" python3 robo.py transparencia
```

Ajustes opcionais: `TRANSPARENCIA_ANO` (ano das emendas) e
`TRANSPARENCIA_PAGINAS` (a API pagina de 15 em 15; padrão 5 páginas —
aumentar para varrer o ano inteiro). Ao ativar a chave, conferir os
parâmetros de contratos na documentação oficial da API.

## Onde os dados ficam

- **`dados/robo.db`** — base local em SQLite (um arquivo só): tabela
  `registros` (fonte, tipo, chave, dados como vieram, URL, data da coleta) e
  tabela `coletas` (histórico de cada rodada, com status e erro exato).
  Escolha: SQLite permite cruzar fontes (emenda × contrato), guarda o
  histórico de erros e continua sendo um arquivo fácil de copiar/espelhar.
- **`dados/resumo.json`** — a saída que o app/backend consome: pautas,
  votações, emendas agregadas por autor, licitações/contratos recentes,
  renúncias por função e contagens de candidatos. **Cada item carrega fonte,
  URL e data da coleta.** Seção sem coleta vem vazia com aviso — nunca
  preenchida com exemplo disfarçado de dado.
- **`dados/receita/`** — a planilha oficial do demonstrativo, guardada com
  hash SHA-256 registrado na base.

## Agendamento (só documentado — nenhum cron foi criado)

Quando houver servidor, um cron diário às 6h basta para o lançamento:

```cron
0 6 * * * cd /caminho/para/robo && TRANSPARENCIA_API_KEY="..." python3 robo.py tudo >> dados/robo.log 2>&1
```

(Em dia de votação importante, rodar `python3 robo.py camara` de novo à noite
para pegar o voto nominal do dia.)

## Ficha limpa/suja: a regra

O robô **não calcula selo nenhum**. Do TSE ele guarda a situação oficial da
candidatura exatamente como publicada. "Ficha limpa" depende de decisão da
Justiça Eleitoral (Lei Complementar 64/1990) e só pode aparecer no app com a
fonte oficial consultada pessoa a pessoa, pelo **DivulgaCandContas**
(https://divulgacandcontas.tse.jus.br — situação do registro, bens e contas
de campanha). Enquanto não houver consulta registrada, o app mostra
"situação não consultada". Nunca selo chutado.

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

**Testado só offline** (fixtures rotuladas em `testes/fixtures/`, dado
inventado só para teste, nunca exibido como real): parsing de Câmara,
Senado, PNCP, emendas, CSV do TSE (latin-1) e planilha da Receita;
gravação na base; comportamento quando a fonte falha (mantém o dado
anterior e registra o erro); fonte sem chave; geração do `resumo.json`
com agregação de emendas. **13 testes, todos passando.**

## Estrutura

```
robo/
├── robo.py                  comandos: tudo | <fonte> | status | resumo
├── coletores/
│   ├── base.py              interface comum, HTTP, SQLite, regra "falhou, mantém"
│   ├── camara.py  senado.py  transparencia.py  pncp.py  receita.py  tse.py
│   └── resumo.py            gera dados/resumo.json para o app
├── testes/                  testes offline + fixtures rotuladas
└── dados/                   robo.db, resumo.json, receita/ (gerados ao rodar)
```
