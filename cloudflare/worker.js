// Exército do Povo — Worker (Cloudflare) sem dependências.
// Serve /api/* (mesmo contrato do backend/servidor.py, que o app/app.js
// já espera) e delega o resto aos arquivos estáticos (binding ASSETS).
// Banco: D1 (binding DB). Segredos: EDP_SEGREDO, BREVO_API_KEY,
// BREVO_REMETENTE, ADMIN_SECRET. Nenhum dado pessoal em log; código de
// verificação nunca é exposto em produção.

const CODIGO_MIN = 15, CODIGO_TENTATIVAS = 5, ESPERA_REENVIO_S = 60;
const SESSAO_DIAS = 30, REVALIDACAO_DIAS = 180;

const agora = () => new Date();
const iso = d => d.toISOString();
const soDigitos = t => String(t || "").replace(/\D/g, "");

function cpfValido(cpf) {
  const d = soDigitos(cpf);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  for (const pos of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < pos; i++) soma += Number(d[i]) * (pos + 1 - i);
    let resto = (soma * 10) % 11; if (resto === 10) resto = 0;
    if (resto !== Number(d[pos])) return false;
  }
  return true;
}
function emailNorm(e) {
  e = String(e || "").trim().toLowerCase();
  return e.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(e) ? e : null;
}
function celularNorm(c) {
  let d = soDigitos(c);
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) d = d.slice(2);
  if (d.length !== 11) return null;
  const ddd = Number(d.slice(0, 2));
  if (ddd < 11 || ddd > 99 || d[2] !== "9") return null;
  return "+55" + d;
}

async function hashSeguro(env, ...partes) {
  const segredo = env.EDP_SEGREDO || "segredo-local-de-desenvolvimento";
  const chave = await crypto.subtle.importKey("raw",
    new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", chave,
    new TextEncoder().encode(partes.map(String).join("\x1f")));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, "0")).join("");
}
function igualSeguro(a, b) {
  if (a.length !== b.length) return false;
  let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}
function aleatorio(n) {
  const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n;
}
function tokenAleatorio() {
  const a = new Uint8Array(32); crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

class ErroApi extends Error {
  constructor(status, mensagem, codigo = "erro") { super(mensagem); this.status = status; this.codigo = codigo; }
}
const responder = (status, corpo) => new Response(JSON.stringify(corpo), {
  status, headers: { "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
const erro = e => responder(e.status, { erro: e.message, codigo: e.codigo });

// Limite simples por IP (memória do Worker; suficiente para o começo)
const hits = new Map();
function permitir(ip) {
  const t = Date.now(), fila = (hits.get(ip) || []).filter(x => x > t - 60000);
  if (fila.length >= 300) return false;
  fila.push(t); hits.set(ip, fila); return true;
}

async function enviarEmail(env, destino, codigo) {
  // Sem BREVO_API_KEY: não envia e NÃO expõe o código (só registra a falta).
  // Modo dev local (EDP_MODO_DEV=1, nunca em produção): loga para teste.
  if (!env.BREVO_API_KEY) {
    if (env.EDP_MODO_DEV === "1") console.log("[dev] código de verificação gerado (não enviado)");
    return false;
  }
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", "api-key": env.BREVO_API_KEY },
    body: JSON.stringify({
      sender: { email: env.BREVO_REMETENTE || "exercitodopovobr@gmail.com", name: "Exército do Povo" },
      to: [{ email: destino }],
      subject: "Seu código do Exército do Povo",
      textContent: `Exército do Povo: seu código é ${codigo}. Ele vale por ${CODIGO_MIN} minutos. Não passe esse código para ninguém.\n\nSe você não pediu esse código, ignore esta mensagem.`
    }) });
  if (!r.ok) throw new Error("brevo_" + r.status);
  return true;
}

// Regra desta etapa (decisão de 26/12/2026): sem validação de celular
// nem WhatsApp por enquanto. A trava é a unicidade — CPF, e-mail e
// celular não se repetem (schema) — e a confirmação para votar é só
// pelo e-mail, com revalidação a cada 6 meses. Celular segue obrigatório
// e único no cadastro, mas não bloqueia o voto nesta fase. Quando o
// WhatsApp do projeto existir, a confirmação de celular volta a valer.
function situacaoVoto(u) {
  if (!u.email_verificado_em)
    return [false, "Para votar, confirme seu e-mail com o código que a gente manda.", "nao_verificado"];
  const limite = Date.now() - REVALIDACAO_DIAS * 864e5;
  if (Date.parse(u.email_verificado_em) < limite) return [false,
    "Faz mais de 6 meses da sua última confirmação. Confirme seu e-mail de novo para voltar a votar.",
    "revalidacao_vencida"];
  return [true, "", ""];
}
function dadosUsuario(u) {
  const [pode, motivo] = situacaoVoto(u);
  return { cpf_mascarado: u.cpf_mascarado, email: u.email, celular: u.celular,
    email_verificado: !!u.email_verificado_em, celular_verificado: !!u.celular_verificado_em,
    pode_votar: pode, motivo_nao_votar: motivo || null };
}

const q1 = (env, sql, ...b) => env.DB.prepare(sql).bind(...b).first();
const qAll = async (env, sql, ...b) => (await env.DB.prepare(sql).bind(...b).all()).results;
const run = (env, sql, ...b) => env.DB.prepare(sql).bind(...b).run();
const buscarUsuario = (env, id) => q1(env, "SELECT * FROM usuarios WHERE id=?", id);

async function criarCodigo(env, usuario, finalidade, canal, destino, respeitarEspera = true) {
  if (respeitarEspera) {
    const ult = await q1(env,
      "SELECT criado_em FROM codigos WHERE usuario_id=? AND finalidade=? ORDER BY id DESC LIMIT 1",
      usuario.id, finalidade);
    if (ult) {
      const espera = ESPERA_REENVIO_S - (Date.now() - Date.parse(ult.criado_em)) / 1000;
      if (espera > 0) throw new ErroApi(429,
        espera >= 1 ? `Espere ${Math.floor(espera)} segundos para pedir outro código.`
                    : "Espere um pouquinho para pedir outro código.", "espera_reenvio");
    }
  }
  const codigo = String(aleatorio(1000000)).padStart(6, "0");
  await run(env, "UPDATE codigos SET usado_em=? WHERE usuario_id=? AND finalidade=? AND usado_em IS NULL",
    iso(agora()), usuario.id, finalidade);
  await run(env,
    "INSERT INTO codigos (usuario_id, finalidade, canal, codigo_hash, expira_em, criado_em) VALUES (?,?,?,?,?,?)",
    usuario.id, finalidade, canal,
    await hashSeguro(env, "codigo", usuario.id, finalidade, codigo),
    iso(new Date(Date.now() + CODIGO_MIN * 60000)), iso(agora()));
  if (canal === "email") return enviarEmail(env, destino, codigo);
  // Celular: nesta etapa não há validação de celular nem WhatsApp.
  // Código fica criado, mas nada é enviado; celular é obrigatório e
  // único no cadastro, mas não bloqueia o voto. A estrutura
  // (celular_verificado_em + /api/admin/confirmar-celular) fica pronta
  // para quando o WhatsApp do projeto existir.
  return false;
}

async function conferirCodigo(env, usuario, finalidade, digitado) {
  const linha = await q1(env,
    "SELECT * FROM codigos WHERE usuario_id=? AND finalidade=? AND usado_em IS NULL ORDER BY id DESC LIMIT 1",
    usuario.id, finalidade);
  if (!linha) throw new ErroApi(400, "Nenhum código esperando. Peça um código novo.", "sem_codigo");
  if (linha.tentativas >= CODIGO_TENTATIVAS)
    throw new ErroApi(429, "Você tentou muitas vezes. Peça um código novo.", "muitas_tentativas");
  if (Date.now() > Date.parse(linha.expira_em))
    throw new ErroApi(400, "Esse código venceu. Peça um código novo.", "codigo_vencido");
  const esperado = await hashSeguro(env, "codigo", usuario.id, finalidade, soDigitos(digitado));
  if (!igualSeguro(esperado, linha.codigo_hash)) {
    await run(env, "UPDATE codigos SET tentativas=tentativas+1 WHERE id=?", linha.id);
    if (CODIGO_TENTATIVAS - (linha.tentativas + 1) <= 0)
      throw new ErroApi(429, "Você tentou muitas vezes. Peça um código novo.", "muitas_tentativas");
    throw new ErroApi(400, "Código errado. Confira e tente de novo.", "codigo_errado");
  }
  await run(env, "UPDATE codigos SET usado_em=? WHERE id=?", iso(agora()), linha.id);
}

async function criarSessao(env, usuarioId) {
  const token = tokenAleatorio();
  await run(env, "INSERT INTO sessoes (token_hash, usuario_id, expira_em, criado_em) VALUES (?,?,?,?)",
    await hashSeguro(env, "sessao", token), usuarioId,
    iso(new Date(Date.now() + SESSAO_DIAS * 864e5)), iso(agora()));
  return token;
}
async function usuarioDaSessao(env, req) {
  const cab = req.headers.get("Authorization") || "";
  if (!cab.startsWith("Bearer ")) throw new ErroApi(401, "Entre na sua conta para continuar.", "sem_sessao");
  const linha = await q1(env,
    "SELECT u.*, s.expira_em AS sessao_expira FROM sessoes s JOIN usuarios u ON u.id=s.usuario_id WHERE s.token_hash=?",
    await hashSeguro(env, "sessao", cab.slice(7).trim()));
  if (!linha || Date.now() > Date.parse(linha.sessao_expira))
    throw new ErroApi(401, "Sua entrada venceu. Entre de novo com o código.", "sessao_vencida");
  return linha;
}
async function placar(env, pautaId) {
  const linhas = await qAll(env,
    "SELECT escolha, COUNT(*) AS n FROM votos WHERE pauta_id=? GROUP BY escolha", pautaId);
  let favor = 0, contra = 0;
  for (const l of linhas) (l.escolha === "favor" ? favor = l.n : contra = l.n);
  return { pauta_id: pautaId, favor, contra, total: favor + contra };
}
async function corpoJson(req) {
  const txt = await req.text();
  if (txt.length > 16384) throw new ErroApi(413, "Pedido grande demais.", "grande_demais");
  try { const d = JSON.parse(txt || "{}"); if (typeof d !== "object" || !d) throw 0; return d; }
  catch { throw new ErroApi(400, "Não entendi o pedido. Tente de novo.", "json_invalido"); }
}
const unico = e => /UNIQUE|unique|constraint/i.test(String(e && e.message || e));

async function api(req, env, url) {
  const caminho = url.pathname, metodo = req.method;
  const partes = caminho.split("/").filter(Boolean);

  if (metodo === "GET" && caminho === "/api/saude")
    return responder(200, { ok: true, servico: "Exército do Povo — API", quando: iso(agora()) });
  if (metodo === "GET" && (caminho === "/api" || caminho === "/api/"))
    return responder(200, { servico: "Exército do Povo — API", saude: "/api/saude", pautas: "/api/pautas" });

  if (metodo === "GET" && caminho === "/api/pautas") {
    let usuario = null;
    if (req.headers.get("Authorization")) { try { usuario = await usuarioDaSessao(env, req); } catch {} }
    const pautas = [];
    for (const p of await qAll(env, "SELECT * FROM pautas WHERE ativa=1 ORDER BY criado_em, id")) {
      const item = { id: p.id, esfera: p.esfera, titulo: p.titulo, texto: p.texto,
        fonte: p.fonte, data_fonte: p.data_fonte, prazo: p.prazo, placar: await placar(env, p.id) };
      if (usuario) item.ja_votei = !!(await q1(env,
        "SELECT 1 AS x FROM participacoes WHERE usuario_id=? AND pauta_id=?", usuario.id, p.id));
      pautas.push(item);
    }
    return responder(200, { pautas });
  }
  if (metodo === "GET" && partes.length === 4 && partes[0] === "api" && partes[1] === "pautas" && partes[3] === "placar") {
    if (!await q1(env, "SELECT 1 AS x FROM pautas WHERE id=? AND ativa=1", partes[2]))
      throw new ErroApi(404, "Essa pauta não existe ou já fechou.", "pauta_nao_achada");
    return responder(200, await placar(env, partes[2]));
  }
  if (metodo === "GET" && partes.length === 3 && partes[0] === "api" && partes[1] === "comprovante") {
    const linha = await q1(env,
      "SELECT v.escolha, v.criado_em, p.titulo FROM votos v JOIN pautas p ON p.id=v.pauta_id WHERE v.comprovante_hash=?",
      await hashSeguro(env, "comprovante", decodeURIComponent(partes[2]).trim().toUpperCase()));
    if (!linha) throw new ErroApi(404, "Não achei voto com esse comprovante. Confira o código.", "comprovante_nao_achado");
    return responder(200, { conferido: true, pauta: linha.titulo, escolha: linha.escolha, quando: linha.criado_em });
  }

  if (metodo === "POST" && caminho === "/api/cadastro") {
    const dados = await corpoJson(req);
    const cpf = soDigitos(dados.cpf);
    if (!cpfValido(cpf)) throw new ErroApi(400, "Esse CPF não confere. Veja os números e tente de novo.", "cpf_invalido");
    const email = emailNorm(dados.email);
    if (!email) throw new ErroApi(400, "Esse e-mail não parece certo. Confira e tente de novo.", "email_invalido");
    const celular = celularNorm(dados.celular);
    if (!celular) throw new ErroApi(400, "Esse celular não parece certo. Use DDD + número com 9 na frente.", "celular_invalido");
    let id;
    try {
      const r = await run(env,
        "INSERT INTO usuarios (cpf_hash, cpf_mascarado, email, celular, criado_em) VALUES (?,?,?,?,?)",
        await hashSeguro(env, "cpf", cpf), "***.***.***-" + cpf.slice(-2), email, celular, iso(agora()));
      id = r.meta.last_row_id;
    } catch (e) {
      if (unico(e)) throw new ErroApi(409,
        "Esses dados já têm conta aqui. Se a conta é sua, entre com o código pelo e-mail ou celular.", "ja_tem_conta");
      throw e;
    }
    const usuario = await buscarUsuario(env, id);
    const token = await criarSessao(env, id);
    let emailEnviado = false;
    try { emailEnviado = await criarCodigo(env, usuario, "verificar_email", "email", email, false); } catch {}
    try { await criarCodigo(env, usuario, "verificar_celular", "celular", celular, false); } catch {}
    const resp = { mensagem: "Conta criada. Mandamos um código para seu e-mail. " +
        "Confirme seu e-mail com o código para poder votar. Seu celular fica cadastrado e não pode se repetir em outra conta.",
      token, usuario: dadosUsuario(usuario) };
    if (!emailEnviado) resp.aviso = "Não consegui mandar o código do e-mail agora. Peça de novo em instantes.";
    return responder(201, resp);
  }

  const achar = async identificador => {
    const email = emailNorm(identificador);
    if (email) return [await q1(env, "SELECT * FROM usuarios WHERE email=?", email), "email", email];
    const celular = celularNorm(identificador);
    if (celular) return [await q1(env, "SELECT * FROM usuarios WHERE celular=?", celular), "celular", celular];
    return [null, null, null];
  };

  if (metodo === "POST" && caminho === "/api/login/solicitar") {
    const dados = await corpoJson(req);
    const [usuario, canal, destino] = await achar(dados.identificador || "");
    if (usuario) { try { await criarCodigo(env, usuario, "login", canal, destino); } catch {} }
    return responder(200, { mensagem: `Se tiver conta com esse dado, o código de entrada foi mandado. Ele vale por ${CODIGO_MIN} minutos.` });
  }
  if (metodo === "POST" && caminho === "/api/login") {
    const dados = await corpoJson(req);
    const [usuario] = await achar(dados.identificador || "");
    if (!usuario) throw new ErroApi(400, "Código ou dado não confere. Confira e tente de novo.", "login_invalido");
    await conferirCodigo(env, usuario, "login", dados.codigo || "");
    return responder(200, { mensagem: "Você entrou.", token: await criarSessao(env, usuario.id),
      usuario: dadosUsuario(usuario) });
  }
  if (metodo === "POST" && caminho === "/api/logout") {
    const cab = req.headers.get("Authorization") || "";
    if (cab.startsWith("Bearer "))
      await run(env, "DELETE FROM sessoes WHERE token_hash=?",
        await hashSeguro(env, "sessao", cab.slice(7).trim()));
    return responder(200, { mensagem: "Você saiu." });
  }
  if (metodo === "GET" && caminho === "/api/eu")
    return responder(200, dadosUsuario(await usuarioDaSessao(env, req)));

  if (metodo === "POST" && caminho === "/api/verificar") {
    const usuario = await usuarioDaSessao(env, req);
    const dados = await corpoJson(req);
    if (!["email", "celular"].includes(dados.canal))
      throw new ErroApi(400, "Diga se o código é do e-mail ou do celular.", "canal_invalido");
    await conferirCodigo(env, usuario, "verificar_" + dados.canal, dados.codigo || "");
    await run(env, `UPDATE usuarios SET ${dados.canal}_verificado_em=? WHERE id=?`, iso(agora()), usuario.id);
    const u = await buscarUsuario(env, usuario.id);
    const [pode] = situacaoVoto(u);
    return responder(200, { mensagem: pode ? "E-mail confirmado. Agora você pode votar."
      : "Canal confirmado.", usuario: dadosUsuario(u) });
  }
  if (metodo === "POST" && caminho === "/api/verificar/reenviar") {
    const usuario = await usuarioDaSessao(env, req);
    const dados = await corpoJson(req);
    if (!["email", "celular"].includes(dados.canal))
      throw new ErroApi(400, "Diga se o código é do e-mail ou do celular.", "canal_invalido");
    const enviado = await criarCodigo(env, usuario, "verificar_" + dados.canal, dados.canal, usuario[dados.canal]);
    if (dados.canal === "celular" && !enviado)
      return responder(200, { mensagem: "Por enquanto a confirmação é só pelo e-mail. " +
        "Seu celular já está cadastrado e não precisa de código nesta etapa.", enviado: false });
    return responder(200, { mensagem: `Código novo mandado para seu ${dados.canal === "email" ? "e-mail" : "celular"}.`, enviado });
  }
  if (metodo === "POST" && caminho === "/api/revalidar") {
    const usuario = await usuarioDaSessao(env, req);
    await criarCodigo(env, usuario, "verificar_email", "email", usuario.email);
    return responder(200, { mensagem: "Mandamos código novo para seu e-mail. Confirme para voltar a votar." });
  }
  if (metodo === "POST" && caminho === "/api/trocar") {
    const usuario = await usuarioDaSessao(env, req);
    const dados = await corpoJson(req);
    let novo;
    if (dados.canal === "email") {
      novo = emailNorm(dados.novo_valor);
      if (!novo) throw new ErroApi(400, "Esse e-mail não parece certo. Confira e tente de novo.", "email_invalido");
    } else if (dados.canal === "celular") {
      novo = celularNorm(dados.novo_valor);
      if (!novo) throw new ErroApi(400, "Esse celular não parece certo. Use DDD + número com 9 na frente.", "celular_invalido");
    } else throw new ErroApi(400, "Diga se vai trocar o e-mail ou o celular.", "canal_invalido");
    if (novo === usuario[dados.canal])
      throw new ErroApi(400, `Esse já é o seu ${dados.canal === "email" ? "e-mail" : "celular"} atual.`, "mesmo_valor");
    try {
      await run(env, `UPDATE usuarios SET ${dados.canal}=?, ${dados.canal}_verificado_em=NULL WHERE id=?`,
        novo, usuario.id);
    } catch (e) {
      if (unico(e)) throw new ErroApi(409, "Esses dados já têm conta aqui.", "ja_tem_conta");
      throw e;
    }
    const u = await buscarUsuario(env, usuario.id);
    let enviado = false;
    try { enviado = await criarCodigo(env, u, "verificar_" + dados.canal, dados.canal, novo, false); } catch {}
    const resp = { mensagem: dados.canal === "email"
      ? "Trocado. Mandamos um código para o novo e-mail. Você volta a votar depois de confirmar."
      : "Celular trocado e cadastrado. Por enquanto a confirmação para votar é só pelo e-mail.",
      usuario: dadosUsuario(u) };
    if (!enviado) resp.aviso = "Não consegui mandar o código agora. Peça de novo em instantes.";
    return responder(200, resp);
  }

  if (metodo === "POST" && caminho === "/api/votar") {
    const usuario = await usuarioDaSessao(env, req);
    const [pode, motivo, codigoErro] = situacaoVoto(usuario);
    if (!pode) throw new ErroApi(403, motivo, codigoErro);
    const dados = await corpoJson(req);
    if (!["favor", "contra"].includes(dados.escolha))
      throw new ErroApi(400, "Escolha A FAVOR ou CONTRA.", "escolha_invalida");
    if (!await q1(env, "SELECT 1 AS x FROM pautas WHERE id=? AND ativa=1", dados.pauta_id))
      throw new ErroApi(404, "Essa pauta não existe ou já fechou.", "pauta_nao_achada");
    const alfabeto = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    const grupo = () => Array.from({ length: 4 }, () => alfabeto[aleatorio(alfabeto.length)]).join("");
    const comprovante = `EDP-${grupo()}-${grupo()}-${grupo()}`;
    // Participação + voto na mesma transação (batch do D1): ou grava os
    // dois, ou nenhum. Voto duplicado quebra a chave primária e nada entra.
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO participacoes (usuario_id, pauta_id, criado_em) VALUES (?,?,?)")
          .bind(usuario.id, dados.pauta_id, iso(agora())),
        env.DB.prepare("INSERT INTO votos (pauta_id, escolha, comprovante_hash, criado_em) VALUES (?,?,?,?)")
          .bind(dados.pauta_id, dados.escolha, await hashSeguro(env, "comprovante", comprovante), iso(agora()))
      ]);
    } catch (e) {
      if (unico(e)) throw new ErroApi(409, "Você já votou nessa pauta. Um voto por pessoa.", "ja_votou");
      throw e;
    }
    return responder(201, { mensagem: "Voto registrado. Seu voto é secreto.", comprovante,
      aviso_comprovante: "Guarde esse código: com ele você confere seu voto depois, sem ninguém saber que foi você.",
      placar: await placar(env, dados.pauta_id) });
  }

  if (metodo === "POST" && caminho === "/api/correcao") {
    const dados = await corpoJson(req);
    const onde = String(dados.onde || "").trim().slice(0, 200);
    const texto = String(dados.texto || "").trim().slice(0, 2000);
    const contato = String(dados.contato || "").trim().slice(0, 200) || null;
    if (!onde || !texto) throw new ErroApi(400, "Conte onde está o erro e o que está errado.", "correcao_incompleta");
    await run(env, "INSERT INTO correcoes (onde, texto, contato, criado_em) VALUES (?,?,?,?)",
      onde, texto, contato, iso(agora()));
    return responder(201, { mensagem: "Pedido recebido. A gente confere na fonte oficial e, se o erro for nosso, corrige em público." });
  }

  // Confirmação manual do celular, protegida por segredo admin.
  // Ponte temporária até o chip/WhatsApp oficial do projeto existir
  // (fluxo invertido). Sem ADMIN_SECRET configurado, fica desligada.
  if (metodo === "POST" && caminho === "/api/admin/confirmar-celular") {
    if (!env.ADMIN_SECRET || !igualSeguro(req.headers.get("x-admin-secret") || "", env.ADMIN_SECRET))
      throw new ErroApi(403, "Não autorizado.", "nao_autorizado");
    const dados = await corpoJson(req);
    const [usuario] = await achar(dados.identificador || "");
    if (!usuario) throw new ErroApi(404, "Conta não achada.", "nao_achado");
    await run(env, "UPDATE usuarios SET celular_verificado_em=? WHERE id=?", iso(agora()), usuario.id);
    return responder(200, { mensagem: "Celular confirmado manualmente.",
      usuario: dadosUsuario(await buscarUsuario(env, usuario.id)) });
  }

  throw new ErroApi(404, "Não achei isso aqui.", "nao_achado");
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) {
      if (env.ASSETS) return env.ASSETS.fetch(req);
      return new Response("Exército do Povo", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    const ip = req.headers.get("cf-connecting-ip") || "local";
    if (!permitir(ip))
      return erro(new ErroApi(429, "Muita coisa de uma vez. Espere um minuto e tente de novo.", "limite_requisicoes"));
    try { return await api(req, env, url); }
    catch (e) {
      if (e instanceof ErroApi) return erro(e);
      console.log("erro interno:", e && e.name || "desconhecido"); // sem dado pessoal
      return erro(new ErroApi(500, "Deu um problema aqui. Tente de novo em instantes.", "erro_interno"));
    }
  }
};
