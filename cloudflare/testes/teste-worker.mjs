// Testes locais do Worker com mock de D1 (sem rede, sem dado real).
// Rodar: node testes/teste-worker.mjs
import worker from "../worker.js";

// ---- Mock de D1: entende só as consultas que o worker.js faz ----
function mockDB() {
  const t = { usuarios: [], codigos: [], sessoes: [], pautas: [
      { id: "ia", esfera: "MEU PAÍS", titulo: "IA", texto: "x", fonte: "f",
        data_fonte: "2026-12-24", prazo: "fev/2027", ativa: 1, criado_em: "2026-12-24" }],
    participacoes: [], votos: [], correcoes: [] };
  let seq = { usuarios: 0, codigos: 0, votos: 0, correcoes: 0 };
  const unicoErro = () => { throw new Error("UNIQUE constraint failed"); };

  function executar(sql, b) {
    sql = sql.replace(/\s+/g, " ").trim();
    const S = (re) => sql.match(re);
    let m;
    if (S(/^INSERT INTO usuarios/)) {
      if (t.usuarios.some(u => u.cpf_hash === b[0] || u.email === b[2] || u.celular === b[3])) unicoErro();
      const u = { id: ++seq.usuarios, cpf_hash: b[0], cpf_mascarado: b[1], email: b[2],
        celular: b[3], email_verificado_em: null, celular_verificado_em: null, criado_em: b[4] };
      t.usuarios.push(u); return { meta: { last_row_id: u.id } };
    }
    if (S(/^SELECT \* FROM usuarios WHERE id=\?/)) return t.usuarios.find(u => u.id === b[0]) || null;
    if (S(/^SELECT \* FROM usuarios WHERE email=\?/)) return t.usuarios.find(u => u.email === b[0]) || null;
    if (S(/^SELECT \* FROM usuarios WHERE celular=\?/)) return t.usuarios.find(u => u.celular === b[0]) || null;
    if (m = S(/^UPDATE usuarios SET (email|celular)=\?, \1_verificado_em=NULL WHERE id=\?/)) {
      if (t.usuarios.some(u => u.id !== b[1] && u[m[1]] === b[0])) unicoErro();
      const u = t.usuarios.find(u => u.id === b[1]); u[m[1]] = b[0]; u[m[1] + "_verificado_em"] = null;
      return { meta: {} };
    }
    if (m = S(/^UPDATE usuarios SET (email|celular)_verificado_em=\? WHERE id=\?/)) {
      t.usuarios.find(u => u.id === b[1])[m[1] + "_verificado_em"] = b[0]; return { meta: {} };
    }
    if (S(/^INSERT INTO codigos/)) {
      const c = { id: ++seq.codigos, usuario_id: b[0], finalidade: b[1], canal: b[2],
        codigo_hash: b[3], expira_em: b[4], tentativas: 0, usado_em: null, criado_em: b[5] };
      t.codigos.push(c); return { meta: { last_row_id: c.id } };
    }
    if (S(/^UPDATE codigos SET usado_em=\? WHERE usuario_id/)) {
      t.codigos.filter(c => c.usuario_id === b[1] && c.finalidade === b[2] && !c.usado_em)
        .forEach(c => c.usado_em = b[0]); return { meta: {} };
    }
    if (S(/^UPDATE codigos SET usado_em=\? WHERE id=\?/)) {
      t.codigos.find(c => c.id === b[1]).usado_em = b[0]; return { meta: {} };
    }
    if (S(/^UPDATE codigos SET tentativas=tentativas\+1/)) {
      t.codigos.find(c => c.id === b[0]).tentativas++; return { meta: {} };
    }
    if (S(/^SELECT criado_em FROM codigos/)) {
      const cs = t.codigos.filter(c => c.usuario_id === b[0] && c.finalidade === b[1]);
      return cs.length ? { criado_em: cs[cs.length - 1].criado_em } : null;
    }
    if (S(/^SELECT \* FROM codigos/)) {
      const cs = t.codigos.filter(c => c.usuario_id === b[0] && c.finalidade === b[1] && !c.usado_em);
      return cs.length ? cs[cs.length - 1] : null;
    }
    if (S(/^INSERT INTO sessoes/)) {
      t.sessoes.push({ token_hash: b[0], usuario_id: b[1], expira_em: b[2], criado_em: b[3] });
      return { meta: {} };
    }
    if (S(/^DELETE FROM sessoes/)) {
      t.sessoes = t.sessoes.filter(s => s.token_hash !== b[0]); return { meta: {} };
    }
    if (S(/^SELECT u\.\*, s\.expira_em/)) {
      const s = t.sessoes.find(s => s.token_hash === b[0]); if (!s) return null;
      const u = t.usuarios.find(u => u.id === s.usuario_id);
      return u ? { ...u, sessao_expira: s.expira_em } : null;
    }
    if (S(/^SELECT \* FROM pautas WHERE ativa=1/)) return { results: t.pautas.filter(p => p.ativa) };
    if (S(/^SELECT 1 AS x FROM pautas/))
      return t.pautas.some(p => p.id === b[0] && p.ativa) ? { x: 1 } : null;
    if (S(/^SELECT escolha, COUNT\(\*\) AS n FROM votos/)) {
      const r = {};
      t.votos.filter(v => v.pauta_id === b[0]).forEach(v => r[v.escolha] = (r[v.escolha] || 0) + 1);
      return { results: Object.entries(r).map(([escolha, n]) => ({ escolha, n })) };
    }
    if (S(/^SELECT 1 AS x FROM participacoes/))
      return t.participacoes.some(p => p.usuario_id === b[0] && p.pauta_id === b[1]) ? { x: 1 } : null;
    if (S(/^INSERT INTO participacoes/)) {
      if (t.participacoes.some(p => p.usuario_id === b[0] && p.pauta_id === b[1])) unicoErro();
      t.participacoes.push({ usuario_id: b[0], pauta_id: b[1], criado_em: b[2] }); return { meta: {} };
    }
    if (S(/^INSERT INTO votos/)) {
      if (t.votos.some(v => v.comprovante_hash === b[2])) unicoErro();
      t.votos.push({ id: ++seq.votos, pauta_id: b[0], escolha: b[1],
        comprovante_hash: b[2], criado_em: b[3] }); return { meta: {} };
    }
    if (S(/^SELECT v\.escolha/)) {
      const v = t.votos.find(v => v.comprovante_hash === b[0]); if (!v) return null;
      const p = t.pautas.find(p => p.id === v.pauta_id);
      return { escolha: v.escolha, criado_em: v.criado_em, titulo: p.titulo };
    }
    if (S(/^INSERT INTO correcoes/)) {
      t.correcoes.push({ id: ++seq.correcoes, onde: b[0], texto: b[1], contato: b[2], criado_em: b[3] });
      return { meta: {} };
    }
    throw new Error("mock não conhece a consulta: " + sql);
  }
  const stmt = (sql, b = []) => ({
    bind: (...nb) => stmt(sql, nb),
    first: async () => executar(sql, b),
    all: async () => executar(sql, b),
    run: async () => executar(sql, b),
    _run: () => executar(sql, b)
  });
  return { _t: t,
    prepare: sql => stmt(sql),
    batch: async stmts => { // transação: se um falhar, desfaz tudo
      const copia = JSON.parse(JSON.stringify(t));
      try { return stmts.map(s => s._run()); }
      catch (e) { Object.assign(t, copia); throw e; }
    } };
}

// ---- ambiente de teste: captura o código que iria por e-mail (Brevo) ----
let ultimoCodigoEmail = null;
globalThis.fetch = async (url, opts) => { // só o Brevo é chamado pelo worker
  const corpo = JSON.parse(opts.body);
  ultimoCodigoEmail = (corpo.textContent.match(/código é (\d{6})/) || [])[1];
  return { ok: true, status: 201 };
};
const env = { DB: mockDB(), EDP_SEGREDO: "segredo-de-teste",
  BREVO_API_KEY: "chave-de-teste", BREVO_REMETENTE: "teste@exemplo.com",
  ADMIN_SECRET: "admin-de-teste",
  ASSETS: { fetch: async () => new Response("app estático") } };

async function chamar(metodo, caminho, corpo, token, extras = {}) {
  const r = await worker.fetch(new Request("http://local" + caminho, {
    method: metodo,
    headers: { "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}), ...extras },
    body: corpo ? JSON.stringify(corpo) : undefined }), env);
  let dados = {}; try { dados = await r.json(); } catch {}
  return [r.status, dados];
}
let passou = 0, falhou = 0;
function ok(nome, cond) { cond ? passou++ : falhou++; console.log((cond ? "✓ " : "✗ FALHOU ") + nome); }

// CPF fictício válido só para teste (dígitos verificadores conferem)
const CPF = "529.982.247-25";
let [s, r] = await chamar("GET", "/api/saude");
ok("saúde responde", s === 200 && r.ok);

[s, r] = await chamar("POST", "/api/cadastro", { cpf: "111.111.111-11", email: "a@b.com", celular: "44999990000" });
ok("CPF inválido barrado", s === 400 && r.codigo === "cpf_invalido");

[s, r] = await chamar("POST", "/api/cadastro", { cpf: CPF, email: "pessoa@exemplo.com", celular: "(44) 99999-0000" });
ok("cadastro criado com token", s === 201 && !!r.token);
ok("nasce sem poder votar", r.usuario.pode_votar === false);
const token = r.token, codigoEmail = ultimoCodigoEmail;
ok("código de e-mail gerado p/ envio", /^\d{6}$/.test(codigoEmail || ""));

[s, r] = await chamar("POST", "/api/cadastro", { cpf: CPF, email: "outra@exemplo.com", celular: "44988880000" });
ok("duplicado (CPF) bloqueado sem revelar campo", s === 409 && r.codigo === "ja_tem_conta"
  && !/cpf|e-mail|celular já/i.test(r.erro.replace("entre com o código pelo e-mail ou celular", "")));
[s, r] = await chamar("POST", "/api/cadastro", { cpf: "390.533.447-05", email: "pessoa@exemplo.com", celular: "44988880000" });
ok("duplicado (e-mail) mesma mensagem genérica", s === 409 && r.codigo === "ja_tem_conta");

[s, r] = await chamar("POST", "/api/votar", { pauta_id: "ia", escolha: "favor" }, token);
ok("voto bloqueado sem os dois canais", s === 403 && r.codigo === "nao_verificado");

[s, r] = await chamar("POST", "/api/verificar", { canal: "email", codigo: "000000" }, token);
ok("código errado barrado", s === 400 && r.codigo === "codigo_errado");
[s, r] = await chamar("POST", "/api/verificar", { canal: "email", codigo: codigoEmail }, token);
ok("e-mail verificado", s === 200 && r.usuario.email_verificado && !r.usuario.pode_votar);

[s, r] = await chamar("POST", "/api/votar", { pauta_id: "ia", escolha: "favor" }, token);
ok("voto ainda bloqueado só com e-mail", s === 403);

[s, r] = await chamar("POST", "/api/admin/confirmar-celular", { identificador: "pessoa@exemplo.com" });
ok("admin sem segredo barrado", s === 403);
[s, r] = await chamar("POST", "/api/admin/confirmar-celular",
  { identificador: "pessoa@exemplo.com" }, null, { "x-admin-secret": "admin-de-teste" });
ok("celular confirmado via admin (ponte temporária)", s === 200 && r.usuario.pode_votar);

[s, r] = await chamar("POST", "/api/votar", { pauta_id: "ia", escolha: "favor" }, token);
ok("voto registrado com comprovante", s === 201 && /^EDP-/.test(r.comprovante) && r.placar.total === 1);
const comprovante = r.comprovante;

[s, r] = await chamar("POST", "/api/votar", { pauta_id: "ia", escolha: "contra" }, token);
ok("voto duplicado na mesma pauta bloqueado", s === 409 && r.codigo === "ja_votou");

[s, r] = await chamar("GET", "/api/pautas/ia/placar");
ok("placar público sem identidade", s === 200 && r.favor === 1 && r.contra === 0
  && !JSON.stringify(r).includes("pessoa@exemplo.com"));
ok("voto guardado sem ligação com pessoa",
  env.DB._t.votos.length === 1 && !("usuario_id" in env.DB._t.votos[0])
  && env.DB._t.participacoes.length === 1 && !("escolha" in env.DB._t.participacoes[0]));

[s, r] = await chamar("GET", "/api/comprovante/" + comprovante);
ok("comprovante confere sem dizer quem votou", s === 200 && r.conferido && r.escolha === "favor");

// troca de e-mail trava o voto até revalidar
[s, r] = await chamar("POST", "/api/trocar", { canal: "email", novo_valor: "nova@exemplo.com" }, token);
ok("troca de e-mail desverifica o canal", s === 200 && !r.usuario.email_verificado && !r.usuario.pode_votar);
[s, r] = await chamar("POST", "/api/votar", { pauta_id: "ia", escolha: "favor" }, token);
ok("voto bloqueado após troca, até revalidar", s === 403);
[s, r] = await chamar("POST", "/api/verificar", { canal: "email", codigo: ultimoCodigoEmail }, token);
ok("revalida novo e-mail e volta a poder votar", s === 200 && r.usuario.pode_votar);

// login por código, correção e estático
[s, r] = await chamar("POST", "/api/login/solicitar", { identificador: "nova@exemplo.com" });
ok("login solicitar responde genérico", s === 200);
[s, r] = await chamar("POST", "/api/login", { identificador: "nova@exemplo.com", codigo: ultimoCodigoEmail });
ok("login por código funciona", s === 200 && !!r.token);
[s, r] = await chamar("POST", "/api/correcao", { onde: "pauta ia", texto: "conferir fonte" });
ok("correção recebida sem conta", s === 201);
const respEstatico = await worker.fetch(new Request("http://local/"), env);
ok("fora de /api delega aos assets", (await respEstatico.text()) === "app estático");

console.log(`\n${passou} passaram, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
