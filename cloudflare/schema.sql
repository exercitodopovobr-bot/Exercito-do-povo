-- Exército do Povo — banco D1 (Cloudflare)
-- Cole este arquivo inteiro no console do D1 (aba Console) e execute.
-- Regras: 1 CPF = 1 e-mail = 1 celular; CPF só em hash; voto secreto
-- separado da identidade (participacoes prova QUE votou, sem a escolha;
-- votos guarda só pauta + escolha + hash do comprovante).

CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cpf_hash TEXT NOT NULL UNIQUE,
  cpf_mascarado TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  celular TEXT NOT NULL UNIQUE,
  email_verificado_em TEXT,
  celular_verificado_em TEXT,
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS codigos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  finalidade TEXT NOT NULL,
  canal TEXT NOT NULL,
  codigo_hash TEXT NOT NULL,
  expira_em TEXT NOT NULL,
  tentativas INTEGER NOT NULL DEFAULT 0,
  usado_em TEXT,
  criado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_codigos_usuario ON codigos(usuario_id, finalidade, id);

CREATE TABLE IF NOT EXISTS sessoes (
  token_hash TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  expira_em TEXT NOT NULL,
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pautas (
  id TEXT PRIMARY KEY,
  esfera TEXT NOT NULL,
  titulo TEXT NOT NULL,
  texto TEXT NOT NULL,
  fonte TEXT NOT NULL,
  data_fonte TEXT NOT NULL,
  prazo TEXT NOT NULL,
  ativa INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS participacoes (
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  pauta_id TEXT NOT NULL REFERENCES pautas(id),
  criado_em TEXT NOT NULL,
  PRIMARY KEY (usuario_id, pauta_id)
);

CREATE TABLE IF NOT EXISTS votos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pauta_id TEXT NOT NULL REFERENCES pautas(id),
  escolha TEXT NOT NULL CHECK (escolha IN ('favor','contra')),
  comprovante_hash TEXT NOT NULL UNIQUE,
  criado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_votos_pauta ON votos(pauta_id);

CREATE TABLE IF NOT EXISTS correcoes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  onde TEXT NOT NULL,
  texto TEXT NOT NULL,
  contato TEXT,
  situacao TEXT NOT NULL DEFAULT 'recebido',
  criado_em TEXT NOT NULL
);

-- Pautas reais (mesmas do backend Python; fonte consultada em 24/12/2026)
INSERT OR IGNORE INTO pautas (id, esfera, titulo, texto, fonte, data_fonte, prazo, ativa, criado_em) VALUES
('ia','MEU PAÍS · PL 2.338/2023','Criar regras para a inteligência artificial no Brasil?',
 'O projeto regulamenta o uso de IA no país e cria um sistema nacional para fiscalizar. Já foi aprovado no Senado em 2024. Na Câmara, a urgência foi aprovada em 16/12/2026 por 298 votos a 154, mas a votação do texto foi adiada para fevereiro de 2027. Dá tempo de o povo votar antes.',
 'Fonte: Câmara dos Deputados — pauta e resultado do Plenário de 16 e 21/12/2026, consultado em 24/12/2026',
 '2026-12-24','Votação prevista p/ fev/2027',1,'2026-12-24T00:00:00.000Z'),
('reparo','MEU PAÍS · PL 805/2024','Proibir produto feito para quebrar cedo (obsolescência programada)?',
 'O projeto cria o direito ao conserto: fabricante não pode reduzir de propósito a vida útil do produto. A Câmara aprovou em 21/12/2026 e o texto foi à sanção do presidente. A multa máxima para quem desrespeitar caiu de R$ 50 milhões para R$ 50 mil.',
 'Fonte: Câmara dos Deputados — pauta e resultado do Plenário de 21/12/2026, consultado em 24/12/2026',
 '2026-12-24','Aprovado em 21/12/2026',1,'2026-12-24T00:00:00.000Z');
