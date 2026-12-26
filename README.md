# Exército do Povo — versão de lançamento

**Você vota. Ele vota. Você compara.**

App cívico de código aberto: o povo vota nas pautas antes do Congresso
e depois confere, um por um, como cada político votou. Só dado oficial
com fonte e data, em linguagem de povo. Nunca acusação, nunca anúncio
de político, nunca venda de dado.

Esta pasta é a **versão pronta para lançar** (24/12/2026). Nada aqui
foi publicado: o lançamento depende dos passos da dona do projeto em
`guia-de-lancamento.md`.

## O que tem aqui

| Pasta/arquivo | O que é |
|---|---|
| `app/` | O app (PWA instalável). Ligado ao backend quando ele está no ar; sem backend, roda em **modo demonstração rotulado**, sem coletar nada. `index.html` autossuficiente gerado por `build.py` a partir de `styles.css`/`app.js`. |
| `backend/` | Servidor Python puro (zero dependências): cadastro 1 CPF = 1 e-mail = 1 celular, verificação por código, voto secreto separado da identidade, placar do povo, troca que trava, revalidação de 6 meses, canal de correção. Serve o app e a API no mesmo endereço. |
| `robo/` | Robô de dados: coletores das fontes oficiais (Câmara, Senado, Portal da Transparência, PNCP, Receita, TSE) gravando com fonte e data; gera `dados/resumo.json` para o app. |
| `guia-de-lancamento.md` | Ordem segura de lançamento: hospedagem gratuita, domínio, separar o Instagram do projeto, chave do Portal da Transparência, envio de códigos, revisão jurídica, custos futuros, checklist. |
| `textos-legais-rascunho.md` | Privacidade, termos, metodologia e resposta a reclamação — rascunhos em linguagem de povo para revisão jurídica. |
| `posts-anti-golpe-instagram.md` | Textos prontos do @exercitopovo contra imitação/golpe. Nada publicado. |
| `LICENSE` | AGPL-3.0: código aberto, impossível de fechar. |

## Como testar local (1 minuto)

```bash
cd backend && python3 servidor.py
# abrir http://127.0.0.1:8000 — banner verde "NO AR" = backend ligado
```

Sem servidor, abrir `app/index.html` direto: o app abre em modo
demonstração rotulado, clicável, sem coletar dado nenhum.

Testes: `backend/testes.py` (45 verificações), `robo/testes/`
(13 testes offline) e os testes de clique do app registrados no
documento de decisões do projeto.

## Regras do projeto (não negociáveis)

1. **1 CPF = 1 e-mail = 1 celular.** Só vota com os dois verificados.
2. Trocou telefone ou e-mail, valida o novo antes de votar de novo.
   Revalidação a cada 6 meses.
3. **Voto secreto**: identidade prova que pode votar; o voto fica sem
   ligação com a pessoa, com comprovante para conferir.
4. Só espelho de dado oficial, com fonte e data. Nunca acusação.
5. Custo R$ 0 no início (PWA fora das lojas). Loja só quando a doação
   pagar. Nunca anúncio de político, nunca venda de dado.
6. A dona do projeto não é o rosto: nenhum nome pessoal no app.
7. Educação anti-golpe é post no Instagram, não tela do app.
