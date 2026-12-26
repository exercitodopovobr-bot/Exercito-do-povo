# Ligar o Exército do Povo — passos 1, 2 e 3 (para a Sabrina clicar)

Preparado em 26/12/2026. **Nada aqui foi publicado ainda.** O app que está
no ar hoje é só a página (demonstração). Estes passos ligam o servidor de
cadastro/voto, o robô diário e a chave do Portal da Transparência.
Tudo gratuito. **Nunca mande senha, código ou chave no chat** — segredo
só se cola dentro do Cloudflare/GitHub, nos lugares indicados.

Ordem: primeiro subir os arquivos pro GitHub (passo 0), depois 1, 2 e 3.
Você clica nas contas; a parte técnica já está pronta nesta pasta.

---

## Passo 0 — Subir os arquivos para o repositório (GitHub)

Repositório: **exercitodopovobr-bot/Exercito-do-povo** (já criado).

A estrutura que o repositório precisa ter:

```
Exercito-do-povo/
├── app/                  (os arquivos do app)
├── robo/                 (robo.py, coletores/, dados/resumo.json)
├── cloudflare/           (worker.js, schema.sql, wrangler.toml)
└── .github/workflows/robo-diario.yml
```

Como subir pelo navegador (sem instalar nada):
1. No repositório, botão **Add file → Upload files**.
2. Arrastar as pastas `app/`, `robo/` e `cloudflare/` desta pasta do projeto.
3. O arquivo do robô diário está em `cloudflare/github/.github/workflows/robo-diario.yml`:
   ele precisa ir para `.github/workflows/robo-diario.yml` na raiz.
   Pelo navegador: **Add file → Create new file**, digitar o caminho
   `.github/workflows/robo-diario.yml` no nome e colar o conteúdo.
4. **Commit changes** (botão verde).

⚠️ Não subir: senhas, chaves, `robo.db` grande, nem arquivo com dado pessoal.
O código já foi revisado: não tem seu nome nem dado seu dentro.

## Passo 1 — Servidor de cadastro e voto (Cloudflare)

### 1a. Criar o banco de dados (D1)
1. Entrar no **Cloudflare** com o Google do projeto.
2. Menu **Storage & Databases → D1 SQL Database → Create Database**.
3. Nome: `exercito-do-povo`. Criar.
4. Abrir o banco criado → aba **Console**.
5. Colar o conteúdo inteiro do arquivo `cloudflare/schema.sql` e executar.
   Isso cria as tabelas (contas, códigos, sessões, pautas, votos, correções)
   e já coloca as 2 pautas reais.
6. Anotar o **Database ID** que aparece na tela do banco (vai no passo 1c).

### 1b. Ligar o Cloudflare ao GitHub (publicação automática)
1. No Cloudflare: **Workers & Pages → exercito-do-povo** (o que já está no ar)
   → **Settings → Build** (ou "Connect to Git", conforme a tela mostrar).
2. Conectar a conta do GitHub do projeto e escolher o repositório
   **Exercito-do-povo**.
   - Se a tela não deixar conectar no projeto que já existe, criar um novo
     Worker a partir do GitHub e depois trocar o nome — me chama que eu
     te guio tela por tela, sem pressa.
3. Configuração da publicação:
   - Arquivo principal do Worker: `cloudflare/worker.js`
   - Arquivos do app (assets): pasta `app/`
   - O arquivo `cloudflare/wrangler.toml` já traz isso pronto; só falta
     colar o **Database ID** do passo 1a onde está escrito
     `COLE-AQUI-O-ID-DO-D1` (editar pelo GitHub mesmo, no lápis do arquivo).

### 1c. Ligar o banco ao Worker
1. No Worker **exercito-do-povo → Settings → Bindings → Add binding → D1 database**.
2. Nome da variável (binding): `DB` — exatamente assim, maiúsculo.
3. Escolher o banco `exercito-do-povo`. Salvar.
4. Se os arquivos estáticos pedirem binding: nome `ASSETS`, pasta do app.
   (Na publicação pelo GitHub com o wrangler.toml, isso já vem pronto.)

### 1d. Cadastrar os segredos
No Worker → **Settings → Variables and Secrets → Add** (tipo **Secret**):

| Nome | O que colar |
|---|---|
| `EDP_SEGREDO` | um texto longo e aleatório, inventado por você (30+ letras/números). Guarde no seu cofre de senhas. Se trocar depois, códigos/sessões antigos param de valer. |
| `ADMIN_SECRET` | outro texto longo e aleatório, diferente do de cima. Serve para a confirmação manual de celular enquanto o WhatsApp do projeto não existe. Guarde no cofre. |
| `BREVO_API_KEY` | a chave do Brevo (passo 1e). Sem ela, o código de e-mail **não é enviado** e o app avisa a pessoa. |
| `BREVO_REMETENTE` | `exercitodopovobr@gmail.com` (pode ser variável comum, não secreta). |

### 1e. Brevo (envio do código por e-mail) — ainda falta criar
1. Criar conta gratuita em **brevo.com** com o e-mail do projeto.
2. Confirmar o e-mail de remetente que o Brevo pedir.
3. Em **SMTP & API → API Keys**, gerar uma chave e colar no segredo
   `BREVO_API_KEY` do passo 1d. Nunca mandar a chave no chat.
4. Plano gratuito: 300 e-mails/dia — sobra para o começo.

### 1f. Testar antes de divulgar
1. Abrir https://exercito-do-povo.exercitodopovobr.workers.dev
2. A faixa amarela de DEMONSTRAÇÃO deve virar verde **NO AR**.
3. Criar uma conta de teste sua, confirmar o e-mail com o código que chegar.
4. O celular ainda **não** confirma sozinho (falta o chip/WhatsApp do
   projeto — ver "O que ainda falta"). Para o seu teste, a confirmação
   manual usa o `ADMIN_SECRET`; me chama que eu te mostro como, sem você
   me passar o segredo.
5. Votar numa pauta e guardar o comprovante. Conferir o placar.

## Passo 2 — Robô diário no GitHub

1. Confirmar que `.github/workflows/robo-diario.yml` e a pasta `robo/`
   estão no repositório (passo 0).
2. No repositório: aba **Actions**. Se pedir para habilitar, habilitar.
3. Abrir **"Robô de dados (diário)" → Run workflow** para rodar a primeira
   vez na mão e ver o resultado.
4. Depois disso ele roda sozinho todo dia às **6h da manhã** (Brasília),
   busca as fontes oficiais e, se o `robo/dados/resumo.json` mudar,
   commita sozinho.
5. Se uma fonte falhar, o robô **mantém o dado anterior** e registra o
   erro no status — nunca inventa número.

Limite honesto: a base completa do robô (`robo.db`) fica guardada no cache
do GitHub entre rodadas; cache pode expirar se ficar muito tempo sem rodar.
O `resumo.json` commitado é a saída que vale. Câmara/Senado nunca rodaram
fora do ambiente de construção — a primeira rodada no GitHub é o teste real
dessas duas fontes.

## Passo 3 — Chave do Portal da Transparência (você clica)

É a chave que libera as **emendas parlamentares** no robô. Gratuita.

1. Entrar em **https://portaldatransparencia.gov.br/api-de-dados/cadastrar-email**
2. Cadastrar com o e-mail do projeto (**exercitodopovobr@gmail.com**),
   seguindo o que a página pedir (pode pedir login gov.br — é o seu,
   pessoal, só para emitir a chave; a chave fica ligada ao seu CPF por
   dentro, ponto para a revisão jurídica).
3. Confirmar pelo link que chega no e-mail do projeto.
4. A chave chega por e-mail. **Não mandar no chat, não salvar em arquivo.**
5. Guardar direto no GitHub: repositório → **Settings → Secrets and
   variables → Actions → New repository secret**:
   - Nome: `PORTAL_TRANSPARENCIA_API_KEY`
   - Valor: colar a chave que chegou.
6. Rodar o robô de novo (Actions → Run workflow) e conferir se as emendas
   entraram no `resumo.json`.

Sem a chave, o robô roda igual — só não coleta emenda, e diz isso no status.

---

## O que ainda falta (honesto)

- **Chip + WhatsApp do projeto**: sem ele, a confirmação de celular não é
  automática. O voto continua bloqueado sem celular verificado — a regra
  não foi afrouxada. Por enquanto existe só a confirmação manual protegida
  pelo `ADMIN_SECRET` (para teste e casos pontuais, não para o público).
  O fluxo desenhado é o invertido: a pessoa manda mensagem para o WhatsApp
  oficial do projeto e isso prova o número, sem custo de SMS.
- **Brevo**: conta ainda não criada (passo 1e). Sem ela, código de e-mail
  não sai.
- **Separar o @exercitopovo** das suas contas pessoais antes de divulgar
  (você planejou fazer pelo notebook).
- **Revisão jurídica** dos textos (privacidade/termos/metodologia) antes
  da abertura pública.
- **Pautas novas**: hoje o banco nasce com as 2 pautas reais de 24/12/2026.
  Pauta nova entra por atualização no banco — o robô traz as proposições,
  mas quem escolhe e traduz a pauta ainda é gente.

## Regras que o servidor já faz valer

1 CPF = 1 e-mail = 1 celular = 1 conta · só vota com e-mail **e** celular
verificados · trocou canal, revalida antes de votar · revalidação a cada
6 meses · voto secreto separado da identidade, com comprovante · CPF só
em hash · sem senha, acesso por código de 6 dígitos válido por 15 minutos,
com limite de tentativas · nenhum dado pessoal em log · canal de correção
aberto. Testado localmente: 25 testes passando (ver `testes/teste-worker.mjs`).
