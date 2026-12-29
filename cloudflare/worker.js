// Exército do Povo — Worker (Cloudflare) sem dependências.
// Serve /api/* (mesmo contrato do backend/servidor.py, que o app/app.js
// já espera) e delega o resto aos arquivos estáticos (binding ASSETS).
// Banco: D1 (binding DB). Segredos: EDP_SEGREDO, BREVO_API_KEY,
// BREVO_REMETENTE, ADMIN_SECRET. Nenhum dado pessoal em log; código de
// verificação nunca é exposto em produção.
// E-mail e celular ficam CIFRADOS no banco (AES-GCM, chave derivada do
// EDP_SEGREDO via HKDF) + hash HMAC único p/ unicidade/login. Conta
// antiga em texto puro migra sozinha no primeiro acesso (ver
// prepararUsuario). Sem EDP_SEGREDO a API falha fechado — só o modo
// dev explícito (EDP_MODO_DEV=1, nunca em produção) usa segredo local.
// Sessão: cookie HttpOnly+Secure+SameSite=Lax (edp_sessao); o token
// (256 bits aleatórios, guardado só como hash) não volta mais no corpo
// da resposta. O header Authorization antigo continua aceito na
// migração (conta já logada não cai). Região (UF/município, opcional)
// fica cifrada igual ao contato + hash p/ contagem agregada, e só é
// devolvida para a própria conta. Observatório: leitura pública de
// observatorio_contratos; escrita só via ADMIN_SECRET (robô).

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
// Região opcional: UF de verdade (27) + município em texto livre curto.
const UFS = new Set(("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI " +
  "RJ RN RS RO RR SC SP SE TO").split(" "));
function ufNorm(v) {
  if (v == null || String(v).trim() === "") return null;
  const uf = String(v).trim().toUpperCase();
  return UFS.has(uf) ? uf : undefined; // undefined = inválida
}
function municipioNorm(v) {
  if (v == null || String(v).trim() === "") return null;
  const m = String(v).trim().replace(/\s+/g, " ");
  return m.length >= 2 && m.length <= 80 && /^[\p{L}][\p{L}\s.'-]*$/u.test(m) ? m : undefined;
}
// Chave de contagem agregada: sem acento/caixa, p/ "Maringá" e "maringa"
// caírem no mesmo hash sem precisar abrir a cifra de ninguém.
const chaveMunicipio = (uf, municipio) => uf + "|" + municipio
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// Valida o par final (UF, município); município sem UF não entra,
// porque a contagem agregada é por município dentro do estado.
function validarRegiao(ufBruta, municipioBruto) {
  const uf = ufNorm(ufBruta), municipio = municipioNorm(municipioBruto);
  if (uf === undefined) throw new ErroApi(400, "Essa UF não confere. Use a sigla do estado, tipo PR.", "uf_invalida");
  if (municipio === undefined)
    throw new ErroApi(400, "Esse município não parece certo. Confira o nome da cidade.", "municipio_invalido");
  if (municipio && !uf)
    throw new ErroApi(400, "Para guardar a cidade, diga também o estado (UF).", "regiao_incompleta");
  return { uf, municipio };
}

// Esfera canônica das pautas (assembleias das três esferas). Aceita os
// nomes que a pessoa usa na tela e devolve o valor guardado no banco.
const ROTULO_ESFERA_ANTIGO = { federal: "MEU PAÍS", estadual: "MEU ESTADO", municipal: "MINHA CIDADE" };
function normalizarEsfera(v) {
  if (!v) return null;
  const e = String(v).trim().toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\s-]+/g, "_");
  return { federal: "federal", pais: "federal", meu_pais: "federal", nacional: "federal",
    estadual: "estadual", estado: "estadual", meu_estado: "estadual",
    municipal: "municipal", cidade: "municipal", minha_cidade: "municipal",
    municipio: "municipal" }[e] || null;
}
// Nome do estado p/ o `local` estruturado das pautas: pauta estadual
// de SP sai como São Paulo, nunca presumida de outra UF.
const NOME_ESTADO = { AC:"Acre", AL:"Alagoas", AP:"Amapá", AM:"Amazonas",
  BA:"Bahia", CE:"Ceará", DF:"Distrito Federal", ES:"Espírito Santo",
  GO:"Goiás", MA:"Maranhão", MT:"Mato Grosso", MS:"Mato Grosso do Sul",
  MG:"Minas Gerais", PA:"Pará", PB:"Paraíba", PR:"Paraná", PE:"Pernambuco",
  PI:"Piauí", RJ:"Rio de Janeiro", RN:"Rio Grande do Norte",
  RS:"Rio Grande do Sul", RO:"Rondônia", RR:"Roraima", SC:"Santa Catarina",
  SP:"São Paulo", SE:"Sergipe", TO:"Tocantins" };
function nivelLocalPauta(p) {
  const nivel = normalizarEsfera(p.esfera) ||
    (/MINHA CIDADE|MUNICIPAL/i.test(p.esfera || "") ? "municipal"
     : /MEU ESTADO|ESTADUAL/i.test(p.esfera || "") ? "estadual" : "federal");
  const local = nivel === "municipal" ? (p.municipio || null)
    : nivel === "estadual" ? (NOME_ESTADO[p.uf] || p.uf || null)
    : "Brasil";
  return { nivel, local };
}
// Explicação em linguagem simples da pauta (29/12/2026): o robô
// importa título comum + explicação estruturada dentro do campo
// texto já existente, com marcador, sem migração. Aqui o marcador é
// separado: texto volta a ser a ementa oficial completa e a
// explicação sai em campos próprios. Pauta antiga sem marcador
// segue como estava (o app gera a explicação de reserva).
const MARCADOR_EXPLICACAO = "EDP_EXPLICACAO_V1:";
function separarExplicacao(textoBruto) {
  const texto = String(textoBruto || "");
  if (!texto.startsWith(MARCADOR_EXPLICACAO))
    return { texto, explicacao: null, codigo_oficial: null, autor: null };
  try {
    const explicacao = JSON.parse(texto.slice(MARCADOR_EXPLICACAO.length));
    if (!explicacao || typeof explicacao !== "object")
      return { texto, explicacao: null, codigo_oficial: null, autor: null };
    return {
      texto: String(explicacao.ementaOficial || ""),
      explicacao,
      codigo_oficial: explicacao.codigoOficial || null,
      autor: explicacao.autor || null };
  } catch {
    return { texto, explicacao: null, codigo_oficial: null, autor: null };
  }
}
function pautaPublica(p, placarPauta) {
  const { nivel, local } = nivelLocalPauta(p);
  const sep = separarExplicacao(p.texto);
  return { id: p.id, esfera: p.esfera, nivel, local,
    titulo: p.titulo, texto: sep.texto, explicacao: sep.explicacao,
    codigo_oficial: sep.codigo_oficial, autor: sep.autor,
    fonte: p.fonte, data_fonte: p.data_fonte, prazo: p.prazo,
    uf: p.uf ?? null, municipio: p.municipio ?? null, tema: p.tema ?? null,
    fonte_url: p.fonte_url ?? null, data_prevista: p.data_prevista ?? null,
    situacao: p.situacao ?? (p.ativa ? "aberta" : "encerrada"),
    id_oficial: p.id_oficial ?? null, placar: placarPauta };
}

// Fontes oficiais de onde o robô pode importar gasto de prefeitura.
// Declaradas mesmo com a tabela vazia, p/ a tela não prometer o que
// ainda não chegou.
const FONTES_OBSERVATORIO = [
  "PNCP — Portal Nacional de Contratações Públicas",
  "Portal da Transparência do município",
  "Tribunal de Contas do Estado (TCE)"
];

// Área do contrato do Observatório (filtro da tela, pedido 29/12/2026).
// Mesma regra transparente do robô e do app, sem chute:
//   1. unidade/órgão comprador do PNCP, quando indica área específica;
//   2. categoria do processo do PNCP, quando temática;
//   3. palavras do objeto; 4. unidade de gestão -> Administração;
//   5. sem segurança -> "outras" (Outras / não classificada).
// Registro antigo, importado antes das áreas, é classificado aqui na
// leitura a partir de órgão+objeto — a tela não quebra e nada precisa
// ser reimportado para o filtro funcionar. A migração opcional
// migracao-observatorio-areas.sql guarda unidade/categoria/area; sem
// ela, a unidade importada fica junto do órgão e a área é calculada.
const AREAS_OBSERVATORIO = [["saude", "Saúde"], ["educacao", "Educação"], ["obras", "Obras e infraestrutura"], ["transporte", "Transporte e mobilidade"], ["tecnologia", "Tecnologia"], ["assistencia", "Assistência social"], ["cultura", "Cultura e esporte"], ["meioambiente", "Meio ambiente"], ["seguranca", "Segurança"], ["administracao", "Administração"], ["outras", "Outras / não classificada"]];
const AREA_ROTULOS = Object.fromEntries(AREAS_OBSERVATORIO);
const PRIORIDADE_AREA = ["saude", "educacao", "assistencia", "seguranca", "meioambiente", "cultura", "transporte", "tecnologia", "obras", "administracao"];
const PALAVRAS_AREA = {"saude": ["saude", "hospital", "upa", "ubs", "unidade basica", "pronto atendimento", "pronto socorro", "samu", "ambulator", "clinic", "medicament", "farmacia", "vacina", "enfermagem", "medic", "odontolog", "caps", "fisioterapia", "hemocentro", "vigilancia sanitaria", "epidemiolog", "zoonoses", "exames laboratoriais", "atencao basica", "saude mental"], "educacao": ["educacao", "escola", "escolar", "ensino", "creche", "cmei", "aluno", "merenda", "professor", "pedagog", "alfabetiza", "transporte escolar", "biblioteca escolar", "material escolar", "uniforme escolar"], "obras": ["obras", "infraestrutura", "paviment", "asfalt", "recape", "calcada", "drenagem", "saneamento", "esgoto", "abastecimento de agua", "construcao", "reforma predial", "edificacao", "ponte", "viaduto", "iluminacao publica", "urbanismo", "habitacao", "moradia", "engenharia", "arquitetura", "terraplenagem", "galeria pluvial", "meio fio", "tapa buraco", "manutencao predial", "servicos de engenharia"], "transporte": ["transporte", "mobilidade", "transito", "onibus", "frota", "veiculo", "combustivel", "semaforo", "sinalizacao viaria", "ciclovia", "terminal rodoviario", "estacionamento", "locacao de veiculos"], "tecnologia": ["tecnologia", "informatica", "software", "sistema de informacao", "plataforma digital", "smart", "internet", "computador", "notebook", "telefonia", "telecomunicacao", "digitaliza", "licenca de uso", "computacao em nuvem", "terminais inteligentes", "rede de computadores"], "assistencia": ["assistencia social", "cras", "creas", "acolhimento", "idoso", "conselho tutelar", "bolsa familia", "cadunico", "vulnerabilidade", "casa de passagem", "albergue", "situacao de rua", "auxilio funeral", "cesta basica", "banco de alimentos", "seguranca alimentar", "crianca e adolescente"], "cultura": ["cultura", "esporte", "lazer", "teatro", "museu", "festival", "ginasio", "quadra poliesportiva", "turismo", "patrimonio historico", "banda municipal", "orquestra", "biblioteca publica", "evento cultural"], "meioambiente": ["meio ambiente", "ambiental", "parque", "arborizacao", "poda de arvores", "residuos", "coleta de lixo", "reciclagem", "aterro sanitario", "limpeza urbana", "varricao", "agricultura", "agropecuaria", "produtor rural", "protecao animal", "bem estar animal", "nascente", "sustentabilidade"], "seguranca": ["seguranca publica", "guarda municipal", "policia", "defesa civil", "bombeiro", "videomonitoramento", "cameras de seguranca", "patrulha", "ordem publica"], "administracao": ["administracao", "fazenda", "financas", "gabinete", "procuradoria", "juridico", "recursos humanos", "gestao de pessoas", "planejamento", "almoxarifado", "contabilidade", "tributos", "arrecadacao", "comunicacao social", "publicidade", "imprensa", "ouvidoria", "controladoria", "previdencia", "folha de pagamento", "material de expediente", "papelaria"]};
const CATEGORIA_AREA = {"informatica": "tecnologia", "obras": "obras", "servicos de engenharia": "obras", "servicos de saude": "saude"};
const semAcento = t => String(t || "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase();
function pontosArea(texto) {
  const limpo = " " + semAcento(texto).replace(/[^a-z0-9]+/g, " ") + " ";
  const pontos = {};
  for (const [area, palavras] of Object.entries(PALAVRAS_AREA)) {
    const acertos = palavras.filter(p => limpo.includes(" " + p)).length;
    if (acertos) pontos[area] = acertos;
  }
  return pontos;
}
function melhorArea(pontos, excluir = []) {
  const candidatos = Object.keys(pontos).filter(a => !excluir.includes(a));
  if (!candidatos.length) return null;
  return candidatos.sort((a, b) => pontos[b] - pontos[a] ||
    PRIORIDADE_AREA.indexOf(a) - PRIORIDADE_AREA.indexOf(b))[0];
}
function classificarArea(unidade, orgao, categoria, objeto) {
  const pontosUnidade = pontosArea([unidade, orgao].filter(Boolean).join(" "));
  const especifica = melhorArea(pontosUnidade, ["administracao"]);
  if (especifica) return { area: especifica, base: "unidade" };
  const categoriaLimpa = semAcento(categoria).trim();
  for (const [chave, area] of Object.entries(CATEGORIA_AREA))
    if (categoriaLimpa.startsWith(chave)) return { area, base: "categoria" };
  const doObjeto = melhorArea(pontosArea(objeto), ["administracao"]);
  if (doObjeto) return { area: doObjeto, base: "objeto" };
  if (pontosUnidade.administracao || pontosArea(objeto).administracao)
    return { area: "administracao", base: "gestao" };
  return { area: "outras", base: "nenhuma" };
}
const ORDENS_OBSERVATORIO = {
  "valor-desc": "valor DESC, data_contrato DESC, id DESC",
  "valor-asc": "valor ASC, data_contrato DESC, id DESC",
  "data-desc": "data_contrato DESC, valor DESC, id DESC",
  "data-asc": "data_contrato ASC, valor DESC, id DESC",
};

const enc = new TextEncoder();

// Falha fechado: sem EDP_SEGREDO não há hash nem cifra previsível.
// Só o modo dev explícito (EDP_MODO_DEV=1) usa o segredo local.
function segredoObrigatorio(env) {
  if (env.EDP_SEGREDO) return env.EDP_SEGREDO;
  if (env.EDP_MODO_DEV === "1") return "segredo-local-de-desenvolvimento";
  throw new ErroApi(500,
    "O servidor está sem a chave de segurança configurada. Tente de novo mais tarde.",
    "configuracao_incompleta");
}
async function hashSeguro(env, ...partes) {
  // Formato inalterado (HMAC-SHA256, partes separadas por \x1f): mudar
  // quebraria CPF/sessões/códigos/comprovantes já emitidos.
  const chave = await crypto.subtle.importKey("raw",
    enc.encode(segredoObrigatorio(env)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", chave,
    enc.encode(partes.map(String).join("\x1f")));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, "0")).join("");
}
function igualSeguro(a, b) {
  if (a.length !== b.length) return false;
  let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}
// Compara segredos pelos hashes SHA-256 dos dois lados: os hashes têm
// sempre o mesmo tamanho, então nem o comprimento vaza pelo tempo.
async function segredoConfere(fornecido, esperado) {
  if (!esperado) return false;
  const hashes = await Promise.all([fornecido, esperado].map(async v => {
    const d = await crypto.subtle.digest("SHA-256", enc.encode(String(v || "")));
    return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("");
  }));
  return igualSeguro(hashes[0], hashes[1]);
}
// Sorteio sem viés: descarta valores acima do maior múltiplo de n
// (rejection sampling) em vez de usar o resto direto do número bruto.
function aleatorio(n) {
  const limite = Math.floor(4294967296 / n) * n;
  const a = new Uint32Array(1);
  do { crypto.getRandomValues(a); } while (a[0] >= limite);
  return a[0] % n;
}

// ---- Cifra de e-mail/celular em repouso (AES-GCM) ----
// Chave derivada do EDP_SEGREDO via HKDF-SHA256 (separada da chave dos
// hashes). Formato guardado: "v1.<IV base64url>.<cifrado base64url>",
// IV aleatório a cada gravação. O canal ("email"/"celular") entra como
// dado associado: um valor cifrado não pode ser trocado de coluna.
const b64url = bytes => btoa(String.fromCharCode(...bytes))
  .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function deB64url(txt) {
  const b64 = txt.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b64 + "=".repeat((4 - b64.length % 4) % 4)), c => c.charCodeAt(0));
}
let chaveCifraCache = null;
async function chaveCifra(env) {
  const segredo = segredoObrigatorio(env);
  if (chaveCifraCache && chaveCifraCache.segredo === segredo) return chaveCifraCache.chave;
  const base = await crypto.subtle.importKey("raw", enc.encode(segredo), "HKDF", false, ["deriveKey"]);
  const chave = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("exercito-do-povo"),
      info: enc.encode("edp-cifra-contato-v1") },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  chaveCifraCache = { segredo, chave };
  return chave;
}
async function cifrarContato(env, canal, valor) {
  const iv = new Uint8Array(12); crypto.getRandomValues(iv);
  const cifrado = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(canal) },
    await chaveCifra(env), enc.encode(valor));
  return "v1." + b64url(iv) + "." + b64url(new Uint8Array(cifrado));
}
async function decifrarContato(env, canal, guardado) {
  const partes = String(guardado || "").split(".");
  if (partes.length !== 3 || partes[0] !== "v1")
    throw new ErroApi(500, "Não consegui ler seus dados guardados.", "dados_ilegiveis");
  try {
    const puro = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: deB64url(partes[1]), additionalData: enc.encode(canal) },
      await chaveCifra(env), deB64url(partes[2]));
    return new TextDecoder().decode(puro);
  } catch {
    throw new ErroApi(500, "Não consegui ler seus dados guardados.", "dados_ilegiveis");
  }
}
function tokenAleatorio() {
  const a = new Uint8Array(32); crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

class ErroApi extends Error {
  constructor(status, mensagem, codigo = "erro") { super(mensagem); this.status = status; this.codigo = codigo; }
}
// CSP restrita: só a própria origem carrega script/estilo/fonte/conexão;
// sem objeto/plugin, sem iframe de terceiros (frame-ancestors), sem
// formulário para fora. 'unsafe-inline' em script/style é concessão ao
// app atual (script inline + onclick no index.html): tirar isso exige
// refatorar o app/ antes, senão a página quebra. Mesmo assim, script
// externo injetado não carrega e o cookie de sessão é HttpOnly.
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; " +
  "style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
  "font-src 'self' data:; connect-src 'self'; manifest-src 'self'; " +
  "worker-src 'self'; object-src 'none'; base-uri 'self'; " +
  "form-action 'self'; frame-ancestors 'none'";
const CABECALHOS_SEGURANCA = {
  "Content-Security-Policy": CSP,
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
};
const responder = (status, corpo, extras = {}) => new Response(JSON.stringify(corpo), {
  status, headers: { "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store", ...CABECALHOS_SEGURANCA, ...extras } });
const erro = e => responder(e.status, { erro: e.message, codigo: e.codigo });

// ---- Sessão por cookie (o token nunca fica legível p/ o JavaScript) ----
const COOKIE_SESSAO = "edp_sessao";
const cookieSessao = token =>
  `${COOKIE_SESSAO}=${token}; Path=/; Max-Age=${SESSAO_DIAS * 86400}; HttpOnly; Secure; SameSite=Lax`;
const cookieLimpar = () =>
  `${COOKIE_SESSAO}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
function tokenDoPedido(req) {
  const cookies = req.headers.get("Cookie") || "";
  for (const parte of cookies.split(";")) {
    const [nome, ...resto] = parte.trim().split("=");
    if (nome === COOKIE_SESSAO && resto.join("=")) return resto.join("=").trim();
  }
  // Migração: quem já estava logado com o token guardado no aparelho
  // (header Authorization) continua entrando; no próximo login a
  // sessão passa a ser só o cookie HttpOnly.
  const cab = req.headers.get("Authorization") || "";
  return cab.startsWith("Bearer ") ? cab.slice(7).trim() : null;
}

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
// Valor legível do canal: decifra o guardado; texto puro só aparece em
// conta antiga ainda não migrada (e some na migração preguiçosa).
async function contato(env, u, canal) {
  if (u[canal + "_cifrado"]) return decifrarContato(env, canal, u[canal + "_cifrado"]);
  return u[canal] && !ehMarcadorCifrado(u[canal]) ? u[canal] : null;
}
// Região só sai para a própria conta: quem chama p/ outra pessoa
// (ex.: confirmação admin) passa incluirRegiao=false.
async function regiaoDe(env, u) {
  return {
    uf: u.uf_cifrado ? await decifrarContato(env, "uf", u.uf_cifrado) : null,
    municipio: u.municipio_cifrado
      ? await decifrarContato(env, "municipio", u.municipio_cifrado) : null };
}
async function gravarRegiao(env, { uf, municipio }) {
  return {
    uf_cifrado: uf ? await cifrarContato(env, "uf", uf) : null,
    municipio_cifrado: municipio ? await cifrarContato(env, "municipio", municipio) : null,
    uf_hash: uf ? await hashSeguro(env, "uf", uf) : null,
    municipio_hash: municipio ? await hashSeguro(env, "municipio", chaveMunicipio(uf, municipio)) : null };
}
async function dadosUsuario(env, u, incluirRegiao = true) {
  const [pode, motivo] = situacaoVoto(u);
  const regiao = incluirRegiao ? await regiaoDe(env, u) : { uf: null, municipio: null };
  return { cpf_mascarado: u.cpf_mascarado,
    email: await contato(env, u, "email"), celular: await contato(env, u, "celular"),
    uf: regiao.uf, municipio: regiao.municipio,
    email_verificado: !!u.email_verificado_em, celular_verificado: !!u.celular_verificado_em,
    pode_votar: pode, motivo_nao_votar: motivo || null };
}

const q1 = (env, sql, ...b) => env.DB.prepare(sql).bind(...b).first();
const qAll = async (env, sql, ...b) => (await env.DB.prepare(sql).bind(...b).all()).results;
const run = (env, sql, ...b) => env.DB.prepare(sql).bind(...b).run();
async function buscarUsuario(env, id) {
  const u = await q1(env, "SELECT * FROM usuarios WHERE id=?", id);
  return u ? prepararUsuario(env, u) : u;
}

// As colunas novas (cifrado/hash) chegam pela migração
// (migracao-criptografia.sql). Detectar via PRAGMA, com cache curto por
// banco, para o worker novo não quebrar se for publicado antes dela:
// sem as colunas, ele segue no comportamento antigo (texto puro).
const cacheColunas = new WeakMap();
async function colunasUsuarios(env) {
  const c = cacheColunas.get(env.DB);
  if (c && Date.now() - c.quando < 60000) return c.promessa;
  const promessa = (async () => {
    try {
      const cols = await qAll(env, "PRAGMA table_info(usuarios)");
      const nomes = new Set(cols.map(x => x.name));
      const notNull = nome => { const col = cols.find(x => x.name === nome); return !!(col && col.notnull); };
      return {
        novas: ["email_cifrado", "celular_cifrado", "email_hash", "celular_hash"]
          .every(n => nomes.has(n)),
        regiao: ["uf_cifrado", "municipio_cifrado", "uf_hash", "municipio_hash"]
          .every(n => nomes.has(n)),
        emailNotNull: notNull("email"), celularNotNull: notNull("celular") };
    } catch { return { novas: false, regiao: false, emailNotNull: true, celularNotNull: true }; }
  })();
  cacheColunas.set(env.DB, { quando: Date.now(), promessa });
  return promessa;
}
// Mesmo cuidado p/ pautas: as colunas de volume (uf/município/tema/
// fonte_url/data_prevista/situacao/id_oficial) chegam pela
// migracao-pautas.sql. Sem elas, /api/pautas segue no formato antigo
// (com paginação) e a importação admin responde 503 até migrar.
const cacheColunasPautas = new WeakMap();
async function colunasPautas(env) {
  const c = cacheColunasPautas.get(env.DB);
  if (c && Date.now() - c.quando < 60000) return c.promessa;
  const promessa = (async () => {
    try {
      const cols = await qAll(env, "PRAGMA table_info(pautas)");
      const nomes = new Set(cols.map(x => x.name));
      return ["uf", "municipio", "tema", "fonte_url", "data_prevista", "situacao", "id_oficial"]
        .every(n => nomes.has(n));
    } catch { return false; }
  })();
  cacheColunasPautas.set(env.DB, { quando: Date.now(), promessa });
  return promessa;
}
// Colunas de área do Observatório (migração opcional
// migracao-observatorio-areas.sql): sem elas, leitura e importação
// seguem funcionando — a área é calculada de órgão+objeto e a unidade
// importada fica junto do órgão. Com elas, unidade/categoria/area são
// guardadas como vieram do robô (área antiga nula continua calculada).
const cacheColunasObservatorio = new WeakMap();
async function colunasObservatorio(env) {
  const c = cacheColunasObservatorio.get(env.DB);
  if (c && Date.now() - c.quando < 60000) return c.promessa;
  const promessa = (async () => {
    try {
      const cols = await qAll(env, "PRAGMA table_info(observatorio_contratos)");
      const nomes = new Set(cols.map(x => x.name));
      return ["unidade", "categoria", "area"].every(n => nomes.has(n));
    } catch { return false; }
  })();
  cacheColunasObservatorio.set(env.DB, { quando: Date.now(), promessa });
  return promessa;
}
// No banco que já está no ar, email/celular antigos são NOT NULL UNIQUE
// e não dá para gravar NULL neles sem reconstruir a tabela. Depois de
// cifrar, a coluna antiga guarda só este marcador (o hash, que já fica
// na coluna *_hash) — o texto puro some do mesmo jeito. Em banco novo
// (schema.sql) a coluna antiga aceita NULL e fica NULL.
const marcadorCifrado = hash => "cifrado:" + hash;
const ehMarcadorCifrado = v => /^cifrado:[0-9a-f]{64}$/.test(v || "");
const valorLegado = (info, canal, hash) =>
  info[canal + "NotNull"] ? marcadorCifrado(hash) : null;

// Migração preguiçosa: conta antiga com e-mail/celular em texto puro é
// cifrada e o texto puro apagado no primeiro acesso (login, sessão,
// busca). Conta já cifrada não gera escrita nenhuma.
async function prepararUsuario(env, u) {
  if (!u) return u;
  const info = await colunasUsuarios(env);
  if (!info.novas) return u;
  const saida = { ...u };
  let mudou = false;
  for (const canal of ["email", "celular"]) {
    const puro = u[canal] && !ehMarcadorCifrado(u[canal]) ? u[canal] : null;
    let cifrado = u[canal + "_cifrado"] || null;
    let hash = u[canal + "_hash"] || null;
    if (puro && !cifrado) cifrado = await cifrarContato(env, canal, puro);
    if (puro && !hash) hash = await hashSeguro(env, canal, puro);
    if (!puro && cifrado && !hash)
      hash = await hashSeguro(env, canal, await decifrarContato(env, canal, cifrado));
    const legado = cifrado ? valorLegado(info, canal, hash) : (u[canal] || null);
    if (cifrado !== (u[canal + "_cifrado"] || null) ||
        hash !== (u[canal + "_hash"] || null) || legado !== (u[canal] || null)) mudou = true;
    saida[canal] = legado;
    saida[canal + "_cifrado"] = cifrado;
    saida[canal + "_hash"] = hash;
  }
  if (mudou) await run(env,
    "UPDATE usuarios SET email=?, email_cifrado=?, email_hash=?, celular=?, celular_cifrado=?, celular_hash=? WHERE id=?",
    saida.email, saida.email_cifrado, saida.email_hash,
    saida.celular, saida.celular_cifrado, saida.celular_hash, u.id);
  return saida;
}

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
  const token = tokenDoPedido(req); // cookie edp_sessao ou, na migração, Bearer antigo
  if (!token) throw new ErroApi(401, "Entre na sua conta para continuar.", "sem_sessao");
  const linha = await q1(env,
    "SELECT u.*, s.expira_em AS sessao_expira FROM sessoes s JOIN usuarios u ON u.id=s.usuario_id WHERE s.token_hash=?",
    await hashSeguro(env, "sessao", token));
  if (!linha || Date.now() > Date.parse(linha.sessao_expira))
    throw new ErroApi(401, "Sua entrada venceu. Entre de novo com o código.", "sessao_vencida");
  return prepararUsuario(env, linha);
}
async function placar(env, pautaId) {
  const linhas = await qAll(env,
    "SELECT escolha, COUNT(*) AS n FROM votos WHERE pauta_id=? GROUP BY escolha", pautaId);
  let favor = 0, contra = 0;
  for (const l of linhas) (l.escolha === "favor" ? favor = l.n : contra = l.n);
  return { pauta_id: pautaId, favor, contra, total: favor + contra };
}
async function corpoJson(req, limite = 16384) {
  const txt = await req.text();
  if (txt.length > limite) throw new ErroApi(413, "Pedido grande demais.", "grande_demais");
  try { const d = JSON.parse(txt || "{}"); if (typeof d !== "object" || !d) throw 0; return d; }
  catch { throw new ErroApi(400, "Não entendi o pedido. Tente de novo.", "json_invalido"); }
}
const unico = e => /UNIQUE|unique|constraint/i.test(String(e && e.message || e));

async function api(req, env, url) {
  segredoObrigatorio(env); // sem EDP_SEGREDO (e sem modo dev) falha fechado
  const caminho = url.pathname, metodo = req.method;
  const partes = caminho.split("/").filter(Boolean);

  if (metodo === "GET" && caminho === "/api/saude")
    return responder(200, { ok: true, servico: "Exército do Povo — API", quando: iso(agora()) });
  if (metodo === "GET" && (caminho === "/api" || caminho === "/api/"))
    return responder(200, { servico: "Exército do Povo — API", saude: "/api/saude", pautas: "/api/pautas" });

  if (metodo === "GET" && caminho === "/api/pautas") {
    // Volume grande (assembleias das 3 esferas): filtros + paginação
    // com teto + ordem por data de votação prevista (sem data vai p/
    // o fim). Sem filtro de situação, só pauta ativa/aberta aparece.
    const q = url.searchParams;
    const limite = Math.min(200, Math.max(1, parseInt(q.get("limit") || "50", 10) || 50));
    const deslocamento = Math.max(0, parseInt(q.get("offset") || "0", 10) || 0);
    const comVolume = await colunasPautas(env);
    const onde = [], binds = [];
    const esfera = normalizarEsfera(q.get("esfera"));
    if (q.get("esfera") && !esfera)
      throw new ErroApi(400, "Esfera não confere. Use federal, estadual ou municipal.", "esfera_invalida");
    if (esfera) {
      if (comVolume) { onde.push("esfera=?"); binds.push(esfera); }
      else { onde.push("(esfera=? OR esfera LIKE ?)"); binds.push(esfera, ROTULO_ESFERA_ANTIGO[esfera] + "%"); }
    }
    const ufFiltro = ufNorm(q.get("uf"));
    if (q.get("uf") && !ufFiltro) throw new ErroApi(400, "Essa UF não confere.", "uf_invalida");
    if (ufFiltro && comVolume) { onde.push("uf=?"); binds.push(ufFiltro); }
    if (q.get("municipio") && comVolume) {
      onde.push("municipio=? COLLATE NOCASE"); binds.push(q.get("municipio").trim());
    }
    if (q.get("tema") && comVolume) {
      onde.push("tema=? COLLATE NOCASE"); binds.push(q.get("tema").trim());
    }
    const situacao = q.get("situacao") ? q.get("situacao").trim().toLowerCase() : null;
    if (situacao && comVolume) { onde.push("situacao=?"); binds.push(situacao); }
    else if (!situacao) onde.push("ativa=1");
    const busca = (q.get("busca") || "").trim().slice(0, 100);
    if (busca) {
      const padrao = "%" + busca.replace(/[%_\\]/g, "\\$&") + "%";
      onde.push(comVolume
        ? "(titulo LIKE ? ESCAPE '\\' OR texto LIKE ? ESCAPE '\\' OR tema LIKE ? ESCAPE '\\')"
        : "(titulo LIKE ? ESCAPE '\\' OR texto LIKE ? ESCAPE '\\')");
      binds.push(padrao, padrao, ...(comVolume ? [padrao] : []));
    }
    const filtro = onde.length ? " WHERE " + onde.join(" AND ") : "";
    const totalLinha = await q1(env, "SELECT COUNT(*) AS n FROM pautas" + filtro, ...binds);
    const ordem = comVolume
      ? "ORDER BY (data_prevista IS NULL), data_prevista, criado_em, id"
      : "ORDER BY criado_em, id";
    const linhas = await qAll(env,
      `SELECT * FROM pautas${filtro} ${ordem} LIMIT ? OFFSET ?`, ...binds, limite, deslocamento);
    // Placar e "já votei" da página inteira em 2 consultas (sem N+1).
    const placares = new Map(linhas.map(p => [p.id, { pauta_id: p.id, favor: 0, contra: 0, total: 0 }]));
    let votadas = null;
    if (linhas.length) {
      const marcadores = linhas.map(() => "?").join(",");
      for (const v of await qAll(env,
        `SELECT pauta_id, escolha, COUNT(*) AS n FROM votos WHERE pauta_id IN (${marcadores}) GROUP BY pauta_id, escolha`,
        ...linhas.map(p => p.id))) {
        const pl = placares.get(v.pauta_id);
        if (pl) { pl[v.escolha] = v.n; pl.total += v.n; }
      }
      if (tokenDoPedido(req)) {
        try {
          const usuario = await usuarioDaSessao(env, req);
          votadas = new Set((await qAll(env,
            `SELECT pauta_id FROM participacoes WHERE usuario_id=? AND pauta_id IN (${marcadores})`,
            usuario.id, ...linhas.map(p => p.id))).map(x => x.pauta_id));
        } catch {}
      }
    }
    const pautas = linhas.map(p => {
      const item = pautaPublica(p, placares.get(p.id));
      if (votadas) item.ja_votei = votadas.has(p.id);
      return item;
    });
    return responder(200, { pautas, total: totalLinha.n, limit: limite,
      offset: deslocamento, tem_mais: deslocamento + pautas.length < totalLinha.n });
  }
  if (metodo === "GET" && caminho === "/api/observatorio") {
    // Gasto de prefeitura só com dado importado da fonte oficial pelo
    // robô. Sem dado: lista vazia honesta, com as fontes declaradas —
    // nunca número inventado nem estimativa disfarçada.
    // Filtro por área (?area=saude|educacao|...|todas) e ordenação
    // (?ordem=valor-desc|valor-asc|data-desc|data-asc; padrão maiores
    // valores). A área de cada contrato vem guardada (migração de
    // áreas) ou é calculada aqui de unidade/órgão/categoria/objeto —
    // registro antigo aparece classificado sem reimportação.
    const q = url.searchParams;
    const limite = Math.min(200, Math.max(1, parseInt(q.get("limit") || "50", 10) || 50));
    const deslocamento = Math.max(0, parseInt(q.get("offset") || "0", 10) || 0);
    const areaFiltro = (q.get("area") || "todas").trim().toLowerCase();
    if (areaFiltro !== "todas" && !AREA_ROTULOS[areaFiltro])
      throw new ErroApi(400, "Essa área não confere.", "area_invalida");
    const ordem = (q.get("ordem") || "valor-desc").trim().toLowerCase();
    if (!ORDENS_OBSERVATORIO[ordem])
      throw new ErroApi(400, "Essa ordem não confere. Use valor-desc, valor-asc, data-desc ou data-asc.", "ordem_invalida");
    const onde = [], binds = [];
    const ufFiltro = ufNorm(q.get("uf"));
    if (q.get("uf") && !ufFiltro) throw new ErroApi(400, "Essa UF não confere.", "uf_invalida");
    if (ufFiltro) { onde.push("uf=?"); binds.push(ufFiltro); }
    if (q.get("municipio")) { onde.push("municipio=? COLLATE NOCASE"); binds.push(q.get("municipio").trim()); }
    const filtro = onde.length ? " WHERE " + onde.join(" AND ") : "";
    const regraArea = "Área pela unidade/órgão comprador do PNCP; sem indicação nela, pela categoria do processo; depois pelas palavras do objeto; sem segurança, Outras / não classificada. Classificação nossa, não oficial da prefeitura.";
    const vazio = { contratos: [], total: 0, total_sem_filtro_area: 0,
      uf: ufFiltro, municipio: q.get("municipio") ? q.get("municipio").trim() : null,
      total_valor_filtro: 0, areas: [], area_filtro: areaFiltro, ordem,
      regra_area: regraArea, limit: limite, offset: deslocamento,
      tem_mais: false, fontes: [], fontes_previstas: FONTES_OBSERVATORIO,
      atualizado_em: null,
      mensagem: "Ainda não há gasto de prefeitura importado aqui. Quando o robô trouxer dado da fonte oficial, ele aparece nesta lista com fonte e data." };
    let linhas, fontesLinhas;
    try {
      const comAreas = await colunasObservatorio(env);
      const colunas = "id, municipio, uf, orgao, fornecedor, objeto, valor, data_contrato, fonte, fonte_url, data_fonte, atualizado_em" +
        (comAreas ? ", unidade, categoria, area" : "");
      // Classificar/filtrar/ordenar exige olhar os contratos da cidade
      // inteira (janela de coleta municipal: centenas). Teto de leitura
      // alto e declarado; a página devolvida continua limitada.
      linhas = await qAll(env,
        `SELECT ${colunas} FROM observatorio_contratos${filtro} ORDER BY id DESC LIMIT 10000`,
        ...binds);
      fontesLinhas = await qAll(env,
        "SELECT DISTINCT fonte FROM observatorio_contratos" + filtro + " ORDER BY fonte", ...binds);
    } catch (e) {
      if (/no such table/i.test(String(e && e.message || e))) return responder(200, vazio);
      throw e;
    }
    if (!linhas.length) return responder(200, vazio);
    const classificados = linhas.map(c => {
      const guardada = AREA_ROTULOS[c.area] ? c.area : null;
      const calculada = guardada ? null :
        classificarArea(c.unidade, c.orgao, c.categoria, c.objeto);
      const area = guardada || calculada.area;
      return { ...c, unidade: c.unidade ?? null, categoria: c.categoria ?? null,
        area, area_rotulo: AREA_ROTULOS[area],
        area_base: guardada ? "importada" : calculada.base };
    });
    const porArea = new Map();
    for (const c of classificados) {
      const a = porArea.get(c.area) || { area: c.area, rotulo: c.area_rotulo,
        contratos: 0, total: 0 };
      a.contratos++; a.total = Math.round((a.total + (Number(c.valor) || 0)) * 100) / 100;
      porArea.set(c.area, a);
    }
    const areas = [...porArea.values()].sort((a, b) =>
      (a.area === "outras") - (b.area === "outras") ||
      b.contratos - a.contratos || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
    const filtrados = areaFiltro === "todas" ? classificados
      : classificados.filter(c => c.area === areaFiltro);
    const dataDe = c => String(c.data_contrato || "");
    // Contrato sem data vai para o fim nas duas ordens de data.
    const cmpData = (a, b, crescente) => {
      if (!dataDe(a) && !dataDe(b)) return 0;
      if (!dataDe(a)) return 1;
      if (!dataDe(b)) return -1;
      return crescente ? dataDe(a).localeCompare(dataDe(b))
        : dataDe(b).localeCompare(dataDe(a));
    };
    const ordenados = [...filtrados].sort((a, b) => {
      if (ordem === "valor-asc") return a.valor - b.valor || cmpData(a, b, false) || b.id - a.id;
      if (ordem === "data-desc") return cmpData(a, b, false) || b.valor - a.valor || b.id - a.id;
      if (ordem === "data-asc") return cmpData(a, b, true) || b.valor - a.valor || b.id - a.id;
      return b.valor - a.valor || cmpData(a, b, false) || b.id - a.id;
    });
    const pagina = ordenados.slice(deslocamento, deslocamento + limite);
    return responder(200, { contratos: pagina, total: filtrados.length,
      uf: ufFiltro, municipio: q.get("municipio") ? q.get("municipio").trim() : null,
      total_sem_filtro_area: classificados.length,
      total_valor_filtro: Math.round(
        filtrados.reduce((soma, c) => soma + (Number(c.valor) || 0), 0) * 100) / 100,
      areas, area_filtro: areaFiltro, ordem, regra_area: regraArea,
      limit: limite, offset: deslocamento,
      tem_mais: deslocamento + pagina.length < filtrados.length,
      fontes: fontesLinhas.map(x => x.fonte), fontes_previstas: FONTES_OBSERVATORIO,
      atualizado_em: classificados.reduce(
        (mx, c) => c.atualizado_em > (mx || "") ? c.atualizado_em : mx, null),
      ...(filtrados.length ? {} : { mensagem:
        "Nenhum contrato coletado nesta área. As outras áreas continuam nos filtros acima." }) });
  }
  if (metodo === "GET" && caminho === "/api/dinheiro") {
    // Agregados da tela Dinheiro importados pelo robô federal da
    // fonte oficial (emendas; ranking de empresas por contratos,
    // emendas e renúncias). Sem importação: null honesto por bloco,
    // nunca número inventado.
    const vazio = { emendas: null, empresas: null, atualizado_em: null,
      mensagem: "Ainda não há dado de dinheiro público importado aqui. Quando o robô trouxer da fonte oficial, aparece com fonte e data." };
    let linhas;
    try {
      linhas = await qAll(env,
        "SELECT chave, conteudo, atualizado_em FROM dados_publicos WHERE chave IN ('emendas','empresas')");
    } catch (e) {
      if (/no such table/i.test(String(e && e.message || e))) return responder(200, vazio);
      throw e;
    }
    if (!linhas.length) return responder(200, vazio);
    const saida = { emendas: null, empresas: null, atualizado_em: null };
    for (const linha of linhas) {
      try { saida[linha.chave] = JSON.parse(linha.conteudo); } catch {}
      if (!saida.atualizado_em || linha.atualizado_em > saida.atualizado_em)
        saida.atualizado_em = linha.atualizado_em;
    }
    return responder(200, saida);
  }
  if (metodo === "GET" && caminho === "/api/fichas") {
    // Fichas dos políticos exibidos, agregadas pelo robô federal das
    // fontes oficiais (emendas do autor, votos/cota da Câmara,
    // situação no TSE). Sem importação: null honesto, nunca selo
    // chutado. Ficha limpa/suja só com consulta oficial registrada
    // dentro do conteúdo importado.
    const vazio = { fichas: null, atualizado_em: null,
      mensagem: "Ainda não há ficha de político importada aqui. Quando o robô trouxer da fonte oficial, aparece com fonte e data." };
    let linha;
    try {
      const linhas = await qAll(env,
        "SELECT chave, conteudo, atualizado_em FROM dados_publicos WHERE chave IN ('fichas')");
      linha = linhas.find(x => x.chave === "fichas");
    } catch (e) {
      if (/no such table/i.test(String(e && e.message || e))) return responder(200, vazio);
      throw e;
    }
    if (!linha) return responder(200, vazio);
    let conteudo = null;
    try { conteudo = JSON.parse(linha.conteudo); } catch {}
    return responder(200, { fichas: conteudo ? conteudo.fichas : null,
      atualizado_em: linha.atualizado_em });
  }
  if (metodo === "GET" && caminho === "/api/meus-votos") {
    // Pautas em que a conta votou, nas três esferas, para o Espelho
    // nunca perder voto registrado. participacoes prova QUE votou,
    // sem a escolha — a escolha continua secreta e só aparece no
    // aparelho onde a pessoa votou (comprovante local).
    const usuario = await usuarioDaSessao(env, req);
    const linhas = await qAll(env,
      `SELECT p.*, pa.criado_em AS participacao_em
         FROM participacoes pa JOIN pautas p ON p.id=pa.pauta_id
        WHERE pa.usuario_id=? ORDER BY pa.criado_em DESC, p.id`,
      usuario.id);
    const placares = new Map(linhas.map(p =>
      [p.id, { pauta_id: p.id, favor: 0, contra: 0, total: 0 }]));
    if (linhas.length) {
      const marcadores = linhas.map(() => "?").join(",");
      for (const v of await qAll(env,
        `SELECT pauta_id, escolha, COUNT(*) AS n FROM votos
          WHERE pauta_id IN (${marcadores}) GROUP BY pauta_id, escolha`,
        ...linhas.map(p => p.id))) {
        const pl = placares.get(v.pauta_id);
        if (pl) { pl[v.escolha] = v.n; pl.total += v.n; }
      }
    }
    const pautas = linhas.map(p => ({
      ...pautaPublica(p, placares.get(p.id)),
      ja_votei: true, participacao_em: p.participacao_em }));
    const porEsfera = { federal: 0, estadual: 0, municipal: 0 };
    for (const pauta of pautas)
      if (porEsfera[pauta.nivel] != null) porEsfera[pauta.nivel]++;
    return responder(200, { pautas, total: pautas.length,
      por_esfera: porEsfera,
      mensagem: "A escolha de cada voto não volta do servidor: " +
        "participação e escolha ficam separadas para o voto " +
        "continuar secreto." });
  }
  if (metodo === "GET" && caminho === "/api/votos-politicos") {
    // Votos nominais de deputados estaduais / vereadores importados
    // pelo robô da esfera (dados_publicos, sem migração). A região
    // pedida precisa conferir com a do bloco: dado do Paraná/
    // Maringá nunca aparece como se fosse de outro lugar.
    const q = url.searchParams;
    const esfera = normalizarEsfera(q.get("esfera"));
    if (!esfera || esfera === "federal")
      throw new ErroApi(400,
        "Esfera não confere. Use estadual ou municipal.",
        "esfera_invalida");
    const uf = ufNorm(q.get("uf"));
    if (q.get("uf") && !uf)
      throw new ErroApi(400, "Essa UF não confere.", "uf_invalida");
    const municipio = municipioNorm(q.get("municipio"));
    if (q.get("municipio") && municipio === undefined)
      throw new ErroApi(400, "Esse município não parece certo.",
        "municipio_invalido");
    if (esfera === "estadual" && !uf)
      throw new ErroApi(400, "Diga a UF do estado.", "regiao_incompleta");
    if (esfera === "municipal" && (!uf || !municipio))
      throw new ErroApi(400, "Diga UF e município da cidade.",
        "regiao_incompleta");
    const chave = esfera === "estadual" ? "votos-estadual"
                                        : "votos-municipal";
    const vazio = { esfera, uf, municipio: municipio || null,
      bloco: null, atualizado_em: null,
      mensagem: "Ainda não há voto nominal coletado para esta " +
        "região. Quando o robô trouxer da fonte oficial, aparece " +
        "com fonte e data — dado de outro lugar não entra aqui." };
    let linha;
    try {
      linha = await q1(env,
        "SELECT chave, conteudo, atualizado_em FROM dados_publicos " +
        "WHERE chave=?", chave);
    } catch (e) {
      if (/no such table/i.test(String(e && e.message || e)))
        return responder(200, vazio);
      throw e;
    }
    if (!linha) return responder(200, vazio);
    let bloco = null;
    try { bloco = JSON.parse(linha.conteudo); } catch {}
    const mesmaRegiao = bloco && bloco.esfera === esfera &&
      String(bloco.uf || "").toUpperCase() === uf &&
      (esfera === "estadual" ||
       chaveMunicipio(uf, String(bloco.municipio || "")) ===
         chaveMunicipio(uf, municipio));
    if (!mesmaRegiao) return responder(200, vazio);
    return responder(200, { esfera, uf, municipio: municipio || null,
      bloco, atualizado_em: linha.atualizado_em });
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
    const regiao = validarRegiao(dados.uf, dados.municipio); // opcional
    const msgJaTemConta = "Esses dados já têm conta aqui. Se a conta é sua, entre com o código pelo e-mail ou celular.";
    const cpfHash = await hashSeguro(env, "cpf", cpf);
    const info = await colunasUsuarios(env);
    let id;
    try {
      if (info.novas) {
        const emailHash = await hashSeguro(env, "email", email);
        const celularHash = await hashSeguro(env, "celular", celular);
        // Leitura dual: conta antiga ainda em texto puro também barra o
        // duplicado (o índice único do hash sozinho não a enxergaria).
        const existente = await q1(env,
          "SELECT id FROM usuarios WHERE cpf_hash=? OR email_hash=? OR email=? OR celular_hash=? OR celular=? LIMIT 1",
          cpfHash, emailHash, email, celularHash, celular);
        if (existente) throw new ErroApi(409, msgJaTemConta, "ja_tem_conta");
        if ((regiao.uf || regiao.municipio) && !info.regiao)
          throw new ErroApi(503, "A região ainda está sendo liberada aqui. Crie a conta sem região e informe depois.", "regiao_indisponivel");
        const rc = info.regiao ? await gravarRegiao(env, regiao)
          : { uf_cifrado: null, municipio_cifrado: null, uf_hash: null, municipio_hash: null };
        const colunasRegiao = info.regiao ? ", uf_cifrado, municipio_cifrado, uf_hash, municipio_hash" : "";
        const valoresRegiao = info.regiao ? ",?,?,?,?" : "";
        const r = await run(env,
          `INSERT INTO usuarios (cpf_hash, cpf_mascarado, email, celular, email_cifrado, celular_cifrado, email_hash, celular_hash${colunasRegiao}, criado_em) VALUES (?,?,?,?,?,?,?,?${valoresRegiao},?)`,
          cpfHash, "***.***.***-" + cpf.slice(-2),
          valorLegado(info, "email", emailHash), valorLegado(info, "celular", celularHash),
          await cifrarContato(env, "email", email), await cifrarContato(env, "celular", celular),
          emailHash, celularHash,
          ...(info.regiao ? [rc.uf_cifrado, rc.municipio_cifrado, rc.uf_hash, rc.municipio_hash] : []),
          iso(agora()));
        id = r.meta.last_row_id;
      } else { // banco ainda sem a migração: comportamento antigo
        if (regiao.uf || regiao.municipio)
          throw new ErroApi(503, "A região ainda está sendo liberada aqui. Crie a conta sem região e informe depois.", "regiao_indisponivel");
        const r = await run(env,
          "INSERT INTO usuarios (cpf_hash, cpf_mascarado, email, celular, criado_em) VALUES (?,?,?,?,?)",
          cpfHash, "***.***.***-" + cpf.slice(-2), email, celular, iso(agora()));
        id = r.meta.last_row_id;
      }
    } catch (e) {
      if (e instanceof ErroApi) throw e;
      if (unico(e)) throw new ErroApi(409, msgJaTemConta, "ja_tem_conta");
      throw e;
    }
    const usuario = await buscarUsuario(env, id);
    const token = await criarSessao(env, id);
    let emailEnviado = false;
    try { emailEnviado = await criarCodigo(env, usuario, "verificar_email", "email", email, false); } catch {}
    try { await criarCodigo(env, usuario, "verificar_celular", "celular", celular, false); } catch {}
    const resp = { mensagem: "Conta criada. Mandamos um código para seu e-mail. " +
        "Confirme seu e-mail com o código para poder votar. Seu celular fica cadastrado e não pode se repetir em outra conta.",
      usuario: await dadosUsuario(env, usuario) };
    if (!emailEnviado) resp.aviso = "Não consegui mandar o código do e-mail agora. Peça de novo em instantes.";
    return responder(201, resp, { "Set-Cookie": cookieSessao(token) });
  }

  const achar = async identificador => {
    // Leitura dual: acha pelo hash (conta cifrada) ou pelo texto puro
    // (conta antiga ainda não migrada); achando, migra na hora.
    const info = await colunasUsuarios(env);
    const email = emailNorm(identificador);
    if (email) {
      const u = info.novas
        ? await q1(env, "SELECT * FROM usuarios WHERE email_hash=? OR email=?",
            await hashSeguro(env, "email", email), email)
        : await q1(env, "SELECT * FROM usuarios WHERE email=?", email);
      return [u ? await prepararUsuario(env, u) : null, "email", email];
    }
    const celular = celularNorm(identificador);
    if (celular) {
      const u = info.novas
        ? await q1(env, "SELECT * FROM usuarios WHERE celular_hash=? OR celular=?",
            await hashSeguro(env, "celular", celular), celular)
        : await q1(env, "SELECT * FROM usuarios WHERE celular=?", celular);
      return [u ? await prepararUsuario(env, u) : null, "celular", celular];
    }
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
    return responder(200, { mensagem: "Você entrou.",
      usuario: await dadosUsuario(env, usuario) },
      { "Set-Cookie": cookieSessao(await criarSessao(env, usuario.id)) });
  }
  if (metodo === "POST" && caminho === "/api/logout") {
    // Apaga a sessão do cookie e, se vier, a do header antigo também.
    const tokens = new Set();
    const doCookie = tokenDoPedido(req); if (doCookie) tokens.add(doCookie);
    const cab = req.headers.get("Authorization") || "";
    if (cab.startsWith("Bearer ")) tokens.add(cab.slice(7).trim());
    for (const t of tokens)
      await run(env, "DELETE FROM sessoes WHERE token_hash=?",
        await hashSeguro(env, "sessao", t));
    return responder(200, { mensagem: "Você saiu." }, { "Set-Cookie": cookieLimpar() });
  }
  if (metodo === "GET" && caminho === "/api/eu")
    return responder(200, await dadosUsuario(env, await usuarioDaSessao(env, req)));
  if (metodo === "POST" && caminho === "/api/regiao") {
    // Atualiza a região da conta logada. Campo ausente mantém o atual;
    // campo vazio/null apaga. Guardado cifrado + hash de contagem.
    const usuario = await usuarioDaSessao(env, req);
    const dados = await corpoJson(req);
    const info = await colunasUsuarios(env);
    if (!info.regiao)
      throw new ErroApi(503, "A região ainda está sendo liberada aqui. Tente de novo mais tarde.", "regiao_indisponivel");
    const atual = await regiaoDe(env, usuario);
    const regiao = validarRegiao(
      "uf" in dados ? dados.uf : atual.uf,
      "municipio" in dados ? dados.municipio : atual.municipio);
    const rc = await gravarRegiao(env, regiao);
    await run(env,
      "UPDATE usuarios SET uf_cifrado=?, municipio_cifrado=?, uf_hash=?, municipio_hash=? WHERE id=?",
      rc.uf_cifrado, rc.municipio_cifrado, rc.uf_hash, rc.municipio_hash, usuario.id);
    return responder(200, { mensagem: regiao.uf ? "Região guardada." : "Região apagada.",
      usuario: await dadosUsuario(env, await buscarUsuario(env, usuario.id)) });
  }

  if (metodo === "POST" && caminho === "/api/verificar") {
    const usuario = await usuarioDaSessao(env, req);
    const dados = await corpoJson(req);
    if (!["email", "celular"].includes(dados.canal))
      throw new ErroApi(400, "Diga se o código é do e-mail ou do celular.", "canal_invalido");
    await conferirCodigo(env, usuario, "verificar_" + dados.canal, dados.codigo || "");
    await run(env, `UPDATE usuarios SET ${dados.canal}_verificado_em=? WHERE id=?`, iso(agora()), usuario.id);
    const u = await buscarUsuario(env, usuario.id);
    const [pode] = situacaoVoto(u);
    // Verificação também (re)emite a sessão em cookie HttpOnly: quem
    // entrou pelo header antigo migra p/ cookie aqui, sem cair.
    return responder(200, { mensagem: pode ? "E-mail confirmado. Agora você pode votar."
      : "Canal confirmado.", usuario: await dadosUsuario(env, u) },
      { "Set-Cookie": cookieSessao(await criarSessao(env, u.id)) });
  }
  if (metodo === "POST" && caminho === "/api/verificar/reenviar") {
    const usuario = await usuarioDaSessao(env, req);
    const dados = await corpoJson(req);
    if (!["email", "celular"].includes(dados.canal))
      throw new ErroApi(400, "Diga se o código é do e-mail ou do celular.", "canal_invalido");
    const enviado = await criarCodigo(env, usuario, "verificar_" + dados.canal, dados.canal,
      await contato(env, usuario, dados.canal));
    if (dados.canal === "celular" && !enviado)
      return responder(200, { mensagem: "Por enquanto a confirmação é só pelo e-mail. " +
        "Seu celular já está cadastrado e não precisa de código nesta etapa.", enviado: false });
    return responder(200, { mensagem: `Código novo mandado para seu ${dados.canal === "email" ? "e-mail" : "celular"}.`, enviado });
  }
  if (metodo === "POST" && caminho === "/api/revalidar") {
    const usuario = await usuarioDaSessao(env, req);
    await criarCodigo(env, usuario, "verificar_email", "email", await contato(env, usuario, "email"));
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
    if (novo === await contato(env, usuario, dados.canal))
      throw new ErroApi(400, `Esse já é o seu ${dados.canal === "email" ? "e-mail" : "celular"} atual.`, "mesmo_valor");
    const info = await colunasUsuarios(env);
    try {
      if (info.novas) {
        const hash = await hashSeguro(env, dados.canal, novo);
        // Leitura dual: valor de conta antiga em texto puro também barra.
        const outro = await q1(env,
          `SELECT id FROM usuarios WHERE id<>? AND (${dados.canal}_hash=? OR ${dados.canal}=?) LIMIT 1`,
          usuario.id, hash, novo);
        if (outro) throw new ErroApi(409, "Esses dados já têm conta aqui.", "ja_tem_conta");
        await run(env,
          `UPDATE usuarios SET ${dados.canal}=?, ${dados.canal}_cifrado=?, ${dados.canal}_hash=?, ${dados.canal}_verificado_em=NULL WHERE id=?`,
          valorLegado(info, dados.canal, hash),
          await cifrarContato(env, dados.canal, novo), hash, usuario.id);
      } else { // banco ainda sem a migração: comportamento antigo
        await run(env, `UPDATE usuarios SET ${dados.canal}=?, ${dados.canal}_verificado_em=NULL WHERE id=?`,
          novo, usuario.id);
      }
    } catch (e) {
      if (e instanceof ErroApi) throw e;
      if (unico(e)) throw new ErroApi(409, "Esses dados já têm conta aqui.", "ja_tem_conta");
      throw e;
    }
    const u = await buscarUsuario(env, usuario.id);
    let enviado = false;
    try { enviado = await criarCodigo(env, u, "verificar_" + dados.canal, dados.canal, novo, false); } catch {}
    const resp = { mensagem: dados.canal === "email"
      ? "Trocado. Mandamos um código para o novo e-mail. Você volta a votar depois de confirmar."
      : "Celular trocado e cadastrado. Por enquanto a confirmação para votar é só pelo e-mail.",
      usuario: await dadosUsuario(env, u) };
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
    if (!await segredoConfere(req.headers.get("x-admin-secret") || "", env.ADMIN_SECRET))
      throw new ErroApi(403, "Não autorizado.", "nao_autorizado");
    const dados = await corpoJson(req);
    const [usuario] = await achar(dados.identificador || "");
    if (!usuario) throw new ErroApi(404, "Conta não achada.", "nao_achado");
    await run(env, "UPDATE usuarios SET celular_verificado_em=? WHERE id=?", iso(agora()), usuario.id);
    return responder(200, { mensagem: "Celular confirmado manualmente.",
      usuario: await dadosUsuario(env, await buscarUsuario(env, usuario.id), false) });
  }

  // Importação do Observatório pelo robô (só ADMIN_SECRET). Cada item
  // exige fonte + data da fonte: sem origem oficial declarada, não
  // entra. Upsert por chave_externa (id do contrato na fonte).
  if (metodo === "POST" && caminho === "/api/admin/observatorio") {
    if (!await segredoConfere(req.headers.get("x-admin-secret") || "", env.ADMIN_SECRET))
      throw new ErroApi(403, "Não autorizado.", "nao_autorizado");
    const dados = await corpoJson(req, 1000000);
    const itens = dados.contratos;
    if (!Array.isArray(itens) || !itens.length || itens.length > 500)
      throw new ErroApi(400, "Mande de 1 a 500 contratos por vez, em {contratos:[...]}.", "lote_invalido");
    const limpos = itens.map((c, i) => {
      const regiao = validarRegiao(c && c.uf, c && c.municipio);
      const valor = Number(c && c.valor);
      const objeto = String((c && c.objeto) || "").trim().slice(0, 500);
      const fonte = String((c && c.fonte) || "").trim().slice(0, 200);
      const dataFonte = String((c && c.data_fonte) || "").trim().slice(0, 30);
      if (!regiao.uf || !regiao.municipio || !objeto || !fonte || !dataFonte ||
          !Number.isFinite(valor) || valor < 0)
        throw new ErroApi(400, `Contrato ${i + 1} incompleto: precisa uf, municipio, objeto, valor, fonte e data_fonte.`, "contrato_invalido");
      const fonteUrl = c.fonte_url ? String(c.fonte_url).trim().slice(0, 500) : null;
      if (fonteUrl && !/^https:\/\//.test(fonteUrl))
        throw new ErroApi(400, `Contrato ${i + 1}: fonte_url precisa ser https.`, "contrato_invalido");
      const area = c.area ? String(c.area).trim().toLowerCase() : null;
      if (area && !AREA_ROTULOS[area])
        throw new ErroApi(400, `Contrato ${i + 1}: área não confere.`, "area_invalida");
      return { chave_externa: c.chave_externa ? String(c.chave_externa).trim().slice(0, 200) : null,
        municipio: regiao.municipio, uf: regiao.uf,
        orgao: c.orgao ? String(c.orgao).trim().slice(0, 200) : null,
        unidade: c.unidade ? String(c.unidade).trim().slice(0, 200) : null,
        categoria: c.categoria ? String(c.categoria).trim().slice(0, 100) : null,
        // Sem área do robô, classifica aqui pela mesma regra.
        area: area || classificarArea(c.unidade, c.orgao, c.categoria, objeto).area,
        fornecedor: c.fornecedor ? String(c.fornecedor).trim().slice(0, 200) : null,
        objeto, valor,
        data_contrato: c.data_contrato ? String(c.data_contrato).trim().slice(0, 30) : null,
        fonte, fonte_url: fonteUrl, data_fonte: dataFonte };
    });
    const comAreas = await colunasObservatorio(env);
    let inseridos = 0, atualizados = 0;
    for (const c of limpos) {
      // Sem as colunas de área, a unidade fica junto do órgão para a
      // classificação na leitura não perder a secretaria compradora.
      const orgaoGuardado = comAreas || !c.unidade ? c.orgao
        : (c.orgao && c.orgao.includes(c.unidade) ? c.orgao
           : [c.unidade, c.orgao].filter(Boolean).join(" · ").slice(0, 200));
      const existente = c.chave_externa
        ? await q1(env, "SELECT id FROM observatorio_contratos WHERE chave_externa=?", c.chave_externa)
        : null;
      if (existente) {
        if (comAreas) await run(env,
          "UPDATE observatorio_contratos SET municipio=?, uf=?, orgao=?, unidade=?, categoria=?, area=?, fornecedor=?, objeto=?, valor=?, data_contrato=?, fonte=?, fonte_url=?, data_fonte=?, atualizado_em=? WHERE id=?",
          c.municipio, c.uf, orgaoGuardado, c.unidade, c.categoria, c.area,
          c.fornecedor, c.objeto, c.valor, c.data_contrato,
          c.fonte, c.fonte_url, c.data_fonte, iso(agora()), existente.id);
        else await run(env,
          "UPDATE observatorio_contratos SET municipio=?, uf=?, orgao=?, fornecedor=?, objeto=?, valor=?, data_contrato=?, fonte=?, fonte_url=?, data_fonte=?, atualizado_em=? WHERE id=?",
          c.municipio, c.uf, orgaoGuardado, c.fornecedor, c.objeto, c.valor, c.data_contrato,
          c.fonte, c.fonte_url, c.data_fonte, iso(agora()), existente.id);
        atualizados++;
      } else {
        if (comAreas) await run(env,
          "INSERT INTO observatorio_contratos (chave_externa, municipio, uf, orgao, unidade, categoria, area, fornecedor, objeto, valor, data_contrato, fonte, fonte_url, data_fonte, criado_em, atualizado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          c.chave_externa, c.municipio, c.uf, orgaoGuardado, c.unidade, c.categoria, c.area,
          c.fornecedor, c.objeto, c.valor,
          c.data_contrato, c.fonte, c.fonte_url, c.data_fonte, iso(agora()), iso(agora()));
        else await run(env,
          "INSERT INTO observatorio_contratos (chave_externa, municipio, uf, orgao, fornecedor, objeto, valor, data_contrato, fonte, fonte_url, data_fonte, criado_em, atualizado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
          c.chave_externa, c.municipio, c.uf, orgaoGuardado, c.fornecedor, c.objeto, c.valor,
          c.data_contrato, c.fonte, c.fonte_url, c.data_fonte, iso(agora()), iso(agora()));
        inseridos++;
      }
    }
    return responder(200, { mensagem: "Observatório atualizado.", inseridos, atualizados });
  }

  // Importação de pautas pelo robô (só ADMIN_SECRET), a partir de
  // proposições oficiais. Upsert por esfera + id_oficial: pauta que já
  // existe é atualizada no lugar — votos e participações nunca são
  // apagados nem mexidos aqui. Sem fonte/data, não entra.
  if (metodo === "POST" && caminho === "/api/admin/pautas") {
    if (!await segredoConfere(req.headers.get("x-admin-secret") || "", env.ADMIN_SECRET))
      throw new ErroApi(403, "Não autorizado.", "nao_autorizado");
    if (!await colunasPautas(env))
      throw new ErroApi(503, "Banco ainda sem a migração de pautas. Rode migracao-pautas.sql antes de importar.", "migracao_pendente");
    const dados = await corpoJson(req, 1000000);
    const itens = dados.pautas;
    if (!Array.isArray(itens) || !itens.length || itens.length > 500)
      throw new ErroApi(400, "Mande de 1 a 500 pautas por vez, em {pautas:[...]}.", "lote_invalido");
    const SITUACOES = new Set(["aberta", "encerrada", "adiada", "aprovada", "rejeitada", "arquivada"]);
    const limpas = itens.map((p, i) => {
      const esfera = normalizarEsfera(p && p.esfera);
      const idOficial = p && p.id_oficial != null ? String(p.id_oficial).trim().slice(0, 100) : "";
      const titulo = String((p && p.titulo) || "").trim().slice(0, 300);
      const fonte = String((p && p.fonte) || "").trim().slice(0, 300);
      const dataFonte = String((p && p.data_fonte) || "").trim().slice(0, 30);
      if (!esfera || !idOficial || !titulo || !fonte || !dataFonte)
        throw new ErroApi(400, `Pauta ${i + 1} incompleta: precisa id_oficial, esfera, titulo, fonte e data_fonte.`, "pauta_invalida");
      const regiao = validarRegiao(p.uf, p.municipio);
      if (esfera === "estadual" && !regiao.uf)
        throw new ErroApi(400, `Pauta ${i + 1}: pauta estadual precisa de uf.`, "pauta_invalida");
      if (esfera === "municipal" && (!regiao.uf || !regiao.municipio))
        throw new ErroApi(400, `Pauta ${i + 1}: pauta municipal precisa de uf e municipio.`, "pauta_invalida");
      const situacao = p.situacao ? String(p.situacao).trim().toLowerCase() : "aberta";
      if (!SITUACOES.has(situacao))
        throw new ErroApi(400, `Pauta ${i + 1}: situacao não confere.`, "pauta_invalida");
      const fonteUrl = p.fonte_url ? String(p.fonte_url).trim().slice(0, 500) : null;
      if (fonteUrl && !/^https:\/\//.test(fonteUrl))
        throw new ErroApi(400, `Pauta ${i + 1}: fonte_url precisa ser https.`, "pauta_invalida");
      const dataPrevista = p.data_prevista ? String(p.data_prevista).trim().slice(0, 30) : null;
      if (dataPrevista && Number.isNaN(Date.parse(dataPrevista)))
        throw new ErroApi(400, `Pauta ${i + 1}: data_prevista não é uma data.`, "pauta_invalida");
      return { esfera, id_oficial: idOficial, titulo,
        texto: String(p.texto || "").trim().slice(0, 4000), fonte, data_fonte: dataFonte,
        prazo: String(p.prazo || "").trim().slice(0, 200),
        uf: esfera === "federal" ? null : regiao.uf,
        municipio: esfera === "municipal" ? regiao.municipio : null,
        tema: p.tema ? String(p.tema).trim().slice(0, 120) : null,
        fonte_url: fonteUrl, data_prevista: dataPrevista, situacao,
        ativa: p.ativa != null ? (p.ativa ? 1 : 0) : (situacao === "aberta" ? 1 : 0) };
    });
    let inseridas = 0, atualizadas = 0;
    for (const p of limpas) {
      const existente = await q1(env,
        "SELECT id FROM pautas WHERE esfera=? AND id_oficial=?", p.esfera, p.id_oficial);
      if (existente) {
        await run(env,
          "UPDATE pautas SET titulo=?, texto=?, fonte=?, data_fonte=?, prazo=?, uf=?, municipio=?, tema=?, fonte_url=?, data_prevista=?, situacao=?, ativa=? WHERE id=?",
          p.titulo, p.texto, p.fonte, p.data_fonte, p.prazo, p.uf, p.municipio, p.tema,
          p.fonte_url, p.data_prevista, p.situacao, p.ativa, existente.id);
        atualizadas++;
      } else {
        const id = (p.esfera + "-" + p.id_oficial).replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 120);
        await run(env,
          "INSERT INTO pautas (id, esfera, titulo, texto, fonte, data_fonte, prazo, ativa, criado_em, uf, municipio, tema, fonte_url, data_prevista, situacao, id_oficial) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          id, p.esfera, p.titulo, p.texto, p.fonte, p.data_fonte, p.prazo, p.ativa,
          iso(agora()), p.uf, p.municipio, p.tema, p.fonte_url, p.data_prevista,
          p.situacao, p.id_oficial);
        inseridas++;
      }
    }
    return responder(200, { mensagem: "Pautas importadas.", inseridas, atualizadas });
  }

  // Importação dos agregados da tela Dinheiro, das fichas e dos
  // votos nominais estadual/municipal pelos robôs de esfera (só
  // ADMIN_SECRET). Chave fechada e conteúdo objeto com fonte/data
  // dentro; upsert por chave substitui o agregado anterior inteiro.
  // Sem migração: dados_publicos já existe (migracao-dinheiro.sql).
  if (metodo === "POST" && caminho === "/api/admin/dados") {
    if (!await segredoConfere(req.headers.get("x-admin-secret") || "", env.ADMIN_SECRET))
      throw new ErroApi(403, "Não autorizado.", "nao_autorizado");
    const dados = await corpoJson(req, 1000000);
    const itens = dados.itens;
    if (!Array.isArray(itens) || !itens.length || itens.length > 10)
      throw new ErroApi(400, "Mande de 1 a 10 blocos por vez, em {itens:[{chave,conteudo}]}.", "lote_invalido");
    const limpos = itens.map((item, i) => {
      const chave = String((item && item.chave) || "").trim();
      if (!["emendas", "empresas", "fichas", "votos-estadual",
            "votos-municipal"].includes(chave) ||
          !item.conteudo || typeof item.conteudo !== "object" ||
          Array.isArray(item.conteudo))
        throw new ErroApi(400, `Bloco ${i + 1} inválido: chave precisa ser emendas, empresas, fichas, votos-estadual ou votos-municipal, com conteudo objeto.`, "bloco_invalido");
      const conteudo = JSON.stringify(item.conteudo);
      const limiteBloco = chave.startsWith("votos-") ? 600000 : 200000;
      if (conteudo.length > limiteBloco)
        throw new ErroApi(400, `Bloco ${i + 1} grande demais para agregado.`, "bloco_invalido");
      return { chave, conteudo };
    });
    try {
      for (const item of limpos)
        await run(env,
          "INSERT INTO dados_publicos (chave, conteudo, atualizado_em) VALUES (?,?,?) ON CONFLICT(chave) DO UPDATE SET conteudo=excluded.conteudo, atualizado_em=excluded.atualizado_em",
          item.chave, item.conteudo, iso(agora()));
    } catch (e) {
      if (/no such table/i.test(String(e && e.message || e)))
        throw new ErroApi(503, "Banco ainda sem a migração da tela Dinheiro. Rode migracao-dinheiro.sql antes de importar.", "migracao_pendente");
      throw e;
    }
    return responder(200, { mensagem: "Dados públicos atualizados.",
      blocos: limpos.map(i => i.chave) });
  }

  throw new ErroApi(404, "Não achei isso aqui.", "nao_achado");
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) {
      if (env.ASSETS) {
        const resp = await env.ASSETS.fetch(req);
        // Página HTML sai com CSP + cabeçalhos de segurança. HTML e
        // sw.js saem SEM cache HTTP (no-cache): versão nova publicada
        // precisa aparecer na próxima abertura, nunca presa no cache
        // do aparelho (correção 28/12/2026). Estático comum passa
        // como veio (o service worker atualiza em segundo plano).
        const ehHtml = (resp.headers.get("Content-Type") || "").includes("text/html");
        const ehSw = url.pathname.endsWith("/sw.js");
        if (ehHtml || ehSw) {
          const comCabecalhos = new Response(resp.body, resp);
          if (ehHtml)
            for (const [nome, valor] of Object.entries(CABECALHOS_SEGURANCA))
              comCabecalhos.headers.set(nome, valor);
          comCabecalhos.headers.set("Cache-Control", "no-cache");
          return comCabecalhos;
        }
        return resp;
      }
      return new Response("Exército do Povo", { headers: {
        "Content-Type": "text/plain; charset=utf-8", ...CABECALHOS_SEGURANCA } });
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
