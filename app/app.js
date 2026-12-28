"use strict";
/* Exército do Povo — versão de lançamento (28/12/2026).
   Ligado ao backend no mesmo endereço (/api): cadastro verificado só
   por e-mail, sessão por cookie HttpOnly (nenhum token guardado no
   aparelho), voto secreto e placar do povo de verdade.
   Se /api/saude não responder, a faixa diz FORA DO AR e o app vira só
   leitura dos dados oficiais embutidos — sem contradição.
   Pauta só entra com fonte oficial (robô -> /api/pautas); nada inventado. */

const $ = (s, el) => (el || document).querySelector(s);
const view = $("#view"), topSub = $("#topSub"), backBtn = $("#backBtn");

/* ---------- pautas reais (fonte e data em cada uma) ---------- */
/* Esfera estruturada: nivel ("federal" | "estadual" | "municipal") +
   local ("Brasil" | "Paraná" | "Maringá" | "Paiçandu"). O campo `esfera`
   continua sendo o texto exibido no selo, para compatibilidade com o
   banco/worker (coluna esfera em texto) e com os ids já existentes.
   Decisão de 28/12/2026: as três esferas estão ATIVAS. Pauta estadual ou
   municipal só entra quando vier de fonte oficial (robô -> /api/pautas);
   sem pauta coletada, a tela diz isso honestamente, sem inventar. */
const PAUTAS = [
  { id:"ia", nivel:"federal", local:"Brasil", tema:"Tecnologia",
    situacao:"aberta", previstaRotulo:"fevereiro de 2027",
    esfera:"MEU PAÍS · PL 2.338/2023", prazo:"Votação prevista p/ fev/2027",
    titulo:"Criar regras para a inteligência artificial no Brasil?",
    texto:"O projeto regulamenta o uso de IA no país e cria um sistema nacional para fiscalizar. Já foi aprovado no Senado em 2024. Na Câmara, a urgência foi aprovada em 16/12/2026 por 298 votos a 154, mas a votação do texto foi adiada para fevereiro de 2027. Dá tempo de o povo votar antes.",
    fonte:"Câmara dos Deputados — pauta e resultado do Plenário de 16 e 21/12/2026",
    fonteUrl:"https://dadosabertos.camara.leg.br", fonteData:"24/12/2026",
    votos:0, favor:0, real:true },
  { id:"reparo", nivel:"federal", local:"Brasil", tema:"Consumidor",
    situacao:"encerrada", encerradaEm:"21/12/2026",
    resultadoOficial:"Aprovado pela Câmara dos Deputados em 21/12/2026 e enviado à sanção do presidente. A multa máxima para quem desrespeitar caiu de R$ 50 milhões para R$ 50 mil.",
    esfera:"MEU PAÍS · PL 805/2024", prazo:"Aprovado em 21/12/2026",
    titulo:"Proibir produto feito para quebrar cedo (obsolescência programada)?",
    texto:"O projeto cria o direito ao conserto: fabricante não pode reduzir de propósito a vida útil do produto. A Câmara aprovou em 21/12/2026 e o texto foi à sanção do presidente. A multa máxima para quem desrespeitar caiu de R$ 50 milhões para R$ 50 mil.",
    fonte:"Câmara dos Deputados — pauta e resultado do Plenário de 21/12/2026",
    fonteUrl:"https://dadosabertos.camara.leg.br", fonteData:"24/12/2026",
    votos:0, favor:0, real:true }
];

/* As três esferas, ativas. `fonteUrl` é o endereço oficial onde a pessoa
   acompanha a pauta quando ainda não há pauta coletada aqui. */
const ESFERAS = [
  { nivel:"federal", rotulo:"Meu país", local:"Brasil",
    quem:"Presidente, deputados federais e senadores",
    decide:"Leis do país inteiro, orçamento da União, INSS, imposto de renda, Forças Armadas.",
    fonteNome:"Câmara dos Deputados — dados abertos",
    fonteUrl:"https://dadosabertos.camara.leg.br" },
  { nivel:"estadual", rotulo:"Meu estado", local:"Paraná",
    quem:"Governador e deputados estaduais",
    decide:"Polícia Militar e Civil, hospital estadual, ensino médio, estradas estaduais e as leis do Paraná, votadas na Assembleia Legislativa (ALEP).",
    fonteNome:"Assembleia Legislativa do Paraná (ALEP) — dados abertos",
    fonteUrl:"https://transparencia.assembleia.pr.leg.br/servicos/dados-abertos" },
  { nivel:"municipal", rotulo:"Minha cidade", local:"Maringá e Paiçandu",
    quem:"Prefeito e vereadores",
    decide:"Posto de saúde e UPA, creche e escola municipal, rua e iluminação, coleta de lixo — e as leis da cidade, votadas na Câmara de Vereadores.",
    fonteNome:"Câmara de Maringá (SAPL)",
    fonteUrl:"https://sapl.cmm.pr.gov.br" }
];
const CIDADES = [
  { local:"Maringá", fonteNome:"Câmara Municipal de Maringá — SAPL (matérias e vereadores)",
    fonteUrl:"https://sapl.cmm.pr.gov.br",
    coleta:"o robô coleta as matérias do SAPL da Câmara de Maringá" },
  { local:"Paiçandu", fonteNome:"Câmara Municipal de Paiçandu — site oficial",
    fonteUrl:"https://cmpaicandu.pr.gov.br",
    coleta:"a Câmara de Paiçandu ainda não publica dado aberto legislativo que o robô consiga coletar (pesquisado em 28/12/2026); a esfera está pronta para receber assim que houver fonte" }
];
const esferaInfo = nivel => ESFERAS.find(e => e.nivel === nivel) || ESFERAS[0];

/* Votação nominal REAL da urgência do PL 2.338/2023 (REQ 4689/2026),
   Plenário da Câmara, 16/12/2026: Sim 298, Não 154, Abstenção 2,
   Presidência (Artigo 17, não vota) 1. Lista nominal dos dados oficiais
   da Câmara dos Deputados, consultada em 24/12/2026. Formato:
   "Nome|PARTIDO/UF|voto" (S=Sim, N=Não, A=Abstenção, P=Presidência). */
const VOTOS_IA = [
  "AJ Albuquerque|PP/CE|S", "Acácio Favacho|MDB/AP|S", "Adail Filho|MDB/AM|S", "Adolfo Viana|PSDB/BA|S",
  "Adriana Ventura|NOVO/SP|N", "Adriano do Baldy|PP/GO|S", "Afonso Florence|PT/BA|S", "Afonso Hamm|PP/RS|N",
  "Afonso Motta|PDT/RS|S", "Aguinaldo Ribeiro|PP/PB|S", "Airton Faleiro|PT/PA|S", "Alberto Fraga|PL/DF|N",
  "Albuquerque|REPUBLICANOS/RR|S", "Alceu Moreira|MDB/RS|N", "Alencar Santana|PT/SP|S", "Alex Manente|CIDADANIA/SP|S",
  "Alexandre Guimarães|MDB/TO|N", "Alexandre Leite|UNIÃO/SP|S", "Alfredo Gaspar|PL/AL|N", "Alice Portugal|PCdoB/BA|S",
  "Aline Gurgel|UNIÃO/AP|S", "Aluisio Mendes|REPUBLICANOS/MA|S", "Amanda Gentil|PP/MA|S", "Amaro Neto|PP/ES|S",
  "Ana Paula Leão|PP/MG|N", "Ana Paula Lima|PT/SC|S", "Ana Pimentel|PT/MG|S", "Andreia Siqueira|PSB/PA|S",
  "André Abdon|PP/AP|S", "André Fernandes|PL/CE|N", "André Ferreira|PL/PE|N", "André Figueiredo|PDT/CE|S",
  "André Janones|REDE/MG|S", "Antonio Andrade|PSDB/TO|S", "Antonio Carlos Rodrigues|PODE/SP|S", "Antônia Lúcia|MDB/AC|S",
  "Antônio Doido|MDB/PA|S", "Any Ortiz|PP/RS|N", "Arlindo Chinaglia|PT/SP|S", "Augusto Coutinho|REPUBLICANOS/PE|S",
  "Aureo Ribeiro|SOLIDARIEDADE/RJ|S", "Bacelar|PV/BA|S", "Bandeira de Mello|PV/RJ|S", "Bebeto|PP/RJ|S",
  "Benedita da Silva|PT/RJ|S", "Benes Leocádio|UNIÃO/RN|S", "Beto Pereira|REPUBLICANOS/MS|S", "Beto Preto|PSD/PR|N",
  "Beto Richa|PSDB/PR|S", "Bia Kicis|PL/DF|N", "Bibo Nunes|PL/RS|N", "Bohn Gass|PT/RS|S",
  "Bruno Farias|REPUBLICANOS/MG|S", "Bruno Ganem|PODE/SP|S", "Cabo Gilberto Silva|PL/PB|N", "Camila Jara|PT/MS|S",
  "Capitão Alberto Neto|PL/AM|N", "Capitão Alden|PL/BA|N", "Capitão Augusto|PL/SP|N", "Carla Dickson|PL/RN|N",
  "Carlos Chiodini|MDB/SC|S", "Carlos Gomes|REPUBLICANOS/RS|S", "Carlos Henrique Gaguim|UNIÃO/TO|S", "Carlos Jordy|PL/RJ|N",
  "Carlos Sampaio|PSD/SP|N", "Carlos Veras|PT/PE|S", "Carlos Zarattini|PT/SP|S", "Carol Dartora|PT/PR|S",
  "Caroline de Toni|PL/SC|N", "Castro Neto|MDB/PI|S", "Celso Russomanno|REPUBLICANOS/SP|S", "Celso Sabino|PDT/PA|S",
  "Cezinha de Madureira|PL/SP|S", "Charles Fernandes|PSD/BA|S", "Chico Alencar|PSOL/RJ|S", "Chris Tonietto|PL/RJ|N",
  "Clarissa Tércio|PP/PE|N", "Cleber Verde|MDB/MA|S", "Clodoaldo Magalhães|PV/PE|S", "Cobalchini|MDB/SC|N",
  "Coronel Assis|PL/MT|N", "Coronel Chrisóstomo|PL/RO|N", "Coronel Fernanda|PL/MT|N", "Coronel Meira|PL/PE|N",
  "Coronel Ulysses|UNIÃO/AC|S", "Covatti Filho|PP/RS|N", "Cristiane Lopes|PODE/RO|N", "Célio Silveira|MDB/GO|S",
  "Célio Studart|PSD/CE|N", "Da Vitoria|PP/ES|N", "Dagoberto Nogueira|PP/MS|S", "Daiana Santos|PCdoB/RS|S",
  "Dal Barreto|UNIÃO/BA|S", "Damião Feliciano|UNIÃO/PB|S", "Dandara|PT/MG|S", "Dani Cunha|PL/RJ|N",
  "Daniel Agrobom|PSD/GO|N", "Daniel Almeida|PCdoB/BA|S", "Daniel Barbosa|PP/AL|S", "Daniel Freitas|PL/SC|N",
  "Daniel Trzeciak|PSDB/RS|N", "Daniela Reinehr|PL/SC|N", "Daniela do Waguinho|REPUBLICANOS/RJ|S", "David Soares|PODE/SP|N",
  "Defensor Stélio Dener|UNIÃO/RR|S", "Delegada Adriana Accorsi|PT/GO|S", "Delegada Katarina|PSD/SE|N", "Delegado Bruno Lima|PODE/SP|S",
  "Delegado Caveira|PL/PA|N", "Delegado Fabio Costa|PP/AL|N", "Delegado Marcelo Freitas|UNIÃO/MG|S", "Delegado Matheus Laiola|UNIÃO/PR|S",
  "Delegado Palumbo|PODE/SP|N", "Delegado Paulo Bilynskyj|PL/SP|N", "Denise Pessôa|PT/RS|S", "Detinha|PL/MA|N",
  "Diego Andrade|PSD/MG|S", "Diego Coronel|REPUBLICANOS/BA|S", "Diego Garcia|UNIÃO/PR|S", "Dilceu Sperafico|PP/PR|S",
  "Dilvanda Faro|PT/PA|S", "Dimas Fabiano|PP/MG|S", "Dimas Gadelha|PT/RJ|S", "Domingos Neto|PSD/CE|S",
  "Domingos Sávio|PL/MG|N", "Dorinaldo Malafaia|PDT/AP|S", "Doutor Luizinho|PP/RJ|S", "Dr Flávio|PL/RJ|N",
  "Dr. Daniel Soranz|PSD/RJ|S", "Dr. Fernando Máximo|PL/RO|N", "Dr. Francisco|PT/PI|S", "Dr. Frederico|PL/MG|N",
  "Dr. Ismael Alexandrino|PSD/GO|S", "Dr. Jaziel|PL/CE|N", "Dr. Luiz Ovando|PP/MS|N", "Dr. Victor Linhalis|PSB/ES|S",
  "Dr. Zacharias Calil|MDB/GO|N", "Duarte Jr.|AVANTE/MA|N", "Duda Salabert|PSOL/MG|S", "Eduardo Bismarck|PV/CE|S",
  "Eduardo Velloso|SOLIDARIEDADE/AC|N", "Eduardo da Fonte|PP/PE|S", "Elcione Barbalho|MDB/PA|S", "Eli Borges|REPUBLICANOS/TO|N",
  "Elmar Nascimento|UNIÃO/BA|S", "Emanuel Pinheiro Neto|PSD/MT|N", "Enfermeira Rejane|PCdoB/RJ|S", "Eriberto Medeiros|PSB/PE|S",
  "Erika Hilton|PSOL/SP|S", "Erika Kokay|PT/DF|S", "Eros Biondini|PL/MG|N", "Euclydes Pettersen|REPUBLICANOS/MG|S",
  "Evair Vieira de Melo|REPUBLICANOS/ES|N", "Fabio Garcia|UNIÃO/MT|N", "Fabio Reis|PSD/SE|S", "Fabio Schiochet|UNIÃO/SC|S",
  "Fausto Jr.|UNIÃO/AM|S", "Fausto Pinato|UNIÃO/SP|S", "Felipe Becari|PODE/SP|S", "Felipe Carreras|PSB/PE|S",
  "Felipe Francischini|PODE/PR|N", "Fernanda Melchionna|PSOL/RS|S", "Fernanda Pessoa|PSD/CE|N", "Fernando Coelho Filho|UNIÃO/PE|S",
  "Fernando Mineiro|PT/RN|S", "Fernando Monteiro|PSD/PE|N", "Fernando Rodolfo|PRD/PE|S", "Filipe Barros|PL/PR|N",
  "Filipe Martins|PL/TO|N", "Florentino Neto|PT/PI|S", "Flávia Morais|MDB/GO|S", "Flávio Nogueira|PT/PI|S",
  "Franciane Bayer|REPUBLICANOS/RS|N", "Fred Linhares|REPUBLICANOS/DF|S", "Fábio Macedo|PODE/MA|S", "Fábio Teruel|MDB/SP|N",
  "Félix Mendonça Júnior|PDT/BA|S", "Gabriel Mota|UNIÃO/RR|S", "Gabriel Nunes|PSD/BA|S", "General Girão|PL/RN|N",
  "General Pazuello|PL/RJ|N", "Geovania de Sá|REPUBLICANOS/SC|N", "Geraldo Mendes|UNIÃO/PR|S", "Geraldo Resende|UNIÃO/MS|S",
  "Gervásio Maia|PCdoB/PB|S", "Gilberto Abramo|REPUBLICANOS/MG|N", "Gilmar Machado|PT/MG|S", "Gilson Daniel|PODE/ES|S",
  "Gilson Marques|NOVO/SC|N", "Gilvan da Federal|PL/ES|N", "Glauber Braga|PSOL/RJ|A", "Glaustin da Fokus|PODE/GO|S",
  "Gleisi Hoffmann|PT/PR|S", "Guilherme Derrite|PP/SP|N", "Guilherme Uchoa|PSD/PE|N", "Gustavo Gayer|PL/GO|N",
  "Gustinho Ribeiro|PP/SE|S", "Heitor Schuch|PSD/RS|N", "Helder Salomão|PT/ES|S", "Helena Lima|PSD/RR|S",
  "Helio Lopes|PL/RJ|N", "Henderson Pinto|UNIÃO/PA|S", "Hercílio Coelho Diniz|MDB/MG|S", "Hildo Rocha|MDB/MA|N",
  "Hugo Leal|PSD/RJ|N", "Hugo Motta|REPUBLICANOS/PB|P", "Icaro de Valmir|REPUBLICANOS/SE|S", "Idilvan Alencar|PSB/CE|S",
  "Igor Timo|UNIÃO/MG|S", "Inácio Arruda|PCdoB/CE|S", "Ismael|PL/SC|N", "Itamar Paim|PL/PR|N",
  "Ivoneide Caetano|PT/BA|S", "Iza Arruda|MDB/PE|S", "Jack Rocha|PT/ES|S", "Jadyel Alencar|REPUBLICANOS/PI|N",
  "Jandira Feghali|PCdoB/RJ|S", "Jeferson Rodrigues|PSDB/GO|S", "Jefferson Campos|PL/SP|N", "Jilmar Tatto|PT/SP|S",
  "Joaquim Passarinho|PL/PA|N", "Jonas Donizette|PSB/SP|S", "Jorge Braz|REPUBLICANOS/RJ|S", "Jorge Goetten|REPUBLICANOS/SC|S",
  "Jorge Solla|PT/BA|S", "Joseildo Ramos|PT/BA|S", "Josenildo|PDT/AP|S", "Josimar Maranhãozinho|PL/MA|N",
  "Josivaldo JP|UNIÃO/MA|S", "José Medeiros|PL/MT|N", "José Nelto|UNIÃO/GO|S", "José Priante|MDB/PA|S",
  "José Rocha|UNIÃO/BA|S", "João Cury|MDB/SP|S", "João Daniel|PT/SE|S", "João Leão|PP/BA|S",
  "João Maia|PP/RN|S", "Juarez Costa|REPUBLICANOS/MT|S", "Julia Zanatta|PL/SC|N", "Julio Arcoverde|PP/PI|S",
  "Julio Cesar Ribeiro|REPUBLICANOS/DF|S", "Julio Lopes|PP/RJ|S", "Juninho do Pneu|PSDB/RJ|S", "Junio Amaral|PL/MG|N",
  "Junior Lourenço|MDB/MA|S", "Juscelino Filho|PSDB/MA|S", "Júlio Cesar|PSD/PI|S", "Júnior Ferrari|PSD/PA|N",
  "Júnior Mano|PSB/CE|S", "Keniston Braga|MDB/PA|S", "Kiko Celeguim|PT/SP|S", "Kim Kataguiri|MISSÃO/SP|N",
  "Laura Carneiro|PSD/RJ|N", "Leandre|PSD/PR|N", "Leo Prates|REPUBLICANOS/BA|S", "Leonardo Monteiro|PT/MG|S",
  "Lincoln Portela|PL/MG|N", "Lindbergh Farias|PT/RJ|S", "Lucas Ramos|PSB/PE|S", "Lucas Redecker|PSD/RS|N",
  "Luciano Amaral|PSD/AL|N", "Luciano Bivar|MDB/PE|S", "Luciano Ducci|PSB/PR|S", "Luciano Vieira|PSDB/RJ|S",
  "Luis Tibé|AVANTE/MG|S", "Luisa Canziani|UNIÃO/PR|N", "Luiz Carlos Busato|UNIÃO/RS|S", "Luiz Carlos Hauly|PODE/PR|S",
  "Luiz Carlos Motta|PL/SP|N", "Luiz Couto|PT/PB|S", "Luiz Fernando Faria|UNIÃO/MG|S", "Luiz Gastão|PSD/CE|N",
  "Luiz Lima|NOVO/RJ|N", "Luiza Erundina|PSOL/SP|S", "Luizianne Lins|REDE/CE|S", "Lula da Fonte|PP/PE|S",
  "Lêda Borges|REPUBLICANOS/GO|S", "Lídice da Mata|PSB/BA|S", "Magda Mofatto|PL/GO|N", "Marangoni|PODE/SP|S",
  "Marcel van Hattem|NOVO/RS|N", "Marcelo Crivella|REPUBLICANOS/RJ|S", "Marcelo Nilo|REPUBLICANOS/BA|S", "Marcelo Álvaro Antônio|PL/MG|N",
  "Marcio Alvino|PL/SP|N", "Marcon|PT/RS|S", "Marcos Aurélio Sampaio|MDB/PI|S", "Marcos Pereira|REPUBLICANOS/SP|S",
  "Marcos Pollon|PL/MS|N", "Marcos Soares|PSDB/RJ|S", "Marcos Tavares|PDT/RJ|S", "Maria Arraes|PSB/PE|S",
  "Maria Rosas|REPUBLICANOS/SP|N", "Maria do Rosário|PT/RS|S", "Marina Silva|REDE/SP|S", "Mario Frias|PL/SP|N",
  "Marreca Filho|PODE/MA|S", "Marx Beltrão|UNIÃO/AL|S", "Matheus Noronha|PL/CE|N", "Mauricio Marcon|PL/RS|N",
  "Mauricio Neves|PP/SP|S", "Mauricio do Vôlei|PL/MG|N", "Mauro Benevides Filho|UNIÃO/CE|S", "Maurício Carvalho|UNIÃO/RO|S",
  "Max Lemos|UNIÃO/RJ|S", "Meire Serafim|UNIÃO/AC|S", "Mendonça Filho|PL/PE|N", "Merlong Solano|PT/PI|S",
  "Mersinho Lucena|PSD/PB|N", "Messias Donato|UNIÃO/ES|S", "Miguel Lombardi|PL/SP|N", "Miguel Ângelo|PT/MG|S",
  "Milton Vieira|REPUBLICANOS/SP|S", "Misael Varella|PSD/MG|N", "Missionário José Olimpio|PL/SP|N", "Moaceny Félix|MDB/CE|S",
  "Moses Rodrigues|UNIÃO/CE|S", "Murillo Gouvea|PSDB/RJ|S", "Murilo Galdino|REPUBLICANOS/PB|S", "Márcio Biolchi|MDB/RS|S",
  "Márcio Honaiser|SOLIDARIEDADE/MA|A", "Márcio Jerry|PCdoB/MA|S", "Márcio Marinho|REPUBLICANOS/BA|S", "Mário Heringer|PDT/MG|S",
  "Mário Negromonte Jr.|PSB/BA|S", "Natália Bonavides|PT/RN|S", "Nelson Barbudo|PODE/MT|S", "Nely Aquino|PODE/MG|S",
  "Neto Carletto|AVANTE/BA|S", "Nicoletti|PL/RR|N", "Nikolas Ferreira|PL/MG|N", "Nilto Tatto|PT/SP|S",
  "Olival Marques|PODE/PA|N", "Orlando Silva|PCdoB/SP|S", "Osmar Terra|PL/RS|N", "Otoni de Paula|PSD/RJ|S",
  "Padre João|PT/MG|S", "Pastor Diniz|UNIÃO/RR|S", "Pastor Eurico|PSDB/PE|S", "Pastor Henrique Vieira|PSOL/RJ|S",
  "Pastor Sargento Isidório|AVANTE/BA|S", "Patrus Ananias|PT/MG|S", "Paulo Abi-Ackel|PSDB/MG|S", "Paulo Alexandre Barbosa|PSD/SP|N",
  "Paulo Azi|UNIÃO/BA|S", "Paulo Freire Costa|PL/SP|N", "Paulo Guedes|PT/MG|S", "Paulo Lemos|PT/AP|S",
  "Paulo Litro|UNIÃO/PR|S", "Paulo Magalhães|PSD/BA|N", "Paulo Pimenta|PT/RS|S", "Paulo Teixeira|PT/SP|S",
  "Paulão|PT/AL|S", "Pedro Aihara|PP/MG|S", "Pedro Campos|PSB/PE|S", "Pedro Lucas Fernandes|UNIÃO/MA|S",
  "Pedro Lupion|REPUBLICANOS/PR|N", "Pedro Paulo|PSD/RJ|S", "Pedro Uczai|PT/SC|S", "Pedro Westphalen|PP/RS|N",
  "Pezenti|MDB/SC|N", "Pompeo de Mattos|PDT/RS|S", "Priscila Costa|PL/CE|N", "Professor Alcides|PSDB/GO|S",
  "Professora Luciene Cavalcante|PSOL/SP|S", "Professora Marcivania|PCdoB/AP|S", "Rafael Brito|MDB/AL|S", "Rafael Fera|PODE/RO|S",
  "Rafael Prudente|MDB/DF|S", "Rafael Simoes|UNIÃO/MG|S", "Raimundo Costa|PSD/BA|S", "Raimundo Santos|PSD/PA|N",
  "Reginaldo Lopes|PT/MG|S", "Reimont|PT/RJ|S", "Renata Abreu|PODE/SP|S", "Renilce Nicodemos|MDB/PA|S",
  "Renildo Calheiros|PCdoB/PE|S", "Ribamar Silva|PODE/SP|S", "Ricardo Abrão|PSDB/RJ|S", "Ricardo Ayres|REPUBLICANOS/TO|S",
  "Ricardo Barros|PP/PR|S", "Ricardo Guidi|PL/SC|N", "Roberto Duarte|REPUBLICANOS/AC|N", "Robinson Faria|PP/RN|S",
  "Robério Monteiro|PSB/CE|S", "Rodolfo Nogueira|PL/MS|N", "Rodrigo Gambale|PODE/SP|S", "Rodrigo Rollemberg|PSB/DF|S",
  "Rodrigo Valadares|PL/SE|N", "Rodrigo da Zaeli|PL/MT|N", "Rogéria Santos|REPUBLICANOS/BA|S", "Rogério Correia|PT/MG|S",
  "Romero Rodrigues|PODE/PB|S", "Rosana Valle|PL/SP|N", "Rosangela Moro|PL/SP|N", "Rosângela Reis|PL/MG|N",
  "Rubens Pereira Júnior|PT/MA|S", "Rui Falcão|PT/SP|S", "Ruy Carneiro|PODE/PB|S", "Samuel Viana|UNIÃO/MG|S",
  "Sanderson|PL/RS|N", "Sandro Alex|PSD/PR|N", "Sargento Fahur|PL/PR|N", "Sargento Gonçalves|PL/RN|N",
  "Sargento Portugal|PODE/RJ|N", "Saulo Pedroso|PSD/SP|S", "Sergio Souza|MDB/PR|S", "Sidney Leite|PSD/AM|N",
  "Silas Câmara|REPUBLICANOS/AM|S", "Silvia Cristina|PP/RO|N", "Silvio Costa Filho|REPUBLICANOS/PE|S", "Silvye Alves|UNIÃO/GO|N",
  "Simone Marquetto|PP/SP|S", "Socorro Neri|PP/AC|S", "Soraya Santos|PL/RJ|N", "Stefano Aguiar|PSD/MG|S",
  "Sâmia Bomfim|PSOL/SP|S", "Sérgio Brito|PSD/BA|S", "Sóstenes Cavalcante|PL/RJ|N", "Tabata Amaral|PSB/SP|N",
  "Tadeu Veneri|PT/PR|S", "Talíria Petrone|PSOL/RJ|S", "Tarcísio Motta|PSOL/RJ|S", "Thiago Flores|UNIÃO/RO|N",
  "Thiago de Joaldo|REPUBLICANOS/SE|S", "Tiago Dimas|PODE/TO|S", "Tiririca|PSD/SP|S", "Tião Medeiros|PP/PR|S",
  "Toninho Wandscheer|PP/PR|S", "Túlio Gadêlha|PSD/PE|S", "Valmir Assunção|PT/BA|S", "Vander Loubet|PT/MS|S",
  "Vermelho|PL/PR|N", "Vicentinho Júnior|PSDB/TO|S", "Vinicius Carvalho|PL/SP|N", "Vinicius Gurgel|PL/AP|N",
  "Vitor Lippi|PSD/SP|N", "Waldemar Oliveira|AVANTE/PE|S", "Waldenor Pereira|PT/BA|S", "Weliton Prado|PSD/MG|N",
  "Wellington Roberto|PSD/PB|S", "Welter|PT/PR|S", "Wilson Santiago|REPUBLICANOS/PB|S", "Yandra Moura|UNIÃO/SE|S",
  "Yury Bruno|MDB/CE|S", "Zeca Dirceu|PT/PR|S", "Zucco|PL/RS|N", "Zé Adriano|PP/AC|S",
  "Zé Haroldo Cathedral|UNIÃO/RR|S", "Zé Neto|PT/BA|S", "Zé Silva|UNIÃO/MG|S", "Zé Trovão|PL/SC|N",
  "Zé Vitor|PL/MG|N", "Átila Lins|PSD/AM|N", "Átila Lira|PP/PI|S"
];

/* Bancada do Paraná eleita em 2026 (amostra). Votos: totalização do TSE.
   Mandato começa em 01/02/2027. Amostra de 6 nomes da bancada (o Paraná
   elege 30 deputados federais), ordenada por votos. Ficha limpa/suja
   ainda SEM consulta oficial — nenhum selo é afirmado sem fonte. */
const POLITICOS = [
  { id:"chiquini", nome:"Jeffrey Chiquini", cargo:"Deputado federal eleito · Novo · Paraná",
    votosEleicao:"425.399 votos em 2026", ficha:"nao-consultada" },
  { id:"kilter", nome:"Guilherme Kilter", cargo:"Deputado federal eleito · Novo · Paraná",
    votosEleicao:"269.832 votos em 2026", ficha:"nao-consultada" },
  { id:"fahur", nome:"Sargento Fahur", cargo:"Deputado federal eleito · PL · Paraná",
    votosEleicao:"242.643 votos em 2026", ficha:"nao-consultada" },
  { id:"anajulia", nome:"Ana Júlia", cargo:"Deputada federal eleita · PT · Paraná",
    votosEleicao:"184.691 votos em 2026", ficha:"nao-consultada" },
  { id:"betopreto", nome:"Beto Preto", cargo:"Deputado federal eleito · PSD · Paraná",
    votosEleicao:"177.032 votos em 2026", ficha:"nao-consultada" },
  { id:"zeca", nome:"Zeca Dirceu", cargo:"Deputado federal eleito · PT · Paraná",
    votosEleicao:"160.580 votos em 2026", ficha:"nao-consultada" }
];
const FONTE_BANCADA = "TSE — totalização oficial das eleições de 04/10/2026. Mandato a partir de 01/02/2027.";
const FONTE_BANCADA_URL = "https://resultados.tse.jus.br";
const FONTE_BANCADA_DATA = "24/12/2026";

/* Ranking de empresas fictício removido do fluxo real (28/12/2026):
   dinheiro público só com número oficial e fonte — ver Observatório. */

/* Emendas REAIS rastreadas em portais municipais oficiais de transparência,
   consultados em 24/12/2026. Valores e destinos são os publicados pelo
   município executor; nada aqui é acusação — é o rastro oficial.
   Documentos do rastro: estado "publicado" = documento/registro oficial
   localizado; "parcial" = a etapa aparece citada em documento oficial, mas
   o arquivo da etapa não foi localizado; "nao" = documento não publicado
   no portal consultado. Nunca inventar número de nota, contrato ou valor. */
const EMENDAS = [
  { id:"acailandia", autor:"Josivaldo JP", cargo:"Deputado federal",
    numero:"202642120005", tipo:"Individual · transferência especial (emenda PIX)",
    objeto:"Pavimentação e qualificação de vias urbanas",
    destino:"Município de Açailândia/MA",
    executor:"Prefeitura de Açailândia/MA",
    recebeu:"ENGEMAQ – Locações e Serviços Ltda (pavimentação asfáltica das ruas dos bairros Vila Ildemar e Vila Progresso)",
    previsto:"R$ 1.990.000,00", repassado:"R$ 1.990.000,00 (100%)",
    empenhado:"R$ 1.167.073,85", pago:"R$ 1.167.073,85",
    fonte:"Fonte: Portal da Transparência da Prefeitura de Açailândia/MA — detalhe da emenda, consultado em 24/12/2026",
    documentos:[
      { etapa:"Indicação da emenda", estado:"publicado",
        explica:"É o parlamentar dizendo para onde o dinheiro deve ir.",
        detalhe:"Josivaldo JP indicou R$ 1.990.000,00 para pavimentação e qualificação de vias urbanas em Açailândia/MA. Data da emenda no portal: 06/04/2026. O repasse de R$ 1.990.000,00 entrou em 01/06/2026.",
        fonte:"Portal da Transparência de Açailândia/MA",
        url:"https://www.acailandia.ma.gov.br/transparencia/emendas-parlamentares/40" },
      { etapa:"Orçamento / plano de trabalho", estado:"publicado",
        explica:"É o plano que diz o que será feito, por quanto e em quanto tempo.",
        detalhe:"Plano de Ação nº 09032026-096761 aprovado: pavimentação urbana, R$ 1.990.000,00 de investimento e prazo de execução de 36 meses.",
        fonte:"Plano de trabalho publicado no portal de Açailândia/MA",
        url:"https://www.acailandia.ma.gov.br/arquivos/emendas/625a2d12bd3b64b24f2c86d162945950/665a079c7f9b48ce433010b7ecbea60b-ff108b1d58c4d0eafebdb12ff5a6190a.pdf" },
      { etapa:"Licitação / adesão", estado:"publicado",
        explica:"É a disputa ou adesão que escolhe quem vai executar o serviço.",
        detalhe:"O portal vincula a emenda à Adesão 001/2024 – SINURB, homologada em 23/04/2024: valor estimado de R$ 20.944.613,62 e resultado de R$ 18.000.822,89 para serviços continuados de pavimentação. É uma contratação anterior, usada também nesta emenda.",
        fonte:"Portal da Transparência de Açailândia/MA",
        url:"https://www.acailandia.ma.gov.br/transparencia/licitacao/_1796" },
      { etapa:"Contrato", estado:"parcial",
        explica:"É o acordo assinado com a empresa: serviço, valor e prazo.",
        detalhe:"Contrato 202404291 com a ENGEMAQ, assinado em 29/04/2024, no valor de R$ 18.100.862,89. Os empenhos desta emenda citam o contrato 2024.0429.1 e o 5º termo aditivo, mas o arquivo do aditivo não foi localizado na página consultada.",
        fonte:"Portal da Transparência de Açailândia/MA",
        url:"https://www.acailandia.ma.gov.br/transparencia/contrato/4535" },
      { etapa:"Nota de empenho", estado:"publicado",
        explica:"É a reserva do dinheiro: a prefeitura separa o valor para pagar aquela despesa.",
        detalhe:"Empenho 2070016, de 02/07/2026, R$ 566.995,64; e empenho 22070008, de 22/07/2026, R$ 600.078,21. Total empenhado nesta emenda: R$ 1.167.073,85.",
        fonte:"Portal da Transparência de Açailândia/MA",
        url:"https://www.acailandia.ma.gov.br/transparencia/emendas-parlamentares/40" },
      { etapa:"Nota fiscal", estado:"nao",
        explica:"É o documento da empresa dizendo o que entregou e quanto faturou.",
        detalhe:"Na seção Documentos da emenda aparecem plano de trabalho e arquivos de conta/aplicação, mas nenhuma nota fiscal da ENGEMAQ foi listada até a consulta.",
        fonte:"Consulta ao portal de Açailândia/MA em 24/12/2026",
        url:"https://www.acailandia.ma.gov.br/transparencia/emendas-parlamentares/40" },
      { etapa:"Pagamento", estado:"publicado",
        explica:"É quando o dinheiro sai de verdade para a empresa.",
        detalhe:"Ordem bancária 22380: R$ 566.995,64 pagos em 07/07/2026. Ordem bancária 23436: R$ 600.078,21 pagos em 24/07/2026. Total pago: R$ 1.167.073,85.",
        fonte:"Portal da Transparência de Açailândia/MA",
        url:"https://www.acailandia.ma.gov.br/transparencia/emendas-parlamentares/40" },
      { etapa:"Entrega / medição da obra", estado:"parcial",
        explica:"É a conferência do que foi feito antes de pagar: ruas, metragem e foto, quando houver.",
        detalhe:"As descrições dos empenhos citam a 1ª medição nas ruas da Vila Ildemar e Vila Progresso e a 3ª medição na Vila Ildemar. O arquivo da medição e foto da obra não foram listados na seção Documentos, e o portal informa: aguardando prestação de contas.",
        fonte:"Portal da Transparência de Açailândia/MA",
        url:"https://www.acailandia.ma.gov.br/transparencia/emendas-parlamentares/40" }
    ] },
  { id:"delmiro-primaria", autor:"Fernando Farias", cargo:"Senador · MDB/AL",
    numero:"42850003", tipo:"Individual · fundo a fundo (saúde)",
    objeto:"Incremento ao custeio dos serviços da atenção primária à saúde",
    destino:"Delmiro Gouveia/AL",
    executor:"Fundo Municipal de Saúde de Delmiro Gouveia/AL",
    recebeu:"T&S Informática Ltda-ME — materiais e equipamentos de informática para as unidades de atenção primária (despesa registrada no portal)",
    previsto:"R$ 1.000.000,00", repassado:"R$ 1.000.000,00 (100%)",
    empenhado:"R$ 119.898,50", pago:"R$ 119.898,50",
    fonte:"Fonte: Portal da Transparência da Prefeitura de Delmiro Gouveia/AL — detalhes da emenda, consultado em 24/12/2026",
    documentos:[
      { etapa:"Indicação da emenda", estado:"publicado",
        explica:"É o parlamentar dizendo para onde o dinheiro deve ir.",
        detalhe:"Fernando Farias (MDB/AL) indicou R$ 1.000.000,00 para custeio da atenção primária à saúde em Delmiro Gouveia/AL. Proposta nº 36000750621202600 e Portaria nº 10495/2026.",
        fonte:"Portal da Transparência de Delmiro Gouveia/AL",
        url:"https://transparencia.delmirogouveia.al.gov.br/emendasparlamentares/emenda.php?id=93" },
      { etapa:"Orçamento / plano de trabalho", estado:"publicado",
        explica:"É o plano que diz o que será feito, por quanto e em quanto tempo.",
        detalhe:"Plano de trabalho de 11/05/2026 divide os R$ 1.000.000,00 em apoio digital à atenção primária (R$ 200.000,00), busca ativa de vacinação (R$ 200.000,00) e rastreamento de doenças crônicas (R$ 600.000,00).",
        fonte:"Plano de trabalho publicado no portal de Delmiro Gouveia/AL",
        url:"https://www.transparencia.delmirogouveia.al.gov.br/assets/arquivos/emendas/emenda_2026_42850003_plano_79c08d2c79f4.pdf" },
      { etapa:"Licitação", estado:"parcial",
        explica:"É a disputa que escolhe quem vai fornecer ou executar.",
        detalhe:"A compra registrada usa o Pregão Eletrônico nº 019.1/2024 – 2ª chamada e a Ata de Registro de Preço nº 43/2025, assinada em 08/07/2025. Na página da emenda, a lista de licitações vinculadas aparece vazia e o arquivo do pregão/ata não foi localizado ali.",
        fonte:"Portal da Transparência de Delmiro Gouveia/AL",
        url:"https://transparencia.delmirogouveia.al.gov.br/emendasparlamentares/emenda.php?id=93" },
      { etapa:"Contrato", estado:"nao",
        explica:"É o acordo assinado com a empresa: produto ou serviço, valor e prazo.",
        detalhe:"A nota de empenho cita a ata de registro de preço, mas o campo número do contrato está em branco e a página da emenda não lista contrato vinculado.",
        fonte:"Consulta ao portal de Delmiro Gouveia/AL em 24/12/2026",
        url:"https://transparencia.delmirogouveia.al.gov.br/emendasparlamentares/emenda.php?id=93" },
      { etapa:"Nota de empenho", estado:"publicado",
        explica:"É a reserva do dinheiro: a prefeitura separa o valor para pagar aquela despesa.",
        detalhe:"Nota de Empenho nº 2026070100013, de 01/07/2026, para a T&S Informática Ltda-ME: R$ 119.898,50 em materiais e equipamentos de informática para as unidades de atenção primária.",
        fonte:"Portal da Transparência de Delmiro Gouveia/AL",
        url:"https://www.transparencia.delmirogouveia.al.gov.br/assets/arquivos/emendas/emenda_2026_42850003_exec_0_a97908777467.pdf" },
      { etapa:"Nota fiscal", estado:"parcial",
        explica:"É o documento da empresa dizendo o que entregou e quanto faturou.",
        detalhe:"A nota de liquidação nº 2026071400037, de 14/07/2026, cita a Nota Fiscal Eletrônica nº 770398 (DANFE), emitida em 09/07/2026, de R$ 119.898,50. O arquivo do DANFE em si não foi publicado na página consultada.",
        fonte:"Nota de liquidação publicada no portal de Delmiro Gouveia/AL",
        url:"https://www.transparencia.delmirogouveia.al.gov.br/assets/arquivos/emendas/emenda_2026_42850003_exec_1_bc261ddb5b8d.pdf" },
      { etapa:"Pagamento", estado:"publicado",
        explica:"É quando o dinheiro sai de verdade para a empresa.",
        detalhe:"Nota de Pagamento nº 2026080500021, de 05/08/2026: R$ 119.898,50 pagos à T&S Informática Ltda-ME.",
        fonte:"Portal da Transparência de Delmiro Gouveia/AL",
        url:"https://transparencia.delmirogouveia.al.gov.br/assets/arquivos/emendas/emenda_2026_42850003_exec_2_9bb773757e48.pdf" },
      { etapa:"Entrega / conferência", estado:"nao",
        explica:"É a prova de que o material chegou: termo de recebimento, lista de itens ou foto.",
        detalhe:"A liquidação reconhece a despesa de materiais e equipamentos de informática, mas termo de recebimento, lista detalhada dos itens e foto não foram publicados na página da emenda consultada.",
        fonte:"Consulta ao portal de Delmiro Gouveia/AL em 24/12/2026",
        url:"https://transparencia.delmirogouveia.al.gov.br/emendasparlamentares/emenda.php?id=93" }
    ] },
  { id:"delmiro-especializada", autor:"Dra. Eudócia", cargo:"Senadora · PL/AL",
    numero:"42390001", tipo:"Individual · fundo a fundo (saúde)",
    objeto:"Incremento ao custeio dos serviços da atenção especializada à saúde",
    destino:"Delmiro Gouveia/AL",
    executor:"Fundo Municipal de Saúde de Delmiro Gouveia/AL",
    recebeu:"Instituto Saúde e Cidadania (ISAC) — custeio de profissionais do SUS (repasse de setembro/2026 registrado no portal)",
    previsto:"R$ 500.000,00", repassado:"R$ 500.000,00 (100%)",
    empenhado:"R$ 339.633,72", pago:"R$ 339.633,72",
    fonte:"Fonte: Portal da Transparência da Prefeitura de Delmiro Gouveia/AL — detalhes da emenda, consultado em 24/12/2026",
    documentos:[
      { etapa:"Indicação da emenda", estado:"publicado",
        explica:"É o parlamentar dizendo para onde o dinheiro deve ir.",
        detalhe:"Dra. Eudócia (PL/AL) indicou R$ 500.000,00 para custeio da atenção especializada à saúde em Delmiro Gouveia/AL. Proposta nº 36000750546202600 e Portaria nº 10425/2026; o Fundo Nacional de Saúde registrou a ordem bancária 2026OB023259, de 08/05/2026, de R$ 500.000,00.",
        fonte:"Portal da Transparência de Delmiro Gouveia/AL / Fundo Nacional de Saúde",
        url:"https://www.transparencia.delmirogouveia.al.gov.br/assets/arquivos/emendas/emenda_2026_42390001_ato_e7b4a84145f7.pdf" },
      { etapa:"Orçamento / plano de trabalho", estado:"nao",
        explica:"É o plano que diz o que será feito, por quanto e em quanto tempo.",
        detalhe:"A página da emenda informa o objeto e o valor, mas o plano de trabalho detalhado não foi localizado entre os documentos publicados consultados.",
        fonte:"Consulta ao portal de Delmiro Gouveia/AL em 24/12/2026",
        url:"https://transparencia.delmirogouveia.al.gov.br/emendasparlamentares/emenda.php?id=83" },
      { etapa:"Licitação / chamamento público", estado:"parcial",
        explica:"É a seleção de quem vai executar; para entidade sem fins lucrativos, costuma ser chamamento público.",
        detalhe:"Os documentos citam o Chamamento Público nº 02/2025, processo administrativo nº 0800.005788/2025, que selecionou o ISAC. Na página da emenda, licitações vinculadas aparecem vazias e o arquivo do chamamento não foi localizado ali.",
        fonte:"Portal da Transparência de Delmiro Gouveia/AL",
        url:"https://transparencia.delmirogouveia.al.gov.br/emendasparlamentares/emenda.php?id=83" },
      { etapa:"Contrato / termo de colaboração", estado:"parcial",
        explica:"É o acordo assinado com quem executa: serviço, valor e prazo.",
        detalhe:"O empenho cita Termo de Colaboração assinado em 09/07/2025 e primeiro termo aditivo de prazo assinado em 03/07/2026. O arquivo do termo não foi localizado na página da emenda consultada.",
        fonte:"Portal da Transparência de Delmiro Gouveia/AL",
        url:"https://transparencia.delmirogouveia.al.gov.br/emendasparlamentares/emenda.php?id=83" },
      { etapa:"Nota de empenho", estado:"publicado",
        explica:"É a reserva do dinheiro: a prefeitura separa o valor para pagar aquela despesa.",
        detalhe:"Nota de Empenho nº 2026090200035, de 02/09/2026, para o Instituto Saúde e Cidadania (ISAC): R$ 339.633,72 para custear profissionais do SUS em setembro/2026.",
        fonte:"Portal da Transparência de Delmiro Gouveia/AL",
        url:"https://transparencia.delmirogouveia.al.gov.br/assets/arquivos/emendas/emenda_2026_42390001_exec_0_bd57d7b4ec8b.pdf" },
      { etapa:"Nota fiscal / comprovante", estado:"nao",
        explica:"É o documento de quem recebeu dizendo o que entregou e quanto faturou.",
        detalhe:"A liquidação cita como comprovante um documento do tipo “outros” nº 092026 ISAC MAC, de 24/09/2026, de R$ 339.633,72. Nota fiscal não foi publicada na página consultada.",
        fonte:"Nota de liquidação publicada no portal de Delmiro Gouveia/AL",
        url:"https://transparencia.delmirogouveia.al.gov.br/assets/arquivos/emendas/emenda_2026_42390001_exec_1_87000d6cc5ef.pdf" },
      { etapa:"Pagamento", estado:"publicado",
        explica:"É quando o dinheiro sai de verdade para quem executa.",
        detalhe:"Pagamento nº 2026092800087, de 28/09/2026: R$ 339.633,72 ao ISAC, correspondente ao 15º repasse financeiro do termo de colaboração.",
        fonte:"Portal da Transparência de Delmiro Gouveia/AL",
        url:"https://transparencia.delmirogouveia.al.gov.br/assets/arquivos/emendas/emenda_2026_42390001_exec_2_3f946bf82427.pdf" },
      { etapa:"Entrega / prestação de contas", estado:"nao",
        explica:"É a prova do serviço feito: relatório de atividades, profissionais atendendo e prestação de contas.",
        detalhe:"A liquidação de 24/09/2026 reconhece o custeio dos profissionais do SUS em setembro/2026, mas relatório de atividades e prestação de contas específica deste repasse não foram localizados na página da emenda consultada.",
        fonte:"Consulta ao portal de Delmiro Gouveia/AL em 24/12/2026",
        url:"https://transparencia.delmirogouveia.al.gov.br/emendasparlamentares/emenda.php?id=83" }
    ] }
];

const DENUNCIA = [
  { situacao:"Corrupção com dinheiro federal", onde:"Ministério Público Federal (MPF)",
    url:"https://www.mpf.mp.br/mpfservicos", rotulo:"mpf.mp.br/mpfservicos",
    passo:["Junte o que você tem: documento, foto, data e valor, se souber.",
           "Entre no site oficial do MPF e escolha a manifestação de denúncia.",
           "Descreva o fato com suas palavras: o que aconteceu, onde e quando.",
           "Guarde o número do protocolo. É com ele que você acompanha."] },
  { situacao:"Serviço público federal ruim ou irregular", onde:"CGU — Fala.BR",
    url:"https://falabr.cgu.gov.br", rotulo:"falabr.cgu.gov.br",
    passo:["Entre no Fala.BR, a plataforma oficial do governo federal.",
           "Escolha denúncia, reclamação ou pedido de informação.",
           "Conte o fato e anexe o que tiver de prova.",
           "Anote o protocolo e acompanhe pelo próprio site."] },
  { situacao:"Dinheiro público mal usado", onde:"TCU — Ouvidoria",
    url:"https://portal.tcu.gov.br/ouvidoria", rotulo:"portal.tcu.gov.br/ouvidoria",
    passo:["Entre na ouvidoria do Tribunal de Contas da União.",
           "Descreva onde o dinheiro público foi mal usado.",
           "Se tiver contrato, nota ou foto da obra, anexe.",
           "Guarde o protocolo para acompanhar."] },
  { situacao:"Compra ou serviço que deu problema", onde:"Consumidor.gov.br",
    url:"https://www.consumidor.gov.br", rotulo:"consumidor.gov.br",
    passo:["Entre no Consumidor.gov.br e faça seu cadastro.",
           "Registre a reclamação contra a empresa.",
           "A empresa tem prazo para responder na própria plataforma.",
           "Você avalia se resolveu. Fica tudo registrado."] },
  { situacao:"Saúde: posto, UPA ou hospital", onde:"Disque 136 + Fala.BR",
    url:"https://falabr.cgu.gov.br", rotulo:"Disque 136 · falabr.cgu.gov.br",
    passo:["Posto, UPA e hospital da cidade são da prefeitura. Reclame primeiro na ouvidoria da prefeitura ou da secretaria municipal de saúde.",
           "Não resolveu? Ligue 136, o canal oficial do SUS.",
           "Também dá para registrar no Fala.BR.",
           "Anote data, local e o nome de quem atendeu, se tiver."] },
  { situacao:"Quero um documento público", onde:"Lei de Acesso à Informação — Fala.BR",
    url:"https://falabr.cgu.gov.br", rotulo:"falabr.cgu.gov.br",
    passo:["Documento público é seu por direito. Peça pelo Fala.BR.",
           "Diga exatamente qual documento você quer.",
           "O órgão tem 20 dias para responder, prorrogáveis por mais 10.",
           "Negou sem motivo? Dá para recorrer na própria plataforma."] },
  { situacao:"Problema na minha cidade", onde:"Prefeitura da sua cidade",
    url:"", rotulo:"site oficial da prefeitura",
    passo:["Buraco, iluminação, coleta, posto de saúde: é com a prefeitura.",
           "Entre no site oficial da sua prefeitura e procure a ouvidoria.",
           "Registre o problema com endereço e foto, se puder.",
           "Guarde o protocolo. Sem protocolo, a reclamação some."] },
  { situacao:"Crime eleitoral", onde:"App Pardal (TSE)",
    url:"", rotulo:"app Pardal nas lojas oficiais",
    passo:["Compra de voto, propaganda irregular, abuso: é crime eleitoral.",
           "Baixe o app Pardal, oficial da Justiça Eleitoral, na loja do seu celular.",
           "Registre com foto ou vídeo, se for seguro para você.",
           "Você pode denunciar sem se expor."] }
];

const CARGOS = [
  { cargo:"Presidente", esfera:"Meu país", mandato:"4 anos",
    faz:"Comanda o governo federal: ministérios, orçamento da União, Forças Armadas.",
    nao:"Não faz lei sozinho e não manda em prefeito nem governador." },
  { cargo:"Deputado federal e senador", esfera:"Meu país", mandato:"4 anos · senador 8",
    faz:"Fazem as leis do país, aprovam o orçamento e fiscalizam o presidente.",
    nao:"Não executam obra nem serviço. Quem executa é o governo." },
  { cargo:"Governador", esfera:"Meu estado", mandato:"4 anos",
    faz:"Comanda o estado: polícia, hospital estadual, estrada estadual, escola estadual.",
    nao:"Não manda na prefeitura nem no posto de saúde da sua cidade." },
  { cargo:"Deputado estadual", esfera:"Meu estado", mandato:"4 anos",
    faz:"Faz as leis do estado e fiscaliza o governador.",
    nao:"Não executa serviço. Fiscaliza quem executa." },
  { cargo:"Prefeito", esfera:"Minha cidade", mandato:"4 anos",
    faz:"Comanda a cidade: posto de saúde, UPA, escola municipal, rua, coleta de lixo.",
    nao:"Não manda na polícia nem no hospital estadual." },
  { cargo:"Vereador", esfera:"Minha cidade", mandato:"4 anos",
    faz:"Faz as leis da cidade e fiscaliza o prefeito.",
    nao:"Não asfalta rua nem contrata médico. Cobra quem faz." }
];

const RECLAMO = [
  { problema:"Posto de saúde, UPA ou hospital da cidade", quem:"Prefeitura",
    porque:"O dinheiro vem misturado (União, estado e município), mas quem gere na ponta é a prefeitura. Santa Casa atende pelo SUS com contrato público." },
  { problema:"Hospital estadual ou universitário", quem:"Estado",
    porque:"Hospital do estado é gerido pelo governo estadual." },
  { problema:"Buraco na rua, iluminação, lixo", quem:"Prefeitura",
    porque:"Serviço da cidade é responsabilidade do prefeito." },
  { problema:"Polícia e segurança", quem:"Estado",
    porque:"Polícia Militar e Civil são do governador." },
  { problema:"Escola municipal (criança pequena)", quem:"Prefeitura",
    porque:"Creche e ensino fundamental são da cidade." },
  { problema:"Escola estadual (ensino médio)", quem:"Estado",
    porque:"Ensino médio é responsabilidade do estado." },
  { problema:"Aposentadoria e INSS", quem:"União (governo federal)",
    porque:"INSS é órgão federal. Reclame no Meu INSS ou no Fala.BR." },
  { problema:"Imposto de renda e Receita Federal", quem:"União (governo federal)",
    porque:"Receita Federal é órgão federal." }
];

/* ---------- estado (só no aparelho, sem dado pessoal) ---------- */
const padrao = { entrou:false, celularOk:false, emailOk:false,
                 votos:{}, seguidos:{}, ultimaValidacao:null,
                 regiao:{ uf:"PR", municipio:"" } };
let S;
try { S = Object.assign({}, padrao, JSON.parse(localStorage.getItem("edp-demo") || "{}")); }
catch(e){ S = Object.assign({}, padrao); }
function salvar(){ try{ localStorage.setItem("edp-demo", JSON.stringify(S)); }catch(e){} }
/* Nesta etapa a confirmação para votar é só pelo e-mail (sem validação
   de celular/WhatsApp). Celular é obrigatório e único, mas não trava. */
const verificado = () => S.emailOk;

/* ---------- ligação com o backend ----------
   ONLINE = backend respondeu em /api/saude neste endereço.
   Sessão por cookie HttpOnly: o app NÃO guarda token (nem em
   localStorage); toda chamada vai com credentials same-origin e o
   login é descoberto em /api/eu. Token antigo de versões anteriores
   é apagado na abertura. */
try{ localStorage.removeItem("edp-token"); }catch(e){}
let ONLINE = false;
let conta = null;          // {email, celularMascarado, emailOk, celularOk, podeVotar, uf, municipio}
let placares = {};         // pautaId -> {favor, contra, total}
let pautasOnline = null;   // pautas vindas de /api/pautas (null = ainda não buscou)
let pautasServidor = { pagina:0, temMais:false, total:null };

async function api(caminho, metodo, corpo){
  const r = await fetch(caminho, {
    method: metodo || "GET",
    credentials: "same-origin",
    headers: {"Content-Type":"application/json"},
    body: corpo ? JSON.stringify(corpo) : undefined
  });
  let dados = {};
  try{ dados = await r.json(); }catch(e){}
  if(!r.ok){
    const e = new Error(dados.mensagem || dados.erro || "Algo não deu certo. Tente de novo.");
    e.status = r.status;
    throw e;
  }
  return dados;
}
function aplicarConta(resposta){
  /* Defensivo: /api/eu pode devolver o usuário direto ou em {usuario}. */
  const u = resposta && (resposta.usuario || resposta.user || resposta);
  conta = (u && (u.email || u.id)) ? {
    email: u.email || "",
    celularMascarado: u.celular ? String(u.celular).replace(/.(?=.{4})/g, "•") : "",
    emailOk: !!(u.email_verificado ?? u.emailOk),
    celularOk: !!(u.celular_verificado ?? u.celularOk),
    podeVotar: !!(u.pode_votar ?? u.podeVotar ?? u.email_verificado),
    motivo: u.motivo_nao_votar || "",
    revalidacaoVencida: /6 meses/.test(u.motivo_nao_votar || ""),
    uf: (u.uf || (u.regiao && u.regiao.uf) || "").toUpperCase(),
    municipio: u.municipio || (u.regiao && u.regiao.municipio) || ""
  } : null;
  if(conta){
    S.celularOk = conta.celularOk;
    S.emailOk = conta.emailOk && !conta.revalidacaoVencida;
    if(conta.uf || conta.municipio)
      S.regiao = { uf: conta.uf || S.regiao.uf, municipio: conta.municipio || S.regiao.municipio };
    salvar();
  }
  return conta;
}
async function carregarConta(){
  if(!ONLINE) return;
  try{ aplicarConta(await api("/api/eu")); }
  catch(e){ conta = null; /* 401 = sem sessão; não é erro para a pessoa */ }
}
/* Pauta que vem do servidor: aceita nivel/local estruturados quando o
   worker passar a devolvê-los; enquanto a coluna `esfera` for só texto
   ("MEU PAÍS · PL ...", "MEU ESTADO · ...", "MINHA CIDADE · Maringá ..."),
   o nível e o local são lidos desse texto. Nada é chutado: texto que não
   bate com nenhuma esfera conhecida fica como federal/Brasil só se disser
   "MEU PAÍS"; senão a pauta aparece com o selo original na esfera federal
   para não sumir — e o robô grava o selo no padrão acima. */
function nivelLocalDaPauta(p){
  const nivel = ["federal","estadual","municipal"].includes(p.nivel) ? p.nivel : null;
  if(nivel) return { nivel, local: p.local || esferaInfo(nivel).local };
  const texto = String(p.esfera || "").toUpperCase();
  if(texto.includes("PAIÇANDU") || texto.includes("PAICANDU"))
    return { nivel:"municipal", local:"Paiçandu" };
  if(texto.includes("MARINGÁ") || texto.includes("MARINGA"))
    return { nivel:"municipal", local:"Maringá" };
  if(texto.includes("MINHA CIDADE") || texto.includes("MUNICIPAL"))
    return { nivel:"municipal", local:"Maringá e Paiçandu" };
  if(texto.includes("MEU ESTADO") || texto.includes("ESTADUAL") ||
     texto.includes("PARANÁ") || texto.includes("ALEP"))
    return { nivel:"estadual", local:"Paraná" };
  return { nivel:"federal", local:"Brasil" };
}
function situacaoDaPauta(p){
  const t = String(p.situacao || p.status || p.estado || "").toLowerCase();
  if(/encerr|aprovad|rejeitad|sancionad|arquivad|conclu/.test(t)) return "encerrada";
  return "aberta";
}
function normalizarPautaOnline(p){
  const { nivel, local } = nivelLocalDaPauta(p);
  return { id:p.id, nivel, local,
    esfera:p.esfera || esferaInfo(nivel).rotulo.toUpperCase(),
    prazo:p.prazo || "", titulo:p.titulo || "", texto:p.texto || p.resumo || "",
    tema:p.tema || p.categoria || "",
    situacao:situacaoDaPauta(p),
    resultadoOficial:p.resultado_oficial || p.resultado || "",
    prevista:p.data_prevista || p.prevista || p.data_votacao || p.votacao_prevista || "",
    previstaRotulo:p.prevista_rotulo || "",
    autor:p.autor || p.politico || p.parlamentar || "",
    uf:(p.uf || "").toUpperCase(), municipio:p.municipio || "",
    fonte:p.fonte || "", fonteUrl:p.fonte_url || p.url_fonte || p.link_oficial || p.url || "",
    fonteData:p.fonte_data || p.consultado_em || p.data_consulta || "",
    votos:(p.placar && p.placar.total) || 0,
    favor:(p.placar && p.placar.favor) || 0, real:true };
}
/* Todas as pautas conhecidas: as embutidas (reais, com fonte) mais as
   do servidor quando ONLINE. Servidor vence no mesmo id, sem apagar o
   nivel/local embutido se o servidor ainda não mandar os campos. */
function todasPautas(){
  const porId = new Map(PAUTAS.map(p => [p.id, p]));
  for(const p of (pautasOnline || [])){
    const embutida = porId.get(p.id);
    porId.set(p.id, embutida
      ? Object.assign({}, embutida, p, {
          nivel:embutida.nivel, local:embutida.local,
          situacao:p.situacao || embutida.situacao,
          tema:p.tema || embutida.tema,
          fonte:p.fonte || embutida.fonte,
          fonteUrl:p.fonteUrl || embutida.fonteUrl,
          fonteData:p.fonteData || embutida.fonteData,
          resultadoOficial:p.resultadoOficial || embutida.resultadoOficial || "" })
      : p);
  }
  return [...porId.values()];
}
function pautasDaEsfera(nivel, local, incluirEncerradas){
  return ordenarPautas(todasPautas().filter(p => p.nivel === nivel &&
    (incluirEncerradas || p.situacao !== "encerrada") &&
    (!local || local === "todas" || p.local === local ||
     p.local === "Maringá e Paiçandu")));
}
/* /api/pautas defensivo: pede pagina/limite/busca/esfera/situacao/região.
   Se o servidor paginar, devolve total/tem_mais e a gente busca a próxima
   página no "carregar mais". Se ignorar os parâmetros e mandar tudo, a
   paginação é feita aqui. Nenhuma pauta é inventada no app. */
async function buscarPautasServidor(opcoes){
  if(!ONLINE) return false;
  const o = Object.assign({ pagina:1, limite:50, busca:"", esfera:"",
                            situacao:"", acrescentar:false }, opcoes || {});
  const q = new URLSearchParams();
  q.set("pagina", o.pagina); q.set("limite", o.limite);
  if(o.busca) q.set("busca", o.busca);
  if(o.esfera && o.esfera !== "todas") q.set("esfera", o.esfera);
  if(o.situacao && o.situacao !== "todas") q.set("situacao", o.situacao);
  const r = regiaoAtual();
  if(r.uf) q.set("uf", r.uf);
  if(r.municipio) q.set("municipio", r.municipio);
  try{
    const resp = await api("/api/pautas?" + q.toString());
    const lista = Array.isArray(resp) ? resp
      : (resp.pautas || resp.dados || resp.itens || []);
    if(!Array.isArray(lista)) return false;
    const novas = lista.map(normalizarPautaOnline);
    if(o.acrescentar && pautasOnline){
      const ids = new Set(pautasOnline.map(p => p.id));
      pautasOnline = pautasOnline.concat(novas.filter(p => !ids.has(p.id)));
    } else if(o.busca || o.esfera || o.situacao){
      /* busca filtrada no servidor soma ao que já temos, sem apagar o resto */
      const ids = new Set((pautasOnline || []).map(p => p.id));
      pautasOnline = (pautasOnline || []).concat(novas.filter(p => !ids.has(p.id)));
    } else {
      pautasOnline = novas;
    }
    for(const p of lista) if(p.placar) placares[p.id] = p.placar;
    const total = (resp && (resp.total ?? resp.total_itens)) ?? null;
    pautasServidor = {
      pagina: (resp && resp.pagina) || o.pagina,
      total,
      temMais: !!(resp && (resp.tem_mais ?? resp.temMais ??
        (resp.total_paginas && o.pagina < resp.total_paginas) ??
        (total !== null && o.pagina * o.limite < total)))
    };
    return true;
  }catch(e){ return false; }
}
async function carregarPautasOnline(){ await buscarPautasServidor({ pagina:1 }); }
async function carregarPlacares(){
  if(!ONLINE) return;
  for(const p of todasPautas()){
    try{ placares[p.id] = await api("/api/pautas/" + encodeURIComponent(p.id) + "/placar"); }catch(e){}
  }
}
const TEXTO_GUARDADO = "Guardamos só e-mail, celular, região (UF/cidade) e o CPF como hash embaralhado — o CPF legível não fica guardado.";
function pintarBanner(){
  const b = document.querySelector("#demoBanner");
  if(!b) return;
  if(ONLINE){
    b.classList.add("online");
    b.textContent = "NO AR — servidor conectado. " + TEXTO_GUARDADO;
  } else {
    b.classList.remove("online");
    b.textContent = "FORA DO AR — o servidor não respondeu agora; cadastro e voto estão indisponíveis e nada é coletado neste aparelho. " + TEXTO_GUARDADO;
  }
}
async function detectarBackend(){
  if(!location.protocol.startsWith("http")){ pintarBanner(); return; } // arquivo isolado: fora do ar
  try{
    const ctrl = new AbortController();
    const t = setTimeout(()=>ctrl.abort(), 2500);
    const r = await fetch("/api/saude", {signal: ctrl.signal, credentials:"same-origin"});
    clearTimeout(t);
    if(r.ok){ ONLINE = true; }
  }catch(e){ ONLINE = false; }
  pintarBanner();
  if(ONLINE){ await carregarConta(); await carregarPautasOnline(); await carregarPlacares(); }
}

function toast(msg){
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(t._h); t._h = setTimeout(()=>t.classList.remove("show"), 3200);
}
function hashDemo(txt){
  let h1=0xdeadbeef, h2=0x41c6ce57;
  for(let i=0;i<txt.length;i++){ const c=txt.charCodeAt(i);
    h1=Math.imul(h1^c,2654435761); h2=Math.imul(h2^c,1597334677); }
  const hex=n=>("0000000"+(n>>>0).toString(16)).slice(-8).toUpperCase();
  return "EDP-"+hex(h1)+"-"+hex(h2);
}
const esc = s => s.replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));

/* ---------- navegação ---------- */
let pilha = [];
function ir(tela, arg, empilhar){
  if(empilhar !== false && pilha[pilha.length-1]?.tela !== tela)
    pilha.push({tela, arg});
  TELAS[tela](arg);
  document.querySelectorAll("#tabbar button").forEach(b => {
    const ativa = b.dataset.tab === tela;
    b.classList.toggle("on", ativa);
    if(ativa) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  backBtn.hidden = pilha.length <= 1;
  view.scrollTop = 0; window.scrollTo(0,0);
}
backBtn.onclick = () => {
  pilha.pop();
  const ant = pilha[pilha.length-1] || {tela:"inicio"};
  ir(ant.tela, ant.arg, false);
  backBtn.hidden = pilha.length <= 1;
};
document.querySelectorAll("#tabbar button").forEach(b =>
  b.onclick = () => { pilha = []; pautaDetalhe = null; ir(b.dataset.tab); });

const EMAIL_CORRECAO = "exercitodopovobr@gmail.com";
const VERSAO_LEGAL = "Versão 0.1 — 28/12/2026 · em revisão jurídica";
function naoPartidoHTML(){
  return `<div class="note" style="margin-top:0"><b>Não é partido, não pede dinheiro e não convoca ato.</b>
    É uma ferramenta cívica gratuita para acompanhar o voto dos políticos com dado oficial.
    Achou um erro? Canal de correção:
    <a href="mailto:${EMAIL_CORRECAO}">${EMAIL_CORRECAO}</a>.</div>`;
}
/* Número oficial sempre como link para a fonte, com data de consulta. */
function fonteHTML(texto, url, data){
  const rotulo = esc(texto || "Fonte oficial");
  const quando = data ? ` · consultado em ${esc(data)}` : "";
  return url
    ? `<p class="fonte">Fonte: <a href="${escAttr(url)}" target="_blank" rel="noopener">${rotulo} ↗</a>${quando}</p>`
    : `<p class="fonte">Fonte: ${rotulo}${quando}</p>`;
}
const MIN_PLACAR = 50;
const AVISO_PLACAR = "O placar do povo <b>não é pesquisa representativa</b>: é a participação voluntária de quem usa o app, com conta verificada.";
/* Abaixo de 50 votos verificados: só a contagem absoluta, sem %,
   sem barra e sem dizer quem está na frente. */
function placarHTML(id, congelado){
  const pl = placares[id];
  const total = pl ? (pl.total || 0) : 0;
  if(!ONLINE || !pl || total < MIN_PLACAR){
    return `<div class="note" style="margin-bottom:0"><b>Placar do povo${congelado ? " (congelado no encerramento)" : ""}:</b>
      ${total.toLocaleString("pt-BR")} voto(s) verificado(s) até agora —
      <b>ainda não há placar</b> (ele só aparece com ${MIN_PLACAR} votos verificados ou mais).
      <br><span class="small">${AVISO_PLACAR}</span></div>`;
  }
  const pct = Math.round(100 * pl.favor / total);
  return `<p class="small muted" style="margin-top:14px"><b>Como o povo verificado votou</b>${congelado ? " (placar congelado no encerramento)" : ""}</p>
    <div class="bar" role="img" aria-label="A favor ${pct} por cento, contra ${100-pct} por cento">
      <div class="f" style="width:${pct}%"></div><div class="c" style="flex:1"></div></div>
    <div class="legend"><span class="f">✓ A favor: ${pl.favor.toLocaleString("pt-BR")} (${pct}%)</span>
      <span class="c">Contra: ${pl.contra.toLocaleString("pt-BR")} (${100-pct}%) ✕</span></div>
    <p class="small muted">${total.toLocaleString("pt-BR")} voto(s) de conta verificada.
      <br>${AVISO_PLACAR}</p>`;
}
function regiaoAtual(){
  return { uf:(conta && conta.uf) || S.regiao.uf || "PR",
           municipio:(conta && conta.municipio) || S.regiao.municipio || "" };
}
function dataPrevista(p){
  const bruto = p.prevista || "";
  let m = String(bruto).match(/(\d{4})-(\d{2})-(\d{2})/);
  if(m) return new Date(+m[1], +m[2]-1, +m[3]);
  m = String(bruto).match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if(m) return new Date(+m[3], +m[2]-1, +m[1]);
  return null;
}
function previstaRotulo(p){
  const d = dataPrevista(p);
  if(d) return "Votação prevista: " + d.toLocaleDateString("pt-BR");
  if(p.previstaRotulo) return "Votação prevista: " + p.previstaRotulo;
  return p.prazo || "Data de votação ainda não marcada na fonte oficial";
}
/* Ordem: abertas primeiro; região da pessoa (cidade, depois estado)
   primeiro; dentro disso, votação prevista mais próxima primeiro. */
function ordenarPautas(lista){
  const r = regiaoAtual();
  const pesoRegiao = p =>
    (r.municipio && (p.local === r.municipio || p.municipio === r.municipio)) ? 0 :
    (p.nivel === "estadual" && (p.local === "Paraná" ? r.uf === "PR" : p.uf === r.uf)) ? 1 :
    p.nivel === "municipal" ? 2 : p.nivel === "estadual" ? 3 : 4;
  return lista.slice().sort((a,b) => {
    const enc = (a.situacao === "encerrada") - (b.situacao === "encerrada");
    if(enc) return enc;
    const reg = pesoRegiao(a) - pesoRegiao(b);
    if(reg) return reg;
    const da = dataPrevista(a), db = dataPrevista(b);
    if(da && db) return da - db;
    if(da) return -1;
    if(db) return 1;
    return 0;
  });
}
const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
function camposRegiaoHTML(prefixo){
  const r = regiaoAtual();
  return `
    <label class="field" for="${prefixo}Uf">Estado (UF) onde você mora</label>
    <select id="${prefixo}Uf" autocomplete="address-level1">
      ${UFS.map(uf => `<option value="${uf}" ${uf===r.uf?"selected":""}>${uf}</option>`).join("")}
    </select>
    <label class="field" for="${prefixo}Municipio">Cidade onde você mora</label>
    <input type="text" id="${prefixo}Municipio" list="cidades-sugeridas"
      placeholder="Ex.: Maringá" value="${escAttr(r.municipio)}" autocomplete="address-level2">
    <datalist id="cidades-sugeridas"><option value="Maringá"></option><option value="Paiçandu"></option></datalist>
    <p class="small muted" style="margin-top:8px">A região serve só para mostrar primeiro
      as pautas do seu estado e da sua cidade. Você pode corrigir quando quiser.</p>
    <button type="button" class="btn ghost block" onclick="usarLocalizacao('${prefixo}')">
      Usar minha localização (opcional)</button>
    <p class="small muted" id="${prefixo}LocMsg" aria-live="polite"></p>`;
}
/* Localização só com permissão da pessoa, só para sugerir UF/cidade
   (Maringá/Paiçandu/PR por faixa aproximada). Coordenada não é
   enviada nem guardada; o campo continua editável. */
function usarLocalizacao(prefixo){
  const msg = document.querySelector("#" + prefixo + "LocMsg");
  if(!navigator.geolocation){ if(msg) msg.textContent = "Este aparelho não oferece localização. Escolha UF e cidade manualmente."; return; }
  if(msg) msg.textContent = "Pedindo permissão de localização…";
  navigator.geolocation.getCurrentPosition(pos => {
    const { latitude:lat, longitude:lon } = pos.coords;
    let cidade = "";
    if(lat > -23.55 && lat < -23.35 && lon > -52.12 && lon <= -52.03) cidade = "Paiçandu";
    else if(lat > -23.60 && lat < -23.25 && lon > -52.03 && lon < -51.75) cidade = "Maringá";
    const noParana = lat > -26.8 && lat < -22.5 && lon > -54.7 && lon < -48.0;
    if(cidade || noParana){
      document.querySelector("#" + prefixo + "Uf").value = "PR";
      if(cidade) document.querySelector("#" + prefixo + "Municipio").value = cidade;
      if(msg) msg.textContent = "Sugestão preenchida" + (cidade ? ": PR · " + cidade : ": PR") +
        ". Confira e corrija se estiver errado — nada foi guardado da sua localização.";
    } else if(msg){
      msg.textContent = "Não consegui identificar sua cidade aqui. Escolha UF e cidade manualmente — nada foi guardado da sua localização.";
    }
  }, () => { if(msg) msg.textContent = "Localização não autorizada. Sem problema: escolha UF e cidade manualmente."; },
  { timeout: 8000, maximumAge: 600000 });
}
function rodapeLegal(){
  return `<nav class="rodape-legal" aria-label="Informações do projeto">
    <button onclick="ir('sobre')">Sobre</button>
    <button onclick="ir('privacidade')">Privacidade</button>
    <button onclick="ir('termos')">Termos de uso</button>
    <button onclick="ir('metodologia')">Metodologia e correção</button>
  </nav>`;
}
function travaVoto(){
  return `<div class="note warn">🔒 <b>Só vota quem tem conta verificada</b> — por enquanto, a confirmação é pelo e-mail.
    Você pode ler tudo. Para votar, confirme seu e-mail.
    <div style="margin-top:12px"><button class="btn gold" onclick="ir('verificar')">Verificar minha conta</button></div></div>`;
}

/* ---------- seletor de esfera (país / estado / cidade, todos ativos) ---------- */
let filtroEsfera = "federal";   // esfera aberta na tela de votar
let cidadeSel = "todas";        // "todas" | "Maringá" | "Paiçandu"
const escAttr = s => esc(String(s)).replace(/'/g, "&#39;");
function seletorEsferaHTML(acao){
  return `<div class="chips" role="group" aria-label="Escolher esfera">${ESFERAS.map(e =>
    `<button class="chip ${filtroEsfera===e.nivel?"on":""}"
      onclick="${acao}('${e.nivel}')">${e.rotulo}${e.nivel==="federal"?"":" · "+e.local}</button>`).join("")}</div>`;
}
/* Troca a esfera e fica na tela de votar. */
function trocarEsferaVotar(nivel){
  filtroEsfera = nivel;
  filtroPautas.esfera = nivel;
  pautaDetalhe = null;
  ir("votar", null, false);
}
/* Troca a esfera indo para a tela dela (início/estado/cidade). */
function selecionarEsfera(nivel){
  filtroEsfera = nivel;
  pautaDetalhe = null;
  ir(nivel==="estadual" ? "estado" : nivel==="municipal" ? "cidade" : "votar");
}
function trocarCidade(local){
  cidadeSel = local;
  ir("cidade", null, false);
}
/* Estado vazio honesto: nenhuma pauta inventada, fonte oficial à mão. */
function semPautaHTML(nivel, local){
  if(nivel === "municipal" && local && local !== "todas"){
    const c = CIDADES.find(x => x.local === local) || CIDADES[0];
    return `<div class="note" style="margin-top:0"><b>Nenhuma pauta de ${esc(c.local)} aberta ainda.</b>
      Aqui só entra pauta oficial coletada — ${esc(c.coleta)}.
      Enquanto isso, acompanhe direto na fonte oficial:
      <a href="${c.fonteUrl}" target="_blank" rel="noopener">${esc(c.fonteNome)}</a>.</div>`;
  }
  const e = esferaInfo(nivel);
  const coleta = nivel === "estadual"
    ? "o robô coleta as proposições da Assembleia Legislativa do Paraná (ALEP)"
    : nivel === "municipal"
      ? "o robô coleta as matérias da Câmara de Maringá (SAPL); Paiçandu ainda não publica dado aberto legislativo coletável"
      : "o robô coleta as proposições da Câmara e do Senado";
  return `<div class="note" style="margin-top:0"><b>Nenhuma pauta ${nivel==="estadual"?"estadual":nivel==="municipal"?"municipal":"federal"} aberta ainda.</b>
    Aqui só entra pauta oficial coletada — ${coleta}.
    Enquanto isso, acompanhe direto na fonte oficial:
    <a href="${e.fonteUrl}" target="_blank" rel="noopener">${esc(e.fonteNome)}</a>.</div>`;
}
function pautaCardHTML(x){
  const encerrada = x.situacao === "encerrada";
  return `<article class="card">
    <div class="spread"><span class="tag">${esc(x.esfera)}</span>
      <span class="tag ${encerrada ? "alerta" : "ativo"}">${encerrada ? "ENCERRADA" : "ABERTA"}</span></div>
    <h3 style="margin-top:10px;font-size:19px">${esc(x.titulo)}</h3>
    <p class="muted small" style="margin:0">${esc(esferaInfo(x.nivel).rotulo)} · ${esc(x.local)}
      ${x.tema ? " · " + esc(x.tema) : ""}${x.autor ? " · " + esc(x.autor) : ""}<br>
      ${esc(encerrada ? (x.prazo || "Encerrada") : previstaRotulo(x))}</p>
    ${S.votos[x.id] ? `<span class="tag ativo" style="margin-top:8px">VOCÊ JÁ VOTOU</span>` : ""}
    ${fonteHTML(x.fonte || esferaInfo(x.nivel).fonteNome, x.fonteUrl || esferaInfo(x.nivel).fonteUrl, x.fonteData)}
    <button class="btn ${encerrada ? "ghost" : ""} block" style="margin-top:10px"
      onclick="abrirPauta('${escAttr(x.id)}')">${encerrada ? "Ver resultado e arquivo" : "Abrir pauta e votar"}</button>
  </article>`;
}
function listaPautasHTML(lista){ return lista.map(pautaCardHTML).join(""); }

/* ---------- telas ---------- */
const TELAS = {};

TELAS.abertura = () => {
  topSub.textContent = "Você vota. Ele vota. Você compara.";
  view.innerHTML = `
    <div class="splash">
      <span class="shield" aria-hidden="true">★</span>
      <h1>Exército do Povo</h1>
      <p class="slogan">Você vota. Ele vota.<br><b>Você compara.</b></p>
      <p class="muted" style="margin-top:16px">O povo vota nas pautas antes do Congresso
      e depois confere, um por um, como cada político votou.</p>
    </div>
    ${naoPartidoHTML()}
    <button class="btn block" onclick="entrar()">Entrar e olhar</button>
    <p class="small muted" style="text-align:center;margin-top:14px">
      ${ONLINE
        ? "Só vota quem tem o <b>e-mail confirmado</b>. 1 CPF = 1 e-mail = 1 celular, sem repetir. Seu voto é secreto: identidade e voto ficam separados."
        : "O servidor está fora do ar agora: dá para ler os dados oficiais, mas cadastro e voto ficam indisponíveis até ele voltar."}</p>
    ${rodapeLegal()}`;
};
function entrar(){ S.entrou = true; salvar(); pilha = []; ir("inicio"); }

TELAS.inicio = () => {
  topSub.textContent = "Maringá · Paraná · Brasil";
  const r = regiaoAtual();
  const deputados = POLITICOS.slice().sort((a,b) =>
    parseInt(b.votosEleicao.replace(/\D/g,""),10) - parseInt(a.votosEleicao.replace(/\D/g,""),10));
  view.innerHTML = `
    <h1>Quem manda em mim</h1>
    ${naoPartidoHTML()}
    ${r.municipio ? `<p class="small muted">Sua região no cadastro: <b>${esc(r.municipio)}/${esc(r.uf)}</b> — pautas da sua cidade e do seu estado aparecem primeiro em Votar.</p>` : ""}
    <button class="card esfera on" onclick="selecionarEsfera('federal')">
      <div class="spread"><h3 style="font-size:20px">Meu país</h3><span class="tag ativo">ATIVO</span></div>
      <div class="row" style="margin-top:8px"><span class="avatar">👤</span>
        <div><b>Presidente, deputados federais</b><br><span class="muted">e senadores</span></div></div>
      <p class="muted" style="margin:10px 0 0">Pautas, votos e emendas — toque para votar</p>
    </button>
    <button class="card esfera on" onclick="selecionarEsfera('estadual')">
      <div class="spread"><h3 style="font-size:20px">Meu estado · Paraná</h3><span class="tag ativo">ATIVO</span></div>
      <div class="row" style="margin-top:8px"><span class="avatar">👤</span>
        <div><b>Governador e deputados</b><br><span class="muted">estaduais (ALEP)</span></div></div>
      <p class="muted" style="margin:10px 0 0">Pautas do Paraná — toque para ver</p>
    </button>
    <button class="card esfera on" onclick="selecionarEsfera('municipal')">
      <div class="spread"><h3 style="font-size:20px">Minha cidade</h3><span class="tag ativo">ATIVO</span></div>
      <div class="row" style="margin-top:8px"><span class="avatar">👤</span>
        <div><b>Prefeito e vereadores</b><br><span class="muted">Maringá e Paiçandu</span></div></div>
      <p class="muted" style="margin:10px 0 0">Pautas da cidade — toque para ver</p>
    </button>
    <button class="cta-navy" onclick="pautaDetalhe=null;ir('votar')">
      <strong>Todas as pautas em votação</strong>
      <span>País, estado e cidade — vote antes de eles votarem →</span>
    </button>
    <button class="cta-gold" onclick="ir('observatorio')">
      <span class="qmark">R$</span>
      <span><b style="font-size:18px;color:var(--navy)">Observatório das prefeituras</b><br>
      Gastos de Maringá e Paiçandu com fonte oficial →</span>
    </button>
    <button class="cta-gold" onclick="ir('quemfaz')">
      <span class="qmark">?</span>
      <span><b style="font-size:18px;color:var(--navy)">Entenda quem faz o quê</b><br>
      Cidade, estado e país sem confusão →</span>
    </button>
    <h2>Deputados federais do Paraná eleitos em 2026</h2>
    <p class="small muted">Amostra de 6 nomes da bancada do Paraná (são 30 cadeiras),
      ordenados por votos na eleição. Assumem em 01/02/2027. Toque para ver a ficha.</p>
    ${deputados.map(p => `
      <button class="card row" onclick="ir('ficha','${p.id}')">
        <span class="avatar">👤</span>
        <span style="flex:1"><b>${p.nome}</b><br><span class="muted">${p.cargo}<br>${p.votosEleicao}</span><br>
        <span class="tag fase">AINDA SEM CONSULTA OFICIAL</span></span>
        <span class="chev">›</span>
      </button>`).join("")}
    ${fonteHTML(FONTE_BANCADA, FONTE_BANCADA_URL, FONTE_BANCADA_DATA)}
    ${rodapeLegal()}
    `;
};

TELAS.estado = () => {
  filtroEsfera = "estadual";
  topSub.textContent = "Meu estado · Paraná";
  const e = esferaInfo("estadual");
  const lista = pautasDaEsfera("estadual");
  view.innerHTML = `
    <h1>Meu estado · Paraná</h1>
    ${seletorEsferaHTML("selecionarEsfera")}
    <span class="tag ativo">ATIVO</span>
    <div class="card" style="margin-top:14px">
      <h3>${e.quem}</h3>
      <p class="muted"><b>O que o estado decide:</b> ${e.decide}</p>
      <p class="muted">Você vota nas pautas do Paraná aqui e depois compara com o
      voto de cada deputado estadual na ALEP. Só entra pauta oficial coletada,
      com fonte e data — nada inventado.</p>
      <p class="fonte">Fonte oficial: <a href="${e.fonteUrl}" target="_blank" rel="noopener">${e.fonteNome}</a></p>
    </div>
    <h2>Pautas do Paraná abertas</h2>
    ${lista.length ? listaPautasHTML(lista) : semPautaHTML("estadual")}
    <button class="cta-gold" onclick="ir('quemfaz')">
      <span class="qmark">?</span>
      <span><b style="font-size:17px;color:var(--navy)">O que o estado faz por você?</b><br>
      Polícia, hospital estadual, ensino médio →</span>
    </button>
    `;
};

TELAS.cidade = () => {
  filtroEsfera = "municipal";
  topSub.textContent = "Minha cidade · Maringá e Paiçandu";
  const e = esferaInfo("municipal");
  const lista = pautasDaEsfera("municipal", cidadeSel);
  view.innerHTML = `
    <h1>Minha cidade</h1>
    ${seletorEsferaHTML("selecionarEsfera")}
    <span class="tag ativo">ATIVO</span>
    <div class="card" style="margin-top:14px">
      <h3>${e.quem} — Maringá e Paiçandu</h3>
      <p class="muted"><b>O que a cidade decide:</b> ${e.decide}</p>
      <p class="muted">É a esfera que mais mexe com o seu dia. Você vota nas pautas
      da cidade aqui e depois compara com o voto de cada vereador. Só entra pauta
      oficial coletada, com fonte e data — nada inventado.</p>
    </div>
    <div class="chips" role="group" aria-label="Escolher cidade">
      ${[["todas","Maringá e Paiçandu"],["Maringá","Maringá"],["Paiçandu","Paiçandu"]].map(([k,n]) =>
        `<button class="chip ${cidadeSel===k?"on":""}" onclick="trocarCidade('${k}')">${n}</button>`).join("")}
    </div>
    <h2>Pautas da cidade abertas</h2>
    ${lista.length ? listaPautasHTML(lista) : semPautaHTML("municipal", cidadeSel)}
    ${CIDADES.map(c => `<p class="fonte">Fonte oficial de ${c.local}:
      <a href="${c.fonteUrl}" target="_blank" rel="noopener">${c.fonteNome}</a></p>`).join("")}
    <button class="cta-gold" onclick="ir('reclamo')">
      <span class="qmark">?</span>
      <span><b style="font-size:17px;color:var(--navy)">Para quem eu reclamo?</b><br>
      O problema certo, na esfera certa →</span>
    </button>
    `;
};

/* Votar acompanha as assembleias das três esferas: lista TODAS as
   pautas em votação que o robô coletou de fonte oficial (Câmara/Senado,
   ALEP, câmaras de Maringá/Paiçandu), não uma seleção. Filtros por
   esfera, cidade/estado, tema e situação; busca por texto/político;
   região do cadastro primeiro; data prevista mais próxima primeiro;
   "carregar mais" para volume grande (servidor ou aqui). */
let pautaDetalhe = null;
let filtroPautas = { esfera:"todas", local:"todas", tema:"todas",
                     situacao:"aberta", busca:"" };
let mostrarPautas = 20;
function temasDisponiveis(){
  return [...new Set(todasPautas().map(p => p.tema).filter(Boolean))].sort();
}
function pautasFiltradas(){
  const f = filtroPautas, r = regiaoAtual();
  const q = f.busca.trim().toLowerCase();
  return ordenarPautas(todasPautas().filter(p =>
    (f.esfera === "todas" || p.nivel === f.esfera) &&
    (f.situacao === "todas" || p.situacao === f.situacao) &&
    (f.tema === "todas" || p.tema === f.tema) &&
    (f.local === "todas" ||
     (f.local === "minha-regiao"
       ? (p.local === r.municipio || p.municipio === r.municipio ||
          (p.nivel === "estadual" && r.uf === "PR") || p.uf === r.uf)
       : p.local === f.local || p.municipio === f.local ||
         (f.local === "Paraná" && p.nivel === "estadual") ||
         (f.local === "Brasil" && p.nivel === "federal"))) &&
    (!q || (p.titulo + " " + p.texto + " " + p.esfera + " " + (p.autor||"") +
            " " + (p.tema||"") + " " + p.local).toLowerCase().includes(q))));
}
function politicosDaBusca(){
  const q = filtroPautas.busca.trim().toLowerCase();
  if(q.length < 3) return "";
  const achados = POLITICOS.filter(p => p.nome.toLowerCase().includes(q));
  const nominais = VOTOS_IA.filter(v => v.split("|")[0].toLowerCase().includes(q)).length;
  if(!achados.length && !nominais) return "";
  return `<div class="card"><h3>Políticos encontrados na busca</h3>
    ${achados.map(p => `<button class="card row" style="margin-bottom:8px" onclick="ir('ficha','${p.id}')">
      <span style="flex:1"><b>${p.nome}</b><br><span class="muted small">${p.cargo}</span></span>
      <span class="chev">›</span></button>`).join("")}
    ${nominais ? `<button class="btn ghost block" onclick="buscaVoto='${escAttr(filtroPautas.busca)}';ir('votosNominais')">
      Ver ${nominais} voto(s) nominal(is) com esse nome — PL 2.338/2023</button>` : ""}
  </div>`;
}
function listaVotarHTML(){
  const lista = pautasFiltradas();
  const visiveis = lista.slice(0, mostrarPautas);
  let vazio = "";
  if(!lista.length){
    if(filtroPautas.local === "Paiçandu" || filtroPautas.esfera === "municipal")
      vazio = semPautaHTML("municipal", filtroPautas.local === "Paiçandu" ? "Paiçandu" : cidadeSel);
    else if(filtroPautas.esfera !== "todas")
      vazio = semPautaHTML(filtroPautas.esfera, null);
    else
      vazio = `<div class="note" style="margin-top:0"><b>Nenhuma pauta encontrada com esses filtros.</b>
        Só entra pauta oficial coletada, com fonte e data — nada inventado.
        ${ONLINE ? "" : "E o servidor está fora do ar: quando voltar, a lista completa das assembleias aparece aqui."}</div>`;
  }
  return `${politicosDaBusca()}
    <p class="muted small" aria-live="polite">${lista.length} pauta(s) ${filtroPautas.situacao === "aberta" ? "aberta(s)" : filtroPautas.situacao === "encerrada" ? "encerrada(s)" : ""} encontrada(s)
      ${pautasServidor.total ? " · " + pautasServidor.total + " no servidor" : ""}
      — sua região primeiro, votação prevista mais próxima primeiro.</p>
    ${vazio}${listaPautasHTML(visiveis)}
    ${(lista.length > mostrarPautas || pautasServidor.temMais)
      ? `<button class="btn block" onclick="carregarMaisPautas()">Carregar mais pautas</button>` : ""}`;
}
async function carregarMaisPautas(){
  if(pautasServidor.temMais){
    const ok = await buscarPautasServidor({ pagina:pautasServidor.pagina + 1,
      busca:filtroPautas.busca, esfera:filtroPautas.esfera,
      situacao:filtroPautas.situacao, acrescentar:true });
    if(!ok) toast("Não consegui buscar mais pautas agora.");
  }
  mostrarPautas += 20;
  const box = $("#listaPautas"); if(box) box.innerHTML = listaVotarHTML();
}
function atualizarFiltroPautas(campo, valor){
  filtroPautas[campo] = valor;
  if(campo === "esfera") filtroEsfera = valor === "todas" ? filtroEsfera : valor;
  mostrarPautas = 20;
  const box = $("#listaPautas"); if(box) box.innerHTML = listaVotarHTML();
}
async function buscarPautasTexto(){
  filtroPautas.busca = ($("#buscaPauta") || {}).value || "";
  mostrarPautas = 20;
  const box = $("#listaPautas"); if(box) box.innerHTML = listaVotarHTML();
  /* busca também no servidor (ele pode ter pauta que ainda não veio) */
  if(ONLINE && filtroPautas.busca.trim().length >= 3){
    await buscarPautasServidor({ pagina:1, busca:filtroPautas.busca,
      esfera:filtroPautas.esfera, situacao:filtroPautas.situacao });
    const b2 = $("#listaPautas"); if(b2) b2.innerHTML = listaVotarHTML();
  }
}
TELAS.votar = () => {
  if(pautaDetalhe) return telaPautaDetalhe(pautaDetalhe);
  topSub.textContent = "Todas as pautas em votação";
  const f = filtroPautas, r = regiaoAtual();
  const op = (v, rotulo, atual) =>
    `<option value="${escAttr(v)}" ${v===atual?"selected":""}>${rotulo}</option>`;
  view.innerHTML = `
    <h1>Votar</h1>
    <p class="muted">Todas as pautas em votação nas assembleias das três esferas —
      país, Paraná e sua cidade — coletadas de fonte oficial pelo robô.
      Não é uma seleção: pauta sem fonte oficial não entra, e nenhuma é inventada aqui.</p>
    <div class="filtros">
      <div><label class="field" for="fEsfera">Esfera</label>
        <select id="fEsfera" onchange="atualizarFiltroPautas('esfera',this.value)">
          ${op("todas","Todas as esferas",f.esfera)}${op("federal","Meu país",f.esfera)}
          ${op("estadual","Meu estado · Paraná",f.esfera)}${op("municipal","Minha cidade",f.esfera)}
        </select></div>
      <div><label class="field" for="fLocal">Cidade / estado</label>
        <select id="fLocal" onchange="atualizarFiltroPautas('local',this.value)">
          ${op("todas","Todos os lugares",f.local)}
          ${op("minha-regiao","Minha região" + (r.municipio ? " ("+r.municipio+"/"+r.uf+")" : ""),f.local)}
          ${op("Brasil","Brasil",f.local)}${op("Paraná","Paraná",f.local)}
          ${op("Maringá","Maringá",f.local)}${op("Paiçandu","Paiçandu",f.local)}
        </select></div>
      <div><label class="field" for="fTema">Tema</label>
        <select id="fTema" onchange="atualizarFiltroPautas('tema',this.value)">
          ${op("todas","Todos os temas",f.tema)}
          ${temasDisponiveis().map(t => op(t,t,f.tema)).join("")}
        </select></div>
      <div><label class="field" for="fSituacao">Situação</label>
        <select id="fSituacao" onchange="atualizarFiltroPautas('situacao',this.value)">
          ${op("aberta","Abertas para votar",f.situacao)}
          ${op("encerrada","Encerradas (arquivo)",f.situacao)}
          ${op("todas","Abertas e encerradas",f.situacao)}
        </select></div>
    </div>
    <label class="field" for="buscaPauta">Buscar por texto ou político</label>
    <div class="busca-linha">
      <input type="text" id="buscaPauta" class="busca" placeholder="Ex.: inteligência artificial, saúde, nome do político…"
        value="${escAttr(f.busca)}" onkeydown="if(event.key==='Enter')buscarPautasTexto()">
      <button class="btn" onclick="buscarPautasTexto()">Buscar</button>
    </div>
    <div id="listaPautas" style="margin-top:16px">${listaVotarHTML()}</div>
    <div class="note">Seu voto é secreto. Ninguém sabe como você votou — nem a gente.
      Só vota quem tem o e-mail confirmado, em qualquer esfera.<br>
      <span class="small">${AVISO_PLACAR}</span></div>`;
};
function telaPautaDetalhe(id){
  const p = todasPautas().find(x => x.id === id);
  if(!p){ pautaDetalhe = null; return TELAS.votar(); }
  const encerrada = p.situacao === "encerrada";
  topSub.textContent = (encerrada ? "Pauta encerrada · arquivo" : "Pauta aberta") +
    " · " + esferaInfo(p.nivel).rotulo;
  const meu = S.votos[p.id];
  view.innerHTML = `
    <button class="btn ghost" onclick="pautaDetalhe=null;ir('votar',null,false)">← Todas as pautas</button>
    <div class="spread" style="margin-top:16px"><span class="tag">${esc(p.esfera)}</span>
      <span class="tag ${encerrada ? "alerta" : "ativo"}">${encerrada ? "ENCERRADA" : "ABERTA"}</span></div>
    <div class="card" style="margin-top:14px">
      <h3 style="font-size:23px;line-height:1.25">${esc(p.titulo)}</h3>
      <p class="muted small">${esc(esferaInfo(p.nivel).rotulo)} · ${esc(p.local)}
        ${p.tema ? " · " + esc(p.tema) : ""}${p.autor ? " · Autor: " + esc(p.autor) : ""}<br>
        <b>${esc(encerrada ? (p.prazo || "Encerrada") : previstaRotulo(p))}</b></p>
      <p style="margin-top:10px">${esc(p.texto)}</p>
      ${encerrada && p.resultadoOficial
        ? `<div class="note good" style="margin-bottom:0"><b>Resultado oficial:</b> ${esc(p.resultadoOficial)}</div>` : ""}
      ${fonteHTML(p.fonte || esferaInfo(p.nivel).fonteNome, p.fonteUrl || esferaInfo(p.nivel).fonteUrl, p.fonteData)}
    </div>
    ${encerrada
      ? `<div class="note warn">Esta pauta já foi votada oficialmente e saiu do Votar.
           Ela fica no <b>arquivo do Espelho</b>, com o resultado oficial e o placar do povo congelado.
           <div style="margin-top:12px"><button class="btn gold" onclick="ir('espelho')">Ver no arquivo do Espelho</button></div></div>`
      : `${verificado() ? "" : travaVoto()}
    <div class="vote-grid">
      <button class="btn-vote favor ${meu==="favor"?"picked":""}" ${verificado()?"":"disabled"}
        aria-pressed="${meu==="favor"}" onclick="votar('${escAttr(p.id)}','favor')">✓ A FAVOR</button>
      <button class="btn-vote contra ${meu==="contra"?"picked":""}" ${verificado()?"":"disabled"}
        aria-pressed="${meu==="contra"}" onclick="votar('${escAttr(p.id)}','contra')">✕ CONTRA</button>
    </div>
    ${meu ? `<div class="note good">Seu voto foi registrado: <b>${meu==="favor"?"A FAVOR":"CONTRA"}</b>.
      Comprovante em <b>Meu voto</b>. Você pode mudar até o prazo fechar.</div>` : ""}`}
    ${placarHTML(p.id, encerrada)}
    <div class="note">Seu voto é secreto. Ninguém sabe como você votou — nem a gente.</div>`;
}
function abrirPauta(id){
  pautaDetalhe = id;
  const p = todasPautas().find(x => x.id === id);
  if(p){ filtroEsfera = p.nivel;
         if(p.nivel === "municipal" && (p.local === "Maringá" || p.local === "Paiçandu"))
           cidadeSel = p.local; }
  ir("votar", null, false);
}
async function votar(id, escolha){
  if(!verificado()){ toast("Confirme seu e-mail para votar"); return; }
  if(!ONLINE){ toast("Servidor fora do ar: voto indisponível agora."); return; }
  try{
    const r = await api("/api/votar", "POST", {pauta_id: id, escolha});
    S.votos[id] = escolha;
    S.comprovantes = S.comprovantes || {};
    S.comprovantes[id] = r.comprovante;
    salvar();
    await carregarPautasOnline();
    await carregarPlacares();
    toast("Voto registrado. Comprovante em Meu voto.");
  }catch(e){ toast(e.message); }
  ir("votar", null, false);
}

TELAS.espelho = () => {
  topSub.textContent = "Espelho do Povo";
  const meu = S.votos["ia"];
  const arquivadas = ordenarPautas(todasPautas().filter(p => p.situacao === "encerrada"));
  view.innerHTML = `
    <h1>Espelho</h1>
    <p class="muted"><b>Você vota. Ele vota. Você compara.</b></p>
    <div class="card">
      <span class="tag">MEU PAÍS · PL 2.338/2023</span>
      <h3 style="margin-top:10px;font-size:20px">Regras para a inteligência artificial no Brasil</h3>
      <p class="small muted" style="margin-top:12px"><b>Como os deputados votaram a urgência</b> em 16/12/2026 (dado real)</p>
      <div class="bar" role="img" aria-label="Sim 298, não 154"><div class="f" style="width:66%"></div><div class="c" style="width:34%"></div></div>
      <div class="legend"><span class="f">✓ Sim: 298</span><span class="c">Não: 154 ✕</span></div>
      <p class="small muted" style="margin-top:6px">2 abstenções · 454 deputados votaram.
      A votação do texto foi adiada para fevereiro de 2027.</p>
      ${fonteHTML("Câmara dos Deputados — resultado do Plenário de 16/12/2026",
                  "https://dadosabertos.camara.leg.br", "24/12/2026")}
      <button class="btn gold block" style="margin-top:12px" onclick="ir('votosNominais')">
        Ver quem votou a favor e contra — lista nominal</button>
      ${placarHTML("ia", false)}
      ${meu ? `<p class="small muted">Você votou <b>${meu==="favor"?"A FAVOR":"CONTRA"}</b> nesta pauta.</p>` : ""}
    </div>
    <button class="btn block" onclick="abrirPauta('ia')">Votar nesta pauta antes de fevereiro</button>
    <h2>Arquivo do Espelho — pautas encerradas</h2>
    <p class="muted small">Pauta aprovada ou rejeitada oficialmente sai do Votar e fica aqui,
      com o resultado oficial e o placar do povo congelado.</p>
    ${arquivadas.length ? arquivadas.map(p => `
      <article class="card">
        <div class="spread"><span class="tag">${esc(p.esfera)}</span>
          <span class="tag alerta">ENCERRADA</span></div>
        <h3 style="margin-top:10px;font-size:19px">${esc(p.titulo)}</h3>
        ${p.resultadoOficial
          ? `<div class="note good"><b>Resultado oficial:</b> ${esc(p.resultadoOficial)}</div>`
          : `<p class="muted">${esc(p.prazo || "Encerrada")}</p>`}
        ${placarHTML(p.id, true)}
        ${fonteHTML(p.fonte || esferaInfo(p.nivel).fonteNome,
                    p.fonteUrl || esferaInfo(p.nivel).fonteUrl, p.fonteData)}
      </article>`).join("")
      : `<div class="note">Nenhuma pauta encerrada no arquivo ainda.</div>`}
    <h2>Bancada do Paraná eleita em 2026</h2>
    <p class="small muted">Amostra de 6 nomes (são 30 cadeiras), ordenados por votos.</p>
    ${POLITICOS.slice().sort((a,b) =>
        parseInt(b.votosEleicao.replace(/\D/g,""),10) - parseInt(a.votosEleicao.replace(/\D/g,""),10))
      .map(pol => `
      <button class="card row" onclick="ir('ficha','${pol.id}')">
        <span class="avatar">👤</span>
        <span style="flex:1"><b>${pol.nome}</b><br>
          <span class="muted">${pol.cargo}<br>${pol.votosEleicao}</span><br>
          <span class="tag fase">AINDA SEM CONSULTA OFICIAL</span></span>
        <span class="chev">›</span>
      </button>`).join("")}
    ${fonteHTML(FONTE_BANCADA, FONTE_BANCADA_URL, FONTE_BANCADA_DATA)}
    <button class="btn gold block" onclick="compartilhar()">Compartilhar o espelho</button>`;
};
function compartilhar(){
  const txt = "Na urgência do projeto de regras para a IA (PL 2.338/2023), os deputados votaram 298 a 154 em 16/12/2026. A votação do texto é em fevereiro de 2027. No Exército do Povo, você vota antes e compara depois.";
  if(navigator.share){ navigator.share({title:"Exército do Povo", text:txt}).catch(()=>{}); }
  else if(navigator.clipboard){ navigator.clipboard.writeText(txt).then(()=>toast("Texto copiado para compartilhar")); }
  else toast("Compartilhar entra na versão de produção");
}


let filtroVoto = "todos", buscaVoto = "", soParana = false;
const ROTULO_VOTO = { S:["✓ A FAVOR","sim"], N:["✕ CONTRA","nao"],
                      A:["ABSTENÇÃO","abs"], P:["PRESIDÊNCIA","abs"] };
function listaVotosHTML(){
  const q = buscaVoto.trim().toLowerCase();
  const lista = VOTOS_IA.map(v => { const [nome,pu,voto] = v.split("|");
      const [partido,uf] = pu.split("/"); return {nome,partido,uf,voto}; })
    .filter(d => filtroVoto==="todos" || d.voto===filtroVoto)
    .filter(d => !soParana || d.uf==="PR")
    .filter(d => !q || (d.nome+" "+d.partido+" "+d.uf).toLowerCase().includes(q));
  if(!lista.length) return `<div class="note">Nenhum deputado encontrado com esse filtro.</div>`;
  return `<p class="muted small">${lista.length} deputado(s) nesta lista</p>` + lista.map(d => `
    <div class="card row voto-row">
      <span style="flex:1"><b>${d.nome}</b><br>
        <span class="muted small">${d.partido} · ${d.uf}</span></span>
      <span class="pill ${ROTULO_VOTO[d.voto][1]}">${ROTULO_VOTO[d.voto][0]}</span>
    </div>`).join("");
}
TELAS.votosNominais = () => {
  topSub.textContent = "Quem votou · PL 2.338/2023";
  const chips = [["todos","Todos"],["S","✓ A favor (298)"],
                 ["N","✕ Contra (154)"],["A","Abstenção (2)"]];
  view.innerHTML = `
    <h1>Quem votou a favor e contra</h1>
    <p class="muted">Urgência do <b>PL 2.338/2023</b> (regras para a inteligência
      artificial), Plenário da Câmara, <b>16/12/2026</b>: <b>298 a favor, 154 contra,
      2 abstenções</b>. O presidente da sessão não vota (Artigo 17 do Regimento).</p>
    <div class="note" style="margin-top:0">Lista nominal <b>real</b>, dos dados oficiais
      da Câmara dos Deputados. Busque pelo nome, partido ou estado.</div>
    <label class="field" for="buscaVoto">Buscar deputado, partido ou UF</label>
    <input type="text" class="busca" id="buscaVoto" placeholder="Buscar deputado, partido ou UF…"
      value="${esc(buscaVoto)}" oninput="buscarVoto(this.value)">
    <div class="chips" style="margin-top:14px" role="group" aria-label="Filtrar por voto">${chips.map(([k,n]) =>
      `<button class="chip ${filtroVoto===k?"on":""}" aria-pressed="${filtroVoto===k}" onclick="filtrarVoto('${k}')">${n}</button>`).join("")}
      <button class="chip ${soParana?"on":""}" aria-pressed="${soParana}" onclick="alternarParana()">Só Paraná</button>
    </div>
    <div id="listaVotos">${listaVotosHTML()}</div>
    ${fonteHTML("Câmara dos Deputados — votação nominal da urgência do PL 2.338/2023 (REQ 4689/2026) em 16/12/2026",
                "https://dadosabertos.camara.leg.br", "24/12/2026")}`;
};
function filtrarVoto(k){ filtroVoto = k; ir("votosNominais", null, false); }
function alternarParana(){ soParana = !soParana; ir("votosNominais", null, false); }
function buscarVoto(q){ buscaVoto = q; $("#listaVotos").innerHTML = listaVotosHTML(); }

TELAS.ficha = (id) => {
  const p = POLITICOS.find(x => x.id === id) || POLITICOS[0];
  topSub.textContent = "Ficha do político";
  view.innerHTML = `
    <div class="row" style="margin-bottom:16px">
      <span class="avatar" style="width:60px;height:60px;font-size:30px">👤</span>
      <div><h1 style="font-size:25px;margin:0">${p.nome}</h1>
      <span class="muted">${p.cargo}</span></div>
    </div>
    <div class="selo" style="background:var(--gold-soft);color:#8a6408;border:1.5px solid var(--gold)">
      AINDA SEM CONSULTA OFICIAL
      <p>Ficha limpa ou suja: situação <b>ainda não consultada</b> na fonte oficial
      (TSE/DivulgaCand e tribunais). Sem consulta, nenhum selo é afirmado — aqui a gente não chuta.</p>
    </div>
    <div class="card">
      <div class="status-line"><span style="flex:1">🗳️ <b>${p.votosEleicao}</b></span></div>
      <div class="status-line"><span style="flex:1">📅 Mandato começa em <b>01/02/2027</b></span></div>
      ${fonteHTML(FONTE_BANCADA, FONTE_BANCADA_URL, FONTE_BANCADA_DATA)}
    </div>
    <div class="card">
      <h3>Como vai ficar a ficha completa</h3>
      <p class="muted" style="margin:0">Votos em cada pauta, faltas, gastos da cota parlamentar,
      emendas indicadas e o selo de ficha limpa ou suja com fonte e data da consulta.
      Processo em andamento, sem condenação, aparece separado e <b>não é ficha suja</b>.</p>
      <p class="fonte">Fontes previstas: Câmara dos Deputados (dados abertos), Portal da Transparência e TSE</p>
    </div>
    <button class="btn block ${S.seguidos[p.id] ? "ghost" : ""}" onclick="seguir('${p.id}')">
      ${S.seguidos[p.id] ? "✓ Você está seguindo" : "Seguir este político"}</button>
    `;
};
function seguir(id){
  S.seguidos[id] = !S.seguidos[id]; salvar();
  toast(S.seguidos[id] ? "Você está seguindo este político" : "Você deixou de seguir");
  ir("ficha", id, false);
}

TELAS.dinheiro = () => {
  topSub.textContent = "Dinheiro público";
  view.innerHTML = `
    <h1>Dinheiro</h1>
    <p class="muted">Para onde vai o dinheiro público — com fonte, sem acusação.</p>
    <div class="card">
      <span class="tag">EMENDAS PARLAMENTARES · DADO REAL</span>
      <h3 style="font-size:24px;margin-top:10px">R$ 40,2 bilhões pagos em 2026</h3>
      <p class="muted">De janeiro a novembro de 2026, o governo federal pagou
      <b>R$ 40,2 bilhões</b> em emendas indicadas por deputados e senadores.
      As indicações individuais somaram R$ 22,71 bilhões; as de comissão, R$ 9,14 bilhões;
      as de bancada estadual, R$ 7,89 bilhões.</p>
      <p class="muted">Em 2026, cada deputado federal pôde indicar até
      <b>R$ 40,3 milhões</b> e cada senador até <b>R$ 74 milhões</b>.</p>
      ${fonteHTML("Portal da Transparência (CGU) — levantamento publicado em 09/12/2026",
                  "https://portaldatransparencia.gov.br", "24/12/2026")}
    </div>
    <h2>O rastro da emenda, em 3 passos</h2>
    <ol class="steps">
      <li><b>Quem indicou</b> — o deputado ou senador escolhe para onde vai a verba.</li>
      <li><b>Para onde foi</b> — prefeitura, estado, hospital, entidade.</li>
      <li><b>Quem recebeu</b> — a empresa ou entidade que executou e foi paga.</li>
    </ol>
    <div class="note warn"><b>Sinal para olhar:</b> quando uma empresa que doou para a campanha
      de um político recebe contrato pago com emenda indicada por ele, o app mostra o cruzamento
      com a fonte. <b>Não é acusação de crime</b> — é um sinal para o povo olhar.</div>
    <button class="cta-gold" onclick="ir('emendas')">
      <span class="qmark">?</span>
      <span><b style="font-size:18px;color:var(--navy)">Testar: para onde foi a emenda?</b><br>
      Escolha uma emenda real e siga o rastro até quem recebeu →</span>
    </button>
    <button class="cta-gold" onclick="ir('observatorio')">
      <span class="qmark">R$</span>
      <span><b style="font-size:18px;color:var(--navy)">Observatório das prefeituras</b><br>
      Gastos de Maringá e Paiçandu: contratos, fornecedores e evolução mensal →</span>
    </button>
    <div class="card">
      <span class="tag">AGRO · DADO REAL</span>
      <h3 style="font-size:22px;margin-top:10px">R$ 88,9 bilhões em renúncia fiscal do agro</h3>
      <p class="muted">Para 2026, a Receita Federal estimou em <b>R$ 88,9 bilhões</b> os
      gastos tributários de <b>Agricultura e Agroindústria</b> — imposto que o setor
      deixa de pagar por benefício fiscal (14,32% de todas as renúncias do país).
      É <b>estimativa oficial de renúncia</b>, não valor pago a uma empresa.</p>
      ${fonteHTML("Receita Federal — demonstrativo de renúncias do PLDO 2026",
                  "https://www.gov.br/receitafederal/pt-br", "24/12/2026")}
    </div>
    `;
};


TELAS.emendas = () => {
  topSub.textContent = "Para onde foi a emenda?";
  view.innerHTML = `
    <h1>Para onde foi a emenda?</h1>
    <p class="muted">Teste com <b>emendas reais</b>: escolha uma e siga o rastro —
      quem indicou, para onde foi e quem recebeu.</p>
    ${EMENDAS.map(e => `
      <button class="card" onclick="ir('emendaDetalhe','${e.id}')">
        <div class="spread"><span class="tag">EMENDA ${e.numero} · DADO REAL</span>
          <b style="color:var(--navy)">${e.previsto}</b></div>
        <h3 style="margin-top:10px;font-size:19px">${e.objeto}</h3>
        <p class="muted" style="margin:0">Indicada por <b>${e.autor}</b> (${e.cargo})
          para <b>${e.destino}</b> · já pago: <b>${e.pago}</b></p>
      </button>`).join("")}
    <div class="note">Amostra de 3 emendas rastreadas nos portais oficiais de
      transparência dos municípios executores. O robô traz as emendas do
      Portal da Transparência (CGU) com o mesmo rastro, conforme a coleta avança.</div>`;
};

TELAS.emendaDetalhe = (id) => {
  const e = EMENDAS.find(x => x.id === id) || EMENDAS[0];
  topSub.textContent = "Rastro da emenda";
  view.innerHTML = `
    <span class="tag">EMENDA ${e.numero} · DADO REAL</span>
    <h1 style="font-size:26px;margin-top:12px">${e.objeto}</h1>
    <p class="muted">${e.tipo}</p>
    <ol class="steps">
      <li><b>Quem indicou</b><br>${e.autor} — ${e.cargo}</li>
      <li><b>Para onde foi</b><br>${e.destino}<br>
        <span class="muted">Quem executa: ${e.executor}</span></li>
      <li><b>Quem recebeu</b><br>${e.recebeu}</li>
    </ol>
    <div class="kv">
      <div class="card"><b>${e.previsto}</b><span>valor da emenda</span></div>
      <div class="card"><b>${e.repassado}</b><span>repassado ao município</span></div>
      <div class="card"><b>${e.empenhado}</b><span>empenhado (reservado p/ pagar)</span></div>
      <div class="card"><b>${e.pago}</b><span>já pago</span></div>
    </div>
    <h2>Documentos do rastro</h2>
    <p class="muted">A corrente completa do dinheiro, documento por documento:
      orçamento, licitação, contrato, empenho, nota fiscal, pagamento e entrega.
      Quando o documento não está no portal, o app mostra isso também —
      <b>documento não publicado não é acusação</b>, é um sinal para olhar e cobrar.</p>
    <ol class="doc-chain">
      ${e.documentos.map(d => `
      <li class="doc-step ${d.estado}">
        <div class="spread"><b>${d.etapa}</b>
          <span class="doc-badge ${d.estado}">${
            d.estado === "publicado" ? "✓ Documento publicado" :
            d.estado === "parcial" ? "◐ Citado, arquivo não localizado" :
            "○ Não publicado no portal consultado"}</span></div>
        <p class="muted small" style="margin:6px 0">${d.explica}</p>
        <p style="margin:6px 0;line-height:1.45">${d.detalhe}</p>
        <p class="fonte" style="margin:6px 0">Fonte: ${d.fonte} · consultado em 24/12/2026</p>
        <a class="btn ghost doc-link" href="${d.url}" target="_blank" rel="noopener">Ver documento oficial ↗</a>
      </li>`).join("")}
    </ol>
    <div class="note"><b>Receber não é crime.</b> Aqui você vê o rastro oficial do
      dinheiro e tira sua conclusão.</div>
    <p class="fonte">${e.fonte}</p>
    <button class="btn block" onclick="ir('emendas')">Testar outra emenda</button>`;
};

/* ---------- Observatório: gastos por prefeitura ----------
   Consome /api/observatorio (pode vir vazio). Defensivo quanto ao
   formato: aceita {prefeituras:[...]}, {dados:[...]}, lista direta ou
   objeto por cidade; cada prefeitura pode trazer total, periodo,
   contratos/maiores_contratos, fornecedores/maiores_fornecedores,
   mensal/evolucao_mensal, fonte/fonte_url, consultado_em, populacao.
   Vazio = vazio honesto com fontes. Nunca inventa, nunca acusa. */
let observatorio = null;      // null = ainda não buscou
let observatorioErro = false;
const FONTES_OBSERVATORIO = [
  ["PNCP — Portal Nacional de Contratações Públicas", "https://pncp.gov.br"],
  ["Portal da Transparência (CGU)", "https://portaldatransparencia.gov.br"],
  ["Tribunal de Contas do Paraná (TCE-PR)", "https://www.tce.pr.gov.br"],
  ["Câmara Municipal de Maringá (SAPL)", "https://sapl.cmm.pr.gov.br"],
  ["Câmara Municipal de Paiçandu", "https://cmpaicandu.pr.gov.br"]
];
function numeroBR(v){
  if(v === null || v === undefined || v === "") return null;
  if(typeof v === "number") return v;
  const n = Number(String(v).replace(/[R$\s.]/g,"").replace(",","."));
  return isNaN(n) ? null : n;
}
function moedaBR(v){
  const n = numeroBR(v);
  return n === null ? esc(String(v ?? "—"))
    : n.toLocaleString("pt-BR", { style:"currency", currency:"BRL" });
}
function normalizarObservatorio(resp){
  let lista = [];
  if(Array.isArray(resp)) lista = resp;
  else if(resp && Array.isArray(resp.prefeituras)) lista = resp.prefeituras;
  else if(resp && Array.isArray(resp.dados)) lista = resp.dados;
  else if(resp && Array.isArray(resp.municipios)) lista = resp.municipios;
  else if(resp && typeof resp === "object")
    lista = Object.entries(resp)
      .filter(([,v]) => v && typeof v === "object")
      .map(([k,v]) => Object.assign({ municipio:k }, v));
  return lista.map(p => ({
    municipio: p.municipio || p.cidade || p.nome || "",
    uf: (p.uf || "PR").toUpperCase(),
    periodo: p.periodo || p.periodo_rotulo ||
      ((p.inicio || p.data_inicio) ? (p.inicio || p.data_inicio) + " a " + (p.fim || p.data_fim || "") : ""),
    total: p.total ?? p.total_gasto ?? p.total_periodo ?? p.valor_total ?? null,
    populacao: numeroBR(p.populacao),
    contratos: p.maiores_contratos || p.contratos || [],
    fornecedores: p.maiores_fornecedores || p.fornecedores || [],
    mensal: p.evolucao_mensal || p.mensal || p.por_mes || [],
    fonte: p.fonte || "", fonteUrl: p.fonte_url || p.url_fonte || p.url || "",
    fonteData: p.consultado_em || p.fonte_data || p.data_consulta || ""
  })).filter(p => p.municipio);
}
async function carregarObservatorio(){
  if(!ONLINE){ observatorio = []; return; }
  try{
    observatorio = normalizarObservatorio(await api("/api/observatorio"));
    observatorioErro = false;
  }catch(e){ observatorio = []; observatorioErro = true; }
}
function itemGastoHTML(item){
  const nome = item.fornecedor || item.empresa || item.nome || item.contratado || "—";
  const doc = item.documento || item.cnpj || item.cpf_cnpj || item.numero_contrato ||
              item.contrato || item.numero || "";
  const objeto = item.objeto || item.descricao || item.detalhe || "";
  const valor = item.valor ?? item.total ?? item.valor_contrato ?? null;
  const url = item.url || item.link || item.documento_url || "";
  return `<div class="card row">
    <span style="flex:1"><b>${esc(String(nome))}</b>
      ${doc ? `<br><span class="muted small">Documento: ${esc(String(doc))}</span>` : ""}
      ${objeto ? `<br><span class="muted small">${esc(String(objeto))}</span>` : ""}
      ${url ? `<br><a href="${escAttr(url)}" target="_blank" rel="noopener">Ver documento oficial ↗</a>` : ""}
    </span>
    <span class="valor">${valor === null ? "—" : moedaBR(valor)}</span>
  </div>`;
}
function mensalHTML(mensal){
  const itens = (Array.isArray(mensal) ? mensal
    : Object.entries(mensal || {}).map(([mes,valor]) => ({ mes, valor })))
    .map(m => ({ mes: m.mes || m.competencia || m.periodo || "",
                 valor: numeroBR(m.valor ?? m.total) }))
    .filter(m => m.mes && m.valor !== null);
  if(!itens.length) return "";
  const maior = Math.max(...itens.map(m => m.valor), 1);
  return `<h3 style="margin-top:18px">Evolução mensal</h3>` + itens.map(m => `
    <div class="mensal-linha">
      <span class="mensal-mes">${esc(String(m.mes))}</span>
      <span class="mensal-barra" role="img" aria-label="${esc(String(m.mes))}: ${moedaBR(m.valor)}">
        <span style="width:${Math.max(2, Math.round(100*m.valor/maior))}%"></span></span>
      <span class="mensal-valor">${moedaBR(m.valor)}</span>
    </div>`).join("");
}
TELAS.observatorio = () => {
  topSub.textContent = "Observatório das prefeituras";
  if(observatorio === null){
    view.innerHTML = `<h1>Observatório</h1>
      <p class="muted" aria-live="polite">Buscando os gastos oficiais das prefeituras…</p>`;
    carregarObservatorio().then(() => ir("observatorio", null, false));
    return;
  }
  const cidades = ["Maringá","Paiçandu"];
  const porCidade = cidades.map(nome =>
    observatorio.find(p => p.municipio.toLowerCase() === nome.toLowerCase()) || null);
  const comDados = porCidade.filter(p => p && (p.total !== null ||
    p.contratos.length || p.fornecedores.length || p.mensal.length));
  const comparacao = (comDados.length === 2 &&
      comDados.every(p => numeroBR(p.total) !== null)) ? `
    <h2>Maringá × Paiçandu no período</h2>
    <div class="kv">${comDados.map(p => `
      <div class="card"><b>${moedaBR(p.total)}</b>
        <span>${esc(p.municipio)}${p.periodo ? " · " + esc(p.periodo) : ""}
        ${p.populacao ? "<br>" + moedaBR(numeroBR(p.total)/p.populacao) + " por morador (" +
          p.populacao.toLocaleString("pt-BR") + " hab., fonte oficial)" : ""}</span></div>`).join("")}
    </div>
    <p class="small muted">Comparação só do total oficial do mesmo período.
      Cidade maior gasta mais no total; sem população oficial dos dois lados,
      a gente não calcula valor por morador.</p>` : "";
  view.innerHTML = `
    <h1>Observatório</h1>
    <p class="muted">Gastos das prefeituras de <b>Maringá</b> e <b>Paiçandu</b>,
      do jeito que a fonte oficial publica: total do período, maiores contratos
      e fornecedores com documento, e evolução mensal.</p>
    <div class="note" style="margin-top:0"><b>Gastar não é crime e receber não é crime.</b>
      Aqui você vê o número oficial, com fonte e data, e tira sua conclusão.
      O app não acusa ninguém.</div>
    ${!comDados.length ? `
      <div class="note warn"><b>Ainda não há gastos coletados para mostrar.</b>
        ${ONLINE
          ? (observatorioErro
              ? "A consulta ao servidor falhou agora; tente de novo em instantes."
              : "O robô ainda não trouxe contratos das prefeituras de Maringá e Paiçandu — quando trouxer, eles aparecem aqui com fonte e documento. Nada é inventado enquanto isso.")
          : "O servidor está fora do ar agora; quando voltar, os gastos coletados aparecem aqui."}
      </div>
      <h2>Onde conferir direto na fonte</h2>
      ${FONTES_OBSERVATORIO.map(([nome,url]) =>
        `<p class="fonte"><a href="${url}" target="_blank" rel="noopener">${nome} ↗</a></p>`).join("")}`
    : porCidade.map((p,i) => !p ? `
      <h2>${cidades[i]}</h2>
      <div class="note"><b>Ainda sem dados coletados de ${cidades[i]}.</b>
        Quando o robô trouxer os contratos da prefeitura, eles aparecem aqui com fonte e documento.</div>`
      : `
      <h2>Prefeitura de ${esc(p.municipio)}/${esc(p.uf)}</h2>
      ${p.total !== null ? `<div class="card">
        <span class="tag">TOTAL DO PERÍODO${p.periodo ? " · " + esc(p.periodo) : ""}</span>
        <h3 style="font-size:26px;margin-top:10px">${moedaBR(p.total)}</h3>
        ${p.populacao ? `<p class="muted">${moedaBR(numeroBR(p.total)/p.populacao)} por morador
          (${p.populacao.toLocaleString("pt-BR")} habitantes, fonte oficial)</p>` : ""}
      </div>` : ""}
      ${p.contratos.length ? `<h3>Maiores contratos</h3>${p.contratos.map(itemGastoHTML).join("")}` : ""}
      ${p.fornecedores.length ? `<h3>Maiores fornecedores</h3>${p.fornecedores.map(itemGastoHTML).join("")}` : ""}
      ${mensalHTML(p.mensal)}
      ${fonteHTML(p.fonte || "Portal oficial de transparência / PNCP", p.fonteUrl, p.fonteData)}`).join("")}
    ${comparacao}
    <button class="btn ghost block" style="margin-top:16px"
      onclick="observatorio=null;ir('observatorio',null,false)">Atualizar dados</button>`;
};

TELAS.denunciar = () => {
  topSub.textContent = "Canais oficiais";
  view.innerHTML = `
    <h1>Canais oficiais</h1>
    <div class="note" style="margin-top:0">Este app <b>não recebe denúncia</b>.
      Ele ensina o caminho oficial para você reclamar seus direitos — direto no órgão certo.</div>
    ${DENUNCIA.map((d,i) => `
      <button class="card row" onclick="ir('denunciaPasso',${i})">
        <span style="flex:1"><b>${d.situacao}</b><br>
        <span class="muted">${d.onde} · ${d.rotulo}</span></span>
        <span class="chev">›</span>
      </button>`).join("")}
    <p class="fonte">Links oficiais conferidos em 23/12/2026. Achou link quebrado ou erro? ${EMAIL_CORRECAO}</p>`;
};

TELAS.denunciaPasso = (i) => {
  const d = DENUNCIA[i];
  topSub.textContent = "Canais oficiais · passo a passo";
  view.innerHTML = `
    <h1 style="font-size:26px">${d.situacao}</h1>
    <p class="muted">Onde reclamar: <b>${d.onde}</b></p>
    <ol class="steps">${d.passo.map(p => `<li>${p}</li>`).join("")}</ol>
    ${d.url ? `<a class="btn block" href="${d.url}" target="_blank" rel="noopener">Abrir o site oficial ↗</a>
               <p class="fonte" style="text-align:center">${d.rotulo}</p>`
            : `<div class="note">${d.rotulo === "app Pardal nas lojas oficiais"
                 ? "Baixe o <b>app Pardal</b>, oficial da Justiça Eleitoral, na loja do seu celular."
                 : "Procure o <b>site oficial da sua prefeitura</b> e a ouvidoria municipal."}</div>`}
    <div class="note warn">Guarde sempre o <b>número do protocolo</b>.
      É ele que prova que você reclamou e permite acompanhar.</div>`;
};

TELAS.quemfaz = () => {
  topSub.textContent = "Entenda quem faz o quê";
  view.innerHTML = `
    <h1>Quem faz o quê</h1>
    <div class="note" style="margin-top:0"><b>Executivo faz. Legislativo decide e fiscaliza.
      Judiciário julga.</b></div>
    <div class="card esfera on"><h3>Meu país</h3>
      <p class="muted" style="margin:0"><b>Executa:</b> presidente e ministérios.<br>
      <b>Faz lei e fiscaliza:</b> deputados federais e senadores.<br>
      <b>Julga:</b> Justiça Federal e STF.</p></div>
    <div class="card esfera"><h3>Meu estado</h3>
      <p class="muted" style="margin:0"><b>Executa:</b> governador e secretarias.<br>
      <b>Faz lei e fiscaliza:</b> deputados estaduais.<br>
      <b>Julga:</b> Tribunal de Justiça do estado.</p></div>
    <div class="card esfera"><h3>Minha cidade</h3>
      <p class="muted" style="margin:0"><b>Executa:</b> prefeito e secretarias municipais.<br>
      <b>Faz lei e fiscaliza:</b> vereadores.<br>
      <b>Julga:</b> juiz da comarca (Justiça estadual).</p></div>
    <button class="card row" onclick="ir('cargos')">
      <span style="flex:1"><b>Função de cada cargo</b><br>
      <span class="muted">O que faz, o que não faz e quanto dura o mandato</span></span>
      <span class="chev">›</span></button>
    <button class="card row" onclick="ir('reclamo')">
      <span style="flex:1"><b>Para quem eu reclamo?</b><br>
      <span class="muted">O problema certo, na esfera certa</span></span>
      <span class="chev">›</span></button>`;
};

TELAS.cargos = () => {
  topSub.textContent = "Função de cada cargo";
  view.innerHTML = `<h1>Função de cada cargo</h1>` + CARGOS.map(c => `
    <div class="card">
      <div class="spread"><h3>${c.cargo}</h3><span class="tag">${c.esfera.toUpperCase()}</span></div>
      <p style="margin:10px 0 6px">✅ <b>Faz:</b> ${c.faz}</p>
      <p style="margin:0 0 6px">🚫 <b>Não faz:</b> ${c.nao}</p>
      <p class="muted small" style="margin:0">Mandato: ${c.mandato}</p>
    </div>`).join("");
};

TELAS.reclamo = () => {
  topSub.textContent = "Para quem eu reclamo?";
  view.innerHTML = `
    <h1>Para quem eu reclamo?</h1>
    <p class="muted">Reclamar na esfera errada é perder tempo. Ache seu problema:</p>
    ${RECLAMO.map(r => `
      <div class="card">
        <div class="spread"><h3 style="flex:1">${r.problema}</h3>
        <span class="tag ativo">${r.quem.toUpperCase()}</span></div>
        <p class="muted" style="margin:8px 0 0">${r.porque}</p>
      </div>`).join("")}
    <button class="btn block" onclick="ir('denunciar')">Ver os canais oficiais, passo a passo</button>`;
};

TELAS.meuvoto = () => {
  topSub.textContent = "Meu voto secreto";
  const votadas = todasPautas().filter(p => S.votos[p.id]);
  view.innerHTML = `
    <h1>Meu voto</h1>
    <div class="card">
      <h3>Sua conta</h3>
      <div class="status-line"><span class="dot ok"></span>
        <span style="flex:1">Celular <b>cadastrado</b></span></div>
      <div class="status-line"><span class="dot ${S.emailOk?"ok":"no"}"></span>
        <span style="flex:1">E-mail ${S.emailOk?"<b>verificado</b>":"<b>não verificado</b>"}</span></div>
      ${verificado()
        ? `<div class="note good" style="margin-bottom:0">✓ Conta verificada — você pode votar.
             ${S.ultimaValidacao ? "Última validação: " + S.ultimaValidacao + "." : ""}
             A revalidação é pedida de tempos em tempos.</div>`
        : `<div class="note warn" style="margin-bottom:0">🔒 Só vota quem tem o
             <b>e-mail confirmado</b>. Por enquanto, a confirmação é só pelo e-mail.</div>`}
      <div style="display:grid;gap:10px;margin-top:14px">
        <button class="btn ${verificado()?"ghost":""}" onclick="ir('verificar')">
          ${verificado() ? "Revalidar / trocar celular ou e-mail" : "Verificar minha conta"}</button>
      </div>
      <div class="status-line"><span class="dot wait"></span>
        <span style="flex:1">Sua região: <b>${esc(regiaoAtual().municipio || "cidade não informada")}/${esc(regiaoAtual().uf)}</b>
        — pautas da sua cidade e do seu estado aparecem primeiro</span></div>
      <p class="fonte">Regra do projeto: 1 CPF = 1 e-mail = 1 celular, sem repetir.
        Trocou de e-mail? Confirma o novo antes de votar de novo.</p>
    </div>
    <h2>Seus votos e comprovantes</h2>
    ${votadas.length ? votadas.map(p => `
      <div class="card">
        <b>${p.titulo}</b>
        <p class="muted" style="margin:6px 0">Você votou
          <b>${S.votos[p.id]==="favor" ? "✓ A FAVOR" : "✕ CONTRA"}</b></p>
        <div class="hash">${(S.comprovantes && S.comprovantes[p.id]) || hashDemo(p.id + S.votos[p.id])}</div>
        <p class="small muted" style="margin:0">Código do comprovante. Ele prova que seu voto
          entrou na conta, <b>sem mostrar quem você é</b>: identidade e voto ficam separados.</p>
      </div>`).join("")
      : `<div class="card"><p class="muted" style="margin:0">Você ainda não votou em nenhuma pauta.</p>
         <div style="margin-top:12px"><button class="btn" onclick="ir('votar')">Ver pautas da semana</button></div></div>`}
    <div class="note">Seu voto é secreto. Ninguém sabe como você votou — nem a gente.</div>
    ${rodapeLegal()}
    `;
};

/* Sem servidor não há cadastro nem código: a tela diz isso e só
   guarda a região neste aparelho para ordenar as pautas na leitura. */
TELAS.verificar = () => {
  if(ONLINE) return telaContaReal();
  topSub.textContent = "Conta · servidor fora do ar";
  view.innerHTML = `
    <h1>Verificar conta</h1>
    <div class="note warn" style="margin-top:0"><b>O servidor está fora do ar agora.</b>
      Cadastro, código de verificação e voto ficam indisponíveis até ele voltar —
      <b>não digite CPF nem dado real aqui</b>, porque nada seria coletado nem valeria.
      Você pode ler tudo: pautas, espelho, dinheiro e canais oficiais.</div>
    <p class="muted">Quando o servidor voltar, a regra é: <b>1 CPF = 1 e-mail = 1 celular</b>,
      sem repetir, e por enquanto a confirmação para votar é <b>só pelo e-mail</b>.
      O CPF fica guardado só como hash embaralhado.</p>
    <div class="card">
      <h3>Sua região (só neste aparelho por enquanto)</h3>
      ${camposRegiaoHTML("off")}
      <div style="margin-top:16px">
        <button class="btn block" onclick="salvarRegiaoLocal('off')">Salvar região neste aparelho</button>
      </div>
    </div>
    ${rodapeLegal()}`;
};
function salvarRegiaoLocal(prefixo){
  const uf = document.querySelector("#" + prefixo + "Uf").value;
  const municipio = document.querySelector("#" + prefixo + "Municipio").value.trim();
  S.regiao = { uf, municipio }; salvar();
  toast("Região salva: " + (municipio ? municipio + "/" : "") + uf);
  ir("verificar", null, false);
}

/* ---------- conta real (backend no ar) ----------
   Cadastro: 1 CPF = 1 e-mail = 1 celular, sem repetir. Acesso por código,
   sem senha. Nesta etapa, só vota com o e-mail confirmado. */
function telaContaReal(){
  topSub.textContent = "Sua conta verificada";
  if(!conta){
    view.innerHTML = `
      <h1>Criar conta / entrar</h1>
      <p class="muted">Regra do projeto: <b>1 CPF = 1 e-mail = 1 celular</b>, sem repetir.
        Por enquanto, a confirmação para votar é <b>só pelo e-mail</b>. Seu voto é secreto:
        identidade e voto ficam separados.</p>
      <div class="card">
        <h3>Primeira vez aqui</h3>
        <label class="field" for="cadCpf">CPF (só números)</label>
        <input type="text" inputmode="numeric" id="cadCpf" placeholder="000.000.000-00" autocomplete="off">
        <label class="field" for="cadEmail">E-mail</label>
        <input type="email" id="cadEmail" placeholder="voce@exemplo.com.br" autocomplete="email">
        <label class="field" for="cadCelular">Celular com DDD</label>
        <input type="tel" id="cadCelular" placeholder="(44) 99999-9999" autocomplete="tel">
        ${camposRegiaoHTML("cad")}
        <label class="consent" for="cadAceite">
          <input type="checkbox" id="cadAceite">
          <span>Li e concordo com a <button type="button" class="linklike" onclick="ir('privacidade')">Política de Privacidade</button>
          e os <button type="button" class="linklike" onclick="ir('termos')">Termos de Uso</button> (${VERSAO_LEGAL}).
          Entendo que guardam meu e-mail, celular e região, e meu CPF só como hash embaralhado,
          para garantir 1 pessoa = 1 conta = 1 voto, e que meu voto fica separado da minha identidade.</span>
        </label>
        <div style="margin-top:16px">
          <button class="btn block" onclick="cadastrarReal()">Criar conta e receber o código</button>
        </div>
        <p class="fonte">Guardamos seu CPF só como código embaralhado (hash) —
          nem a gente lê seu CPF. Veja em Privacidade.</p>
      </div>
      <div class="card">
        <h3>Já tenho conta</h3>
        <label class="field" for="loginId">E-mail ou celular cadastrado</label>
        <input type="text" id="loginId" placeholder="voce@exemplo.com.br" autocomplete="username">
        <div id="boxLogin" style="margin-top:14px">
          <button class="btn ghost block" onclick="pedirCodigoAcesso()">Receber código de acesso</button>
        </div>
      </div>
      ${rodapeLegal()}`;
    return;
  }
  const linhaCelular = () => `
    <div class="card">
      <div class="spread"><h3>📱 Celular</h3>
        <span class="tag ativo">CADASTRADO</span></div>
      <p class="muted small">${conta.celularMascarado || ""}</p>
      <p class="muted small">Por enquanto, a confirmação para votar é só pelo e-mail.
        Seu celular fica cadastrado e não pode se repetir em outra conta.</p>
      <div id="box-celular">
        <button class="btn ghost block" onclick="trocarCanal('celular')">Trocar de número</button>
      </div>
    </div>`;
  const linha = (canal, rotulo, ok, detalhe) => `
    <div class="card">
      <div class="spread"><h3>${rotulo}</h3>
        <span class="tag ${ok ? "ativo" : "alerta"}">${ok ? "VERIFICADO" : "PENDENTE"}</span></div>
      <p class="muted small">${detalhe || ""}</p>
      <div id="box-${canal}">
        ${ok
          ? `<button class="btn ghost block" onclick="trocarCanal('${canal}')">Trocar e validar o novo</button>`
          : `<button class="btn block" onclick="pedirCodigoCanal('${canal}')">Enviar código de verificação</button>`}
      </div>
    </div>`;
  view.innerHTML = `
    <h1>Sua conta</h1>
    ${conta.podeVotar
      ? `<div class="note good" style="margin-top:0">✓ E-mail confirmado. Você já pode votar.
           <div style="margin-top:12px"><button class="btn" onclick="pilha=[];ir('votar')">Ir votar</button></div></div>`
      : `<div class="note warn" style="margin-top:0">🔒 Para votar, falta confirmar seu <b>e-mail</b>.
           ${conta.revalidacaoVencida ? "Sua confirmação venceu (revalidação a cada 6 meses) — confirme seu e-mail de novo para voltar a votar." : ""}
           Você pode ler tudo — só não vota ainda.</div>`}
    ${linhaCelular()}
    ${linha("email", "✉️ E-mail", conta.emailOk, conta.email)}
    <div class="card">
      <h3>📍 Sua região</h3>
      <p class="muted small">Pautas da sua cidade e do seu estado aparecem primeiro em Votar.</p>
      ${camposRegiaoHTML("conta")}
      <div style="margin-top:16px">
        <button class="btn ghost block" onclick="salvarRegiaoConta()">Salvar região</button>
      </div>
    </div>
    <div class="card">
      <h3>Sair desta conta</h3>
      <p class="muted small">Sair não apaga sua conta nem seus votos.</p>
      <button class="btn ghost block" onclick="sairConta()">Sair</button>
    </div>
    ${rodapeLegal()}`;
}
function caixaCodigo(idBox, acao){
  document.querySelector("#" + idBox).innerHTML = `
    <label class="field" for="cod-${idBox}">Digite o código de 6 dígitos</label>
    <input type="text" inputmode="numeric" maxlength="6" class="code" id="cod-${idBox}"
           placeholder="000000" autocomplete="one-time-code">
    <div style="margin-top:12px">
      <button class="btn block" onclick="${acao}('cod-${idBox}')">Confirmar código</button>
    </div>`;
  document.querySelector("#cod-" + idBox).focus();
}
async function cadastrarReal(){
  const cpf = document.querySelector("#cadCpf").value;
  const email = document.querySelector("#cadEmail").value;
  const celular = document.querySelector("#cadCelular").value;
  const uf = document.querySelector("#cadUf").value;
  const municipio = document.querySelector("#cadMunicipio").value.trim();
  if(!document.querySelector("#cadAceite").checked){
    toast("Para criar a conta, confirme que leu a Privacidade e os Termos."); return;
  }
  if(!uf || !municipio){ toast("Informe seu estado (UF) e sua cidade."); return; }
  try{
    const r = await api("/api/cadastro", "POST",
      { cpf, email, celular, uf, municipio,
        aceite_privacidade: true, versao_legal: VERSAO_LEGAL });
    S.regiao = { uf, municipio }; salvar();
    aplicarConta(r);
    await carregarConta();   /* sessão vem por cookie HttpOnly */
    toast("Conta criada. Agora confirme o código do seu e-mail.");
    ir("verificar", null, false);
  }catch(e){ toast(e.message); }
}
async function salvarRegiaoConta(){
  const uf = document.querySelector("#contaUf").value;
  const municipio = document.querySelector("#contaMunicipio").value.trim();
  if(!uf || !municipio){ toast("Informe seu estado (UF) e sua cidade."); return; }
  S.regiao = { uf, municipio }; salvar();
  if(conta){ conta.uf = uf; conta.municipio = municipio; }
  try{
    aplicarConta(await api("/api/regiao", "POST", { uf, municipio }));
    toast("Região salva: " + municipio + "/" + uf);
  }catch(e){
    /* servidor pode ainda não ter o endpoint: fica neste aparelho */
    toast("Região salva neste aparelho: " + municipio + "/" + uf);
  }
  ir("verificar", null, false);
}
async function pedirCodigoAcesso(){
  const id = document.querySelector("#loginId").value.trim();
  if(!id){ toast("Digite seu e-mail ou celular cadastrado"); return; }
  try{
    await api("/api/login/solicitar", "POST", {identificador: id});
    window._loginId = id;
    caixaCodigo("boxLogin", "confirmarAcesso");
    toast("Código enviado. Confira e digite aqui.");
  }catch(e){ toast(e.message); }
}
async function confirmarAcesso(idInput){
  const codigo = document.querySelector("#" + idInput).value.trim();
  try{
    const r = await api("/api/login", "POST",
      {identificador: window._loginId, codigo});
    aplicarConta(r); await carregarConta();
    toast("Você entrou ✓");
    ir("verificar", null, false);
  }catch(e){ toast(e.message); }
}
async function pedirCodigoCanal(canal){
  try{
    await api("/api/verificar/reenviar", "POST", {canal});
    caixaCodigo("box-" + canal, "confirmarCanal_" + canal);
    toast("Código enviado. Confira e digite aqui.");
  }catch(e){ toast(e.message); }
}
async function confirmarCanal(canal, idInput){
  const codigo = document.querySelector("#" + idInput).value.trim();
  try{
    const r = await api("/api/verificar", "POST", {canal, codigo});
    aplicarConta(r);
    toast(canal === "celular" ? "Celular verificado ✓" : "E-mail verificado ✓");
    ir("verificar", null, false);
  }catch(e){ toast(e.message); }
}
const confirmarCanal_celular = id => confirmarCanal("celular", id);
const confirmarCanal_email = id => confirmarCanal("email", id);
function trocarCanal(canal){
  const rotulo = canal === "celular" ? "novo celular com DDD" : "novo e-mail";
  document.querySelector("#box-" + canal).innerHTML = `
    <div class="note warn" style="margin-bottom:10px">${canal === "email"
      ? "Ao trocar, o novo e-mail fica <b>pendente</b> e você só volta a votar depois de confirmar."
      : "O novo número fica cadastrado no lugar do antigo e não pode se repetir em outra conta."}</div>
    <label class="field" for="novo-${canal}">Digite o ${rotulo}</label>
    <input type="${canal === "celular" ? "tel" : "email"}" id="novo-${canal}" autocomplete="off">
    <div style="margin-top:12px">
      <button class="btn block" onclick="confirmarTroca('${canal}')">${canal === "email" ? "Trocar e enviar código" : "Trocar de número"}</button>
    </div>`;
}
async function confirmarTroca(canal){
  const valor = document.querySelector("#novo-" + canal).value.trim();
  try{
    const r = await api("/api/trocar", "POST", {canal, novo_valor: valor});
    aplicarConta(r);
    toast(canal === "email" ? "E-mail trocado. Confirme o novo para voltar a votar." : "Celular trocado e cadastrado ✓");
    ir("verificar", null, false);
  }catch(e){ toast(e.message); }
}
async function sairConta(){
  try{ await api("/api/logout", "POST", {}); }catch(e){}
  conta = null;
  S.celularOk = false; S.emailOk = false; salvar();
  toast("Você saiu. Sua conta e seus votos continuam guardados.");
  ir("verificar", null, false);
}

/* ---------- sobre, privacidade, termos, metodologia ----------
   Textos a partir de textos-legais-rascunho.md, adaptados à regra
   atual (confirmação só por e-mail; celular cadastrado e único;
   região UF/cidade). Versão e data na tela; em revisão jurídica. */
TELAS.sobre = () => {
  topSub.textContent = "Sobre o projeto";
  view.innerHTML = `
    <h1>Sobre</h1>
    ${naoPartidoHTML()}
    <div class="card texto-longo">
      <p><b>O que é:</b> o Exército do Povo é um aplicativo cívico gratuito.
        O povo vota nas pautas antes das assembleias (Câmara e Senado, Assembleia
        do Paraná e câmaras de Maringá e Paiçandu) e depois compara, um por um,
        com o voto oficial de cada político. É o <b>Espelho do Povo</b>.</p>
      <p><b>O que não é:</b> não é partido, não é eleição oficial, não substitui
        o voto na urna, não pede dinheiro, não convoca ato e não tem ligação com
        partido, candidato ou órgão de governo. Também não recebe denúncia:
        a aba <b>Canais oficiais</b> só ensina o caminho oficial.</p>
      <p><b>De onde vêm os números:</b> só de fonte oficial (Câmara, Senado, ALEP,
        câmaras municipais, TSE, Portal da Transparência/CGU, PNCP, Receita Federal),
        sempre com link para a fonte e data de consulta. Dado sem fonte não entra,
        e o app nunca acusa ninguém: mostra o fato oficial para você concluir.</p>
      <p><b>Quem faz:</b> um projeto cívico independente, de código aberto.
        Nenhuma pessoa é o rosto do projeto; o canal oficial é
        <a href="mailto:${EMAIL_CORRECAO}">${EMAIL_CORRECAO}</a>.</p>
      <p><b>Achou um erro?</b> Escreva para
        <a href="mailto:${EMAIL_CORRECAO}">${EMAIL_CORRECAO}</a> com a tela e, se tiver,
        o link da fonte oficial. Erro confirmado é corrigido em público, com a data.</p>
      <p class="fonte">${VERSAO_LEGAL}. Textos legais em revisão jurídica antes do lançamento oficial.</p>
    </div>
    ${rodapeLegal()}`;
};
TELAS.privacidade = () => {
  topSub.textContent = "Privacidade · LGPD";
  view.innerHTML = `
    <h1>Privacidade</h1>
    <div class="card texto-longo">
      <p><b>${VERSAO_LEGAL}.</b> Lei de referência: LGPD (Lei 13.709/2018).
        Esta política explica, em linguagem simples, quais dados seus a gente
        guarda e por quê. O texto está em revisão jurídica.</p>
      <h3>Quais dados a gente guarda</h3>
      <p>Só o necessário para <b>uma pessoa = uma conta = um voto</b>:</p>
      <ul>
        <li><b>CPF:</b> guardado apenas embaralhado (hash com chave secreta).
          A gente <b>não guarda seu CPF legível</b> e não consegue ler o número
          de volta. O hash serve só para impedir duas contas com o mesmo CPF.</li>
        <li><b>E-mail:</b> para enviar o código de verificação — nesta etapa,
          é só pelo e-mail que a conta é confirmada para votar — e avisos da conta.</li>
        <li><b>Celular:</b> cadastrado e único (não pode se repetir em outra conta).
          Nesta etapa ele não recebe código; a confirmação é só pelo e-mail.</li>
        <li><b>Região (UF e cidade):</b> para mostrar primeiro as pautas do seu
          estado e da sua cidade. Se você tocar em "usar minha localização",
          a posição é usada só no seu aparelho para sugerir UF/cidade —
          a coordenada não é enviada nem guardada, e o campo continua editável.</li>
        <li><b>Seu voto:</b> guardado <b>separado da sua identidade</b> (ver abaixo).</li>
        <li><b>Dados técnicos mínimos de segurança</b> (registro temporário de
          acesso para bloquear robô e fraude), pelo menor prazo necessário.</li>
      </ul>
      <p>A gente <b>não</b> pede senha de banco, foto de documento nem lista de
        contatos. Se alguém pedir isso em nosso nome, é golpe.</p>
      <h3>Seu voto é secreto</h3>
      <p>O sistema separa duas coisas que nunca se juntam: <b>quem você é</b>
        (conta verificada) e <b>como você votou</b>. O voto entra no placar sem
        nome, sem CPF, sem e-mail e sem celular. Você recebe um comprovante com
        código para conferir que seu voto entrou, sem mostrar em quê.</p>
      <h3>Para que usamos</h3>
      <ul>
        <li>Confirmar que você é uma pessoa de verdade e só tem uma conta;</li>
        <li>Enviar o código de verificação por e-mail e a revalidação periódica;</li>
        <li>Mostrar primeiro as pautas da sua região;</li>
        <li>Proteger o app contra robô, fraude e voto duplicado;</li>
        <li>Cumprir obrigação legal, se um juiz ou autoridade competente determinar.</li>
      </ul>
      <p><b>Nunca</b> vendemos, alugamos ou trocamos seus dados. <b>Nunca</b> usamos
        seus dados para anúncio de político, partido ou candidato, e não exibimos
        anúncio de político no app. Não pedimos dinheiro para votar.</p>
      <h3>Com quem seus dados passam</h3>
      <p>Empresas de infraestrutura que processam dados só seguindo nossas
        instruções: hospedagem do app e do banco de dados e envio do e-mail de
        verificação. Nenhuma delas pode usar seus dados para outra finalidade.</p>
      <h3>Por quanto tempo</h3>
      <ul>
        <li>Conta ativa: enquanto você mantiver a conta;</li>
        <li>Trocou e-mail/celular/região: o dado antigo é substituído após a validação do novo;</li>
        <li>Excluiu a conta: os dados de identidade (hash do CPF, e-mail, celular,
          região) são apagados, salvo obrigação legal de guarda;</li>
        <li>Votos já contados permanecem só como número agregado e anônimo no
          placar histórico, porque o voto é secreto e separado da identidade.</li>
      </ul>
      <h3>Seus direitos (LGPD)</h3>
      <p>Você pode, a qualquer momento e de graça, pelo e-mail
        <a href="mailto:${EMAIL_CORRECAO}">${EMAIL_CORRECAO}</a>: saber se tratamos
        dados seus e acessá-los; corrigir dado errado; pedir a exclusão da conta
        e dos dados de identidade; saber com quais empresas seus dados são
        compartilhados; revogar consentimento; e reclamar à Autoridade Nacional
        de Proteção de Dados (ANPD). Para proteger sua conta, podemos pedir uma
        confirmação de identidade antes de atender ao pedido.</p>
      <h3>Segurança e mudanças</h3>
      <p>Códigos nunca ficam guardados em texto aberto e o acesso interno aos dados
        é restrito ao mínimo necessário. Nenhum sistema é 100% inviolável: se
        acontecer um incidente com seus dados, avisaremos você e a ANPD nos prazos
        da lei. Se esta política mudar, avisaremos no app antes de a mudança valer,
        com nova versão e data.</p>
      <p class="fonte">Canal de privacidade e correção:
        <a href="mailto:${EMAIL_CORRECAO}">${EMAIL_CORRECAO}</a> · ${VERSAO_LEGAL}</p>
    </div>
    ${rodapeLegal()}`;
};
TELAS.termos = () => {
  topSub.textContent = "Termos de uso";
  view.innerHTML = `
    <h1>Termos de uso</h1>
    <div class="card texto-longo">
      <p><b>Quem pode votar:</b> quem tem conta com o <b>e-mail confirmado</b>
        (por enquanto, a confirmação é só pelo e-mail). Uma conta por pessoa:
        1 CPF = 1 e-mail = 1 celular, sem repetir.</p>
      <p><b>Um voto por pauta:</b> você pode mudar seu voto até o prazo da
        pauta fechar. Depois, o placar fecha junto com a votação oficial.</p>
      <p><b>Revalidação:</b> de tempos em tempos (a cada 6 meses) pedimos
        para confirmar o e-mail de novo. Trocou de e-mail?
        Confirma o novo antes de votar de novo.</p>
      <p><b>O que o app é:</b> um espelho de dado oficial. Mostramos o número
        e a fonte; quem conclui é você. Receber dinheiro público não é crime,
        e o app nunca acusa ninguém.</p>
      <p><b>Conduta:</b> conta falsa, robô ou tentativa de votar duas vezes
        perde o direito de votar.</p>
      <p><b>O que o app não é:</b> não é partido, não pede dinheiro, não convoca
        ato e não recebe denúncia — a aba Canais oficiais ensina o caminho oficial.</p>
      <p class="fonte">${VERSAO_LEGAL}. Texto em linguagem de povo, em revisão
        jurídica antes do lançamento oficial. Dúvidas:
        <a href="mailto:${EMAIL_CORRECAO}">${EMAIL_CORRECAO}</a></p>
    </div>
    ${rodapeLegal()}`;
};
TELAS.metodologia = () => {
  topSub.textContent = "Metodologia e correção";
  view.innerHTML = `
    <h1>Metodologia e correção</h1>
    <div class="card texto-longo">
      <p><b>De onde vêm os números:</b> só de fonte oficial — Câmara dos
        Deputados, Senado, ALEP, câmaras municipais, Portal da Transparência
        (CGU), PNCP, Receita Federal e TSE. Cada número é link para a fonte,
        com a data da consulta. <span class="small muted">${VERSAO_LEGAL}.</span></p>
      <p><b>Como o espelho é montado:</b> o povo vota na pauta antes da
        votação oficial; depois, comparamos com o voto nominal de cada
        político, do jeito que a Casa publicou.</p>
      <p><b>Quais pautas entram:</b> todas as pautas em votação nas assembleias
        das três esferas que o robô coletar de fonte oficial — Câmara e Senado,
        Assembleia do Paraná (ALEP) e câmaras de Maringá e Paiçandu. Não é uma
        seleção: cada pauta mostra esfera, fonte com link, data de consulta,
        situação (aberta/encerrada) e data prevista quando a fonte publica.
        Paiçandu ainda não publica dado aberto legislativo coletável; enquanto
        não houver fonte, a tela mostra o vazio honesto com o link oficial.
        A pauta oficial vem em juridiquês; a gente traduz para linguagem de
        povo sem mudar o sentido, e o texto original fica a um toque, na fonte.</p>
      <p><b>Placar do povo:</b> com menos de ${MIN_PLACAR} votos verificados,
        mostramos só a contagem absoluta e "ainda não há placar" — sem percentual,
        sem barra e sem dizer quem está na frente. ${AVISO_PLACAR}
        Pauta encerrada sai do Votar e fica no arquivo do Espelho, com o
        resultado oficial e o placar congelado.</p>
      <p><b>Observatório:</b> gastos por prefeitura (Maringá e Paiçandu) só com
        número oficial, documento e fonte. Vazio é mostrado como vazio — nunca
        inventamos valor, e receber dinheiro público não é crime nem acusação.</p>
      <p><b>Ficha limpa e ficha suja:</b> só com fonte oficial consultada
        (TSE/DivulgaCand e tribunais). Processo em andamento, sem condenação,
        não é ficha suja. Sem consulta, mostramos "não consultada" — nunca
        chutamos selo.</p>
      <p><b>Achou um erro?</b> Avise pelo canal abaixo ou pelo e-mail
        <a href="mailto:${EMAIL_CORRECAO}">${EMAIL_CORRECAO}</a>. Conferimos na fonte
        oficial e, se o erro for nosso, corrigimos em público, com a data da
        correção. Político citado também pode pedir correção pelo mesmo canal —
        a resposta é a fonte, e a correção, se houver, vale para todo mundo.</p>
    </div>
    <div class="card">
      <h3>Pedir correção</h3>
      <label class="field" for="corrOnde">Onde está o erro? (tela, pauta ou político)</label>
      <input type="text" id="corrOnde" placeholder="Ex.: ficha do deputado Fulano">
      <label class="field" for="corrTexto">O que está errado e qual é a fonte certa?</label>
      <textarea id="corrTexto" placeholder="Conte com suas palavras. Se tiver o link oficial, cole aqui."></textarea>
      <div style="margin-top:14px">
        <button class="btn block" onclick="enviarCorrecao()">Enviar pedido de correção</button>
      </div>
      <p class="fonte">${ONLINE
        ? "O pedido vai para a fila de conferência do projeto."
        : "O servidor está fora do ar: envie pelo e-mail " + EMAIL_CORRECAO + " que o pedido entra na fila de conferência."}</p>
    </div>
    ${rodapeLegal()}`;
};
async function enviarCorrecao(){
  const onde = document.querySelector("#corrOnde").value.trim();
  const texto = document.querySelector("#corrTexto").value.trim();
  if(!onde || !texto){ toast("Conte onde está o erro e o que está errado"); return; }
  if(ONLINE){
    try{
      await api("/api/correcao", "POST", {onde, texto});
      toast("Pedido recebido. Obrigado por conferir com a gente.");
      ir("metodologia", null, false);
    }catch(e){ toast(e.message); }
    return;
  }
  toast("Servidor fora do ar: envie a correção para " + EMAIL_CORRECAO);
  ir("metodologia", null, false);
}

/* ---------- abertura ---------- */
if("serviceWorker" in navigator && location.protocol.startsWith("http")){
  navigator.serviceWorker.register("sw.js").catch(()=>{});
}
detectarBackend().finally(() => ir(S.entrou ? "inicio" : "abertura"));
