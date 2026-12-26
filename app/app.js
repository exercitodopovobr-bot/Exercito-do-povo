"use strict";
/* Exército do Povo — versão de lançamento (24/12/2026).
   Ligado ao backend quando ele está no ar (mesmo endereço, /api):
   cadastro verificado, voto secreto e placar do povo de verdade.
   Sem backend (arquivo aberto pelo chat, por exemplo), roda em
   MODO DEMONSTRAÇÃO rotulado: nada é coletado, estado só no aparelho.
   Dados oficiais reais embutidos seguem com fonte e data na tela. */

const $ = (s, el) => (el || document).querySelector(s);
const view = $("#view"), topSub = $("#topSub"), backBtn = $("#backBtn");

/* ---------- dados ilustrativos ---------- */
const PAUTAS = [
  { id:"ia", esfera:"MEU PAÍS · PL 2.338/2023", prazo:"Votação prevista p/ fev/2027",
    titulo:"Criar regras para a inteligência artificial no Brasil?",
    texto:"O projeto regulamenta o uso de IA no país e cria um sistema nacional para fiscalizar. Já foi aprovado no Senado em 2024. Na Câmara, a urgência foi aprovada em 16/12/2026 por 298 votos a 154, mas a votação do texto foi adiada para fevereiro de 2027. Dá tempo de o povo votar antes.",
    fonte:"Fonte: Câmara dos Deputados — pauta e resultado do Plenário de 16 e 21/12/2026, consultado em 24/12/2026",
    votos:0, favor:0, real:true },
  { id:"reparo", esfera:"MEU PAÍS · PL 805/2024", prazo:"Aprovado em 21/12/2026",
    titulo:"Proibir produto feito para quebrar cedo (obsolescência programada)?",
    texto:"O projeto cria o direito ao conserto: fabricante não pode reduzir de propósito a vida útil do produto. A Câmara aprovou em 21/12/2026 e o texto foi à sanção do presidente. A multa máxima para quem desrespeitar caiu de R$ 50 milhões para R$ 50 mil.",
    fonte:"Fonte: Câmara dos Deputados — pauta e resultado do Plenário de 21/12/2026, consultado em 24/12/2026",
    votos:0, favor:0, real:true },
  { id:"fundo", esfera:"MEU PAÍS · EXEMPLO", prazo:"Exemplo ilustrativo",
    titulo:"Aumentar o fundo eleitoral para as campanhas?",
    texto:"Pauta de exemplo, só para você testar o voto: hoje o fundo já paga a campanha dos partidos com dinheiro público. A proposta de exemplo aumenta esse valor.",
    fonte:"Pauta ilustrativa — não é uma votação real em andamento",
    votos:12480, favor:18, real:false }
];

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
   Mandato começa em 01/02/2027. Ficha limpa/suja NÃO consultada nesta
   demonstração — nenhum selo é afirmado sem fonte oficial. */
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
const FONTE_BANCADA = "Fonte: totalização oficial do TSE nas eleições de 04/10/2026, consultado em 24/12/2026. Mandato a partir de 01/02/2027.";

const RANKING = [
  { nome:"Empresa Exemplo S.A.", cat:"contratos", valor:"R$ 480 mi/ano",
    detalhe:"Contratos com o governo federal" },
  { nome:"Grupo Exemplo", cat:"incentivos", valor:"R$ 365 mi/ano",
    detalhe:"Incentivo fiscal — imposto que deixou de pagar" },
  { nome:"Construtora Exemplo", cat:"contratos", valor:"R$ 290 mi/ano",
    detalhe:"Obras e serviços pagos com dinheiro público" },
  { nome:"Indústria Exemplo", cat:"incentivos", valor:"R$ 198 mi/ano",
    detalhe:"Incentivo fiscal — imposto que deixou de pagar" },
  { nome:"Agroindústria Exemplo", cat:"agro", valor:"R$ 210 mi/ano",
    detalhe:"Incentivo fiscal do agro — imposto que deixou de pagar (exemplo)" },
  { nome:"Frigorífico Exemplo", cat:"agro", valor:"R$ 164 mi/ano",
    detalhe:"Incentivos e crédito subsidiado do agro (exemplo)" },
  { nome:"Cooperativa Agro Exemplo", cat:"agro", valor:"R$ 132 mi/ano",
    detalhe:"Crédito rural subsidiado e incentivos (exemplo)" },
  { nome:"Artista Exemplo", cat:"shows", valor:"R$ 1,8 mi/ano",
    detalhe:"Shows pagos por prefeituras · ≈ R$ 18 por morador da cidade (exemplo)" },
  { nome:"Dupla Exemplo", cat:"shows", valor:"R$ 1,2 mi/ano",
    detalhe:"Shows pagos por prefeituras (exemplo)" }
];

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
                 votos:{}, seguidos:{}, ultimaValidacao:null };
let S;
try { S = Object.assign({}, padrao, JSON.parse(localStorage.getItem("edp-demo") || "{}")); }
catch(e){ S = Object.assign({}, padrao); }
function salvar(){ try{ localStorage.setItem("edp-demo", JSON.stringify(S)); }catch(e){} }
/* Nesta etapa a confirmação para votar é só pelo e-mail (sem validação
   de celular/WhatsApp). Celular é obrigatório e único, mas não trava. */
const verificado = () => S.emailOk;

/* ---------- ligação com o backend de lançamento ----------
   ONLINE = backend respondeu em /api/saude neste endereço.
   Sem backend, tudo segue em demonstração rotulada, sem coleta. */
let ONLINE = false;
let conta = null;          // {email, celularMascarado, emailOk, celularOk, podeVotar, revalidacaoVencida}
let placares = {};         // pautaId -> {favor, contra, total}
const token = () => { try{ return localStorage.getItem("edp-token") || ""; }catch(e){ return ""; } };
function guardarToken(t){ try{ t ? localStorage.setItem("edp-token", t) : localStorage.removeItem("edp-token"); }catch(e){} }

async function api(caminho, metodo, corpo){
  const r = await fetch(caminho, {
    method: metodo || "GET",
    headers: Object.assign({"Content-Type":"application/json"},
      token() ? {"Authorization":"Bearer " + token()} : {}),
    body: corpo ? JSON.stringify(corpo) : undefined
  });
  let dados = {};
  try{ dados = await r.json(); }catch(e){}
  if(!r.ok) throw new Error(dados.mensagem || dados.erro || "Algo não deu certo. Tente de novo.");
  return dados;
}
function aplicarConta(u){
  conta = u ? {
    email: u.email,
    celularMascarado: u.celular ? u.celular.replace(/.(?=.{4})/g, "•") : "",
    emailOk: !!u.email_verificado,
    celularOk: !!u.celular_verificado,
    podeVotar: !!u.pode_votar,
    motivo: u.motivo_nao_votar || "",
    revalidacaoVencida: /6 meses/.test(u.motivo_nao_votar || "")
  } : null;
  if(conta){ S.celularOk = conta.celularOk;
             S.emailOk = conta.emailOk && !conta.revalidacaoVencida; salvar(); }
}
async function carregarConta(){
  if(!ONLINE || !token()) return;
  try{ aplicarConta(await api("/api/eu")); }
  catch(e){ guardarToken(""); conta = null; }
}
async function carregarPlacares(){
  if(!ONLINE) return;
  for(const p of PAUTAS){
    try{ placares[p.id] = await api("/api/pautas/" + p.id + "/placar"); }catch(e){}
  }
}
function pintarBanner(){
  const b = document.querySelector("#demoBanner");
  if(!b) return;
  if(ONLINE){
    b.classList.add("online");
    b.textContent = "NO AR — voto do povo valendo, conta verificada";
  } else {
    b.classList.remove("online");
    b.textContent = "DEMONSTRAÇÃO — servidor fora do ar, nenhum dado real é coletado";
  }
}
async function detectarBackend(){
  if(!location.protocol.startsWith("http")) return; // arquivo isolado = demonstração
  try{
    const ctrl = new AbortController();
    const t = setTimeout(()=>ctrl.abort(), 2500);
    const r = await fetch("/api/saude", {signal: ctrl.signal});
    clearTimeout(t);
    if(r.ok){ ONLINE = true; }
  }catch(e){ ONLINE = false; }
  pintarBanner();
  if(ONLINE){ await carregarConta(); await carregarPlacares(); }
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
  document.querySelectorAll("#tabbar button").forEach(b =>
    b.classList.toggle("on", b.dataset.tab === tela));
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
  b.onclick = () => { pilha = []; ir(b.dataset.tab); });

function exemplo(){ return `<p class="exemplo">Exemplo ilustrativo — números fictícios</p>`; }
function rodapeLegal(){
  return `<nav class="rodape-legal" aria-label="Informações do projeto">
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
    <button class="btn block" onclick="entrar()">Entrar e olhar</button>
    <p class="small muted" style="text-align:center;margin-top:14px">
      ${ONLINE
        ? "Só vota quem tem o <b>e-mail confirmado</b>. 1 CPF = 1 e-mail = 1 celular, sem repetir. Seu voto é secreto: identidade e voto ficam separados."
        : "Nesta demonstração, nada é coletado e nenhum dado real é pedido. Só vota quem tem o <b>e-mail confirmado</b>."}</p>
    ${rodapeLegal()}
    ${ONLINE ? "" : exemplo()}`;
};
function entrar(){ S.entrou = true; salvar(); pilha = []; ir("inicio"); }

TELAS.inicio = () => {
  topSub.textContent = "Maringá · Paraná · Brasil";
  view.innerHTML = `
    <h1>Quem manda em mim</h1>
    <div class="card esfera on">
      <div class="spread"><h3 style="font-size:20px">Meu país</h3><span class="tag ativo">ATIVO</span></div>
      <div class="row" style="margin-top:8px"><span class="avatar">👤</span>
        <div><b>Presidente, deputados federais</b><br><span class="muted">e senadores</span></div></div>
      <p class="muted" style="margin:10px 0 0">Pautas, votos e emendas — ativo</p>
    </div>
    <button class="card esfera" onclick="ir('estado')">
      <div class="spread"><h3 style="font-size:20px">Meu estado</h3><span class="tag fase">FASE 2</span></div>
      <div class="row" style="margin-top:8px"><span class="avatar">👤</span>
        <div><b>Governador e deputados</b><br><span class="muted">estaduais</span></div></div>
      <p class="muted" style="margin:10px 0 0">Entra na fase 2, no mesmo app</p>
    </button>
    <button class="card esfera" onclick="ir('cidade')">
      <div class="spread"><h3 style="font-size:20px">Minha cidade</h3><span class="tag fase">FASE 3</span></div>
      <div class="row" style="margin-top:8px"><span class="avatar">👤</span>
        <div><b>Prefeito e vereadores</b></div></div>
      <p class="muted" style="margin:10px 0 0">Entra na fase 3, cidade a cidade</p>
    </button>
    <button class="cta-navy" onclick="ir('votar')">
      <strong>Pauta da semana aberta</strong>
      <span>Vote antes de o Congresso votar →</span>
    </button>
    <button class="cta-gold" onclick="ir('quemfaz')">
      <span class="qmark">?</span>
      <span><b style="font-size:18px;color:var(--navy)">Entenda quem faz o quê</b><br>
      Cidade, estado e país sem confusão →</span>
    </button>
    <h2>Deputados do Paraná eleitos em 2026</h2><p class='small muted'>Assumem em 01/02/2027. Toque para ver a ficha.</p>
    ${POLITICOS.slice(0,2).map(p => `
      <button class="card row" onclick="ir('ficha','${p.id}')">
        <span class="avatar">👤</span>
        <span style="flex:1"><b>${p.nome}</b><br><span class="muted">${p.cargo}<br>${p.votosEleicao}</span></span>
        <span class="chev">›</span>
      </button>`).join("")}
    ${rodapeLegal()}
    ${ONLINE ? "" : exemplo()}`;
};

TELAS.estado = () => {
  topSub.textContent = "Meu estado · Paraná";
  view.innerHTML = `
    <h1>Meu estado</h1>
    <span class="tag fase">FASE 2</span>
    <div class="card" style="margin-top:14px">
      <h3>Governador e deputados estaduais</h3>
      <p class="muted">Na fase 2, o mesmo espelho chega à Assembleia Legislativa do Paraná:
      você vota nas pautas do estado e compara com o voto de cada deputado estadual.</p>
      <p class="muted">Sem baixar outro app. Sem começar do zero.</p>
    </div>
    <button class="cta-gold" onclick="ir('quemfaz')">
      <span class="qmark">?</span>
      <span><b style="font-size:17px;color:var(--navy)">O que o estado faz por você?</b><br>
      Polícia, hospital estadual, ensino médio →</span>
    </button>
    ${exemplo()}`;
};

TELAS.cidade = () => {
  topSub.textContent = "Minha cidade · Maringá e Paiçandu";
  view.innerHTML = `
    <h1>Minha cidade</h1>
    <span class="tag fase">FASE 3</span>
    <div class="card" style="margin-top:14px">
      <h3>Prefeito e vereadores</h3>
      <p class="muted">Na fase 3, o espelho chega à Câmara de Vereadores — começando por
      <b>Maringá e Paiçandu</b>, crescendo cidade a cidade.</p>
      <p class="muted">É a esfera que mais mexe com o seu dia: posto de saúde, rua,
      escola do seu filho, coleta de lixo.</p>
    </div>
    <button class="cta-gold" onclick="ir('reclamo')">
      <span class="qmark">?</span>
      <span><b style="font-size:17px;color:var(--navy)">Para quem eu reclamo?</b><br>
      O problema certo, na esfera certa →</span>
    </button>
    ${exemplo()}`;
};

let pautaAberta = "ia";
TELAS.votar = () => {
  topSub.textContent = "Pautas da semana · Congresso";
  const p = PAUTAS.find(x => x.id === pautaAberta) || PAUTAS[0];
  const meu = S.votos[p.id];
  const total = p.votos + (meu ? 1 : 0);
  view.innerHTML = `
    <h1>Votar</h1>
    <div class="spread"><span class="tag">${p.esfera}</span>
      <b style="color:var(--red)">${p.prazo}</b></div>
    <div class="card" style="margin-top:14px">
      <h3 style="font-size:23px;line-height:1.25">${p.titulo}</h3>
      <p style="margin-top:10px">${p.texto}</p>
      <p class="fonte">${p.fonte}</p>
    </div>
    ${verificado() ? "" : travaVoto()}
    <div class="vote-grid">
      <button class="btn-vote favor ${meu==="favor"?"picked":""}" ${verificado()?"":"disabled"}
        onclick="votar('${p.id}','favor')">✓ A FAVOR</button>
      <button class="btn-vote contra ${meu==="contra"?"picked":""}" ${verificado()?"":"disabled"}
        onclick="votar('${p.id}','contra')">✕ CONTRA</button>
    </div>
    <p class="muted" style="text-align:center">${ONLINE && placares[p.id]
      ? placares[p.id].total.toLocaleString("pt-BR") + " pessoa(s) verificada(s) já votaram nesta pauta — <b>" +
        placares[p.id].favor.toLocaleString("pt-BR") + " a favor</b> · " +
        placares[p.id].contra.toLocaleString("pt-BR") + " contra"
      : p.real
        ? "Pauta real do Congresso. O voto do povo aqui é demonstração — ainda não há placar do povo."
        : total.toLocaleString("pt-BR") + " pessoas já votaram nesta pauta (exemplo)"}</p>
    ${meu ? `<div class="note good">Seu voto foi registrado: <b>${meu==="favor"?"A FAVOR":"CONTRA"}</b>.
      Comprovante em <b>Meu voto</b>. Você pode mudar até o prazo fechar.</div>` : ""}
    <div class="note">Seu voto é secreto. Ninguém sabe como você votou — nem a gente.</div>
    <h2>Também esta semana</h2>
    ${PAUTAS.filter(x => x.id !== p.id).map(x => `
      <button class="card" onclick="abrirPauta('${x.id}')">
        <div class="spread"><span class="tag">${x.esfera}</span><span class="muted">${x.prazo}</span></div>
        <h3 style="margin-top:10px;font-size:19px">${x.titulo}</h3>
        ${S.votos[x.id] ? `<span class="tag ativo">VOCÊ JÁ VOTOU</span>` : ""}
      </button>`).join("")}
    ${exemplo()}`;
};
function abrirPauta(id){ pautaAberta = id; ir("votar", null, false); }
async function votar(id, escolha){
  if(!verificado()){ toast("Confirme seu e-mail para votar"); return; }
  if(ONLINE){
    try{
      const r = await api("/api/votar", "POST", {pauta_id: id, escolha});
      S.votos[id] = escolha;
      S.comprovantes = S.comprovantes || {};
      S.comprovantes[id] = r.comprovante;
      salvar();
      await carregarPlacares();
      toast("Voto registrado. Comprovante em Meu voto.");
    }catch(e){ toast(e.message); }
    ir("votar", null, false);
    return;
  }
  S.votos[id] = escolha; salvar();
  toast("Voto registrado (demonstração). Comprovante em Meu voto.");
  ir("votar", null, false);
}

TELAS.espelho = () => {
  topSub.textContent = "Espelho do Povo";
  const meu = S.votos["ia"];
  view.innerHTML = `
    <h1>Espelho</h1>
    <p class="muted"><b>Você vota. Ele vota. Você compara.</b></p>
    <div class="card">
      <span class="tag">MEU PAÍS · PL 2.338/2023</span>
      <h3 style="margin-top:10px;font-size:20px">Regras para a inteligência artificial no Brasil</h3>
      <p class="small muted" style="margin-top:12px"><b>Como os deputados votaram a urgência</b> em 16/12/2026 (dado real)</p>
      <div class="bar"><div class="f" style="width:66%"></div><div class="c" style="width:34%"></div></div>
      <div class="legend"><span class="f">✓ Sim: 298</span><span class="c">Não: 154 ✕</span></div>
      <p class="small muted" style="margin-top:6px">2 abstenções · 454 deputados votaram.
      A votação do texto foi adiada para fevereiro de 2027.</p>
      <p class="fonte">Fonte: Câmara dos Deputados — resultado do Plenário de 16/12/2026, consultado em 24/12/2026</p>
      <button class="btn gold block" style="margin-top:12px" onclick="ir('votosNominais')">
        Ver quem votou a favor e contra — lista nominal</button>
      ${ONLINE && placares["ia"] ? `
      <p class="small muted" style="margin-top:14px"><b>Como o povo verificado votou</b> nesta pauta</p>
      <div class="bar"><div class="f" style="width:${placares["ia"].total ? Math.round(100*placares["ia"].favor/placares["ia"].total) : 50}%"></div><div class="c" style="flex:1"></div></div>
      <div class="legend"><span class="f">✓ A favor: ${placares["ia"].favor.toLocaleString("pt-BR")}</span><span class="c">Contra: ${placares["ia"].contra.toLocaleString("pt-BR")} ✕</span></div>
      <p class="small muted">${placares["ia"].total.toLocaleString("pt-BR")} voto(s) de conta verificada. ${meu ? "Você votou <b>" + (meu==="favor"?"A FAVOR":"CONTRA") + "</b>." : "Vote na pauta e entre no placar."}</p>`
      : `<div class="note" style="margin-bottom:0"><b>Como o povo votou:</b> ainda não há placar —
      nesta demonstração, o voto do povo é simulado neste aparelho.
      ${meu ? "Você votou <b>" + (meu==="favor"?"A FAVOR":"CONTRA") + "</b>." : "Vote na pauta e veja seu voto aqui."}</div>`}
    </div>
    <button class="btn block" onclick="abrirPauta('ia');ir('votar')">Votar nesta pauta antes de fevereiro</button>
    <h2>Bancada do Paraná eleita em 2026</h2>
    ${POLITICOS.map(pol => `
      <button class="card row" onclick="ir('ficha','${pol.id}')">
        <span class="avatar">👤</span>
        <span style="flex:1"><b>${pol.nome}</b><br>
          <span class="muted">${pol.cargo}<br>${pol.votosEleicao}</span></span>
        <span class="chev">›</span>
      </button>`).join("")}
    <p class="fonte">${FONTE_BANCADA}</p>
    <button class="btn gold block" onclick="compartilhar()">Compartilhar o espelho</button>
    ${exemplo()}`;
};
function compartilhar(){
  const txt = "Na urgência do projeto de regras para a IA (PL 2.338/2023), os deputados votaram 298 a 154 em 16/12/2026. A votação do texto é em fevereiro de 2027. No Exército do Povo, você vota antes e compara depois." + (ONLINE ? "" : " (demonstração)");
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
    <input type="text" class="busca" id="buscaVoto" placeholder="Buscar deputado, partido ou UF…"
      value="${esc(buscaVoto)}" oninput="buscarVoto(this.value)">
    <div class="chips" style="margin-top:14px">${chips.map(([k,n]) =>
      `<button class="chip ${filtroVoto===k?"on":""}" onclick="filtrarVoto('${k}')">${n}</button>`).join("")}
      <button class="chip ${soParana?"on":""}" onclick="alternarParana()">Só Paraná</button>
    </div>
    <div id="listaVotos">${listaVotosHTML()}</div>
    <p class="fonte">Fonte: Câmara dos Deputados — votação nominal da urgência do
      PL 2.338/2023 (REQ 4689/2026) em 16/12/2026, consultada em 24/12/2026.
      Na produção, o robô puxa a lista direto da API de dados abertos da Câmara.</p>`;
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
      FICHA LIMPA OU SUJA?
      <p>Situação <b>não consultada nesta demonstração</b>. O selo só aparece depois de
      consultar a fonte oficial (TSE/DivulgaCand e tribunais) — aqui a gente não chuta.</p>
    </div>
    <div class="card">
      <div class="status-line"><span style="flex:1">🗳️ <b>${p.votosEleicao}</b></span></div>
      <div class="status-line"><span style="flex:1">📅 Mandato começa em <b>01/02/2027</b></span></div>
      <p class="fonte">${FONTE_BANCADA}</p>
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
    ${exemplo()}`;
};
function seguir(id){
  S.seguidos[id] = !S.seguidos[id]; salvar();
  toast(S.seguidos[id] ? "Você será avisado dos votos dele (demonstração)" : "Você deixou de seguir");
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
      <p class="fonte">Fonte: Portal da Transparência (CGU), levantamento publicado em 09/12/2026, consultado em 24/12/2026</p>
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
    <button class="cta-gold" onclick="ir('ranking')">
      <span class="qmark">R$</span>
      <span><b style="font-size:18px;color:var(--navy)">Quem mais recebe dinheiro público</b><br>
      Ranking: contratos, incentivos fiscais, agro e shows de prefeitura →</span>
    </button>
    ${exemplo()}`;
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
      transparência dos municípios executores. Na produção, o robô traz todas as
      emendas do Portal da Transparência (CGU), com o mesmo rastro.</div>`;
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

let filtroRanking = "todos";
TELAS.ranking = () => {
  topSub.textContent = "Quem mais recebe";
  const cats = [["todos","Todos"],["contratos","Contratos e convênios"],
                ["incentivos","Incentivos fiscais"],["agro","Agro"],
                ["shows","Shows de prefeitura"]];
  const lista = RANKING.filter(r => filtroRanking==="todos" || r.cat===filtroRanking);
  view.innerHTML = `
    <h1>Quem mais recebe dinheiro público</h1>
    <div class="note" style="margin-top:0"><b>Receber não é crime.</b>
      Aqui você vê o número oficial e tira sua conclusão.</div>
    <div class="card">
      <span class="tag">AGRO · DADO REAL</span>
      <h3 style="font-size:22px;margin-top:10px">R$ 88,9 bilhões em renúncia fiscal do agro</h3>
      <p class="muted">Para 2026, a Receita Federal estimou em <b>R$ 88,9 bilhões</b> os
      gastos tributários de <b>Agricultura e Agroindústria</b> — imposto que o setor
      deixa de pagar por benefício fiscal (14,32% de todas as renúncias do país).
      O Plano Safra empresarial 2026/2027 prevê ainda <b>R$ 525 bilhões</b> em crédito
      para o agro — crédito é financiamento, não doação, mas parte tem juros subsidiados.</p>
      <p class="fonte">Fonte: Receita Federal — demonstrativo de renúncias do PLDO 2026,
      consultado em 24/12/2026</p>
    </div>
    <div class="note warn">As <b>empresas</b> do ranking abaixo são <b>exemplo ilustrativo</b> —
      nomes e valores fictícios, inclusive as do agro. Na versão real, os números por
      empresa vêm do Portal da Transparência e das renúncias da Receita, com fonte e data.</div>
    <div class="chips">${cats.map(([k,n]) =>
      `<button class="chip ${filtroRanking===k?"on":""}" onclick="filtrarRanking('${k}')">${n}</button>`).join("")}</div>
    ${lista.map((r,i) => `
      <div class="card row">
        <span class="rank-num">${i+1}</span>
        <span style="flex:1"><b>${r.nome}</b><br><span class="muted small">${r.detalhe}</span></span>
        <span class="valor">${r.valor}</span>
      </div>`).join("")}
    <p class="fonte">Fontes previstas: Portal da Transparência, Receita Federal (renúncias fiscais)
      e portais de transparência municipais</p>
    ${exemplo()}`;
};
function filtrarRanking(k){ filtroRanking = k; ir("ranking", null, false); }

TELAS.denunciar = () => {
  topSub.textContent = "Como denunciar";
  view.innerHTML = `
    <h1>Como denunciar</h1>
    <div class="note" style="margin-top:0">Este app <b>não recebe denúncia</b>.
      Ele ensina o caminho oficial para você reclamar seus direitos — direto no órgão certo.</div>
    ${DENUNCIA.map((d,i) => `
      <button class="card row" onclick="ir('denunciaPasso',${i})">
        <span style="flex:1"><b>${d.situacao}</b><br>
        <span class="muted">${d.onde} · ${d.rotulo}</span></span>
        <span class="chev">›</span>
      </button>`).join("")}
    <p class="fonte">Links oficiais conferidos em 23/12/2026</p>`;
};

TELAS.denunciaPasso = (i) => {
  const d = DENUNCIA[i];
  topSub.textContent = "Como denunciar · passo a passo";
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
    <button class="btn block" onclick="ir('denunciar')">Ver como denunciar, passo a passo</button>`;
};

TELAS.meuvoto = () => {
  topSub.textContent = "Meu voto secreto";
  const votadas = PAUTAS.filter(p => S.votos[p.id]);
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
      : `<div class="card"><p class="muted" style="margin:0">Você ainda não votou em nenhuma pauta${ONLINE ? "" : " nesta demonstração"}.</p>
         <div style="margin-top:12px"><button class="btn" onclick="ir('votar')">Ver pautas da semana</button></div></div>`}
    <div class="note">Seu voto é secreto. Ninguém sabe como você votou — nem a gente.</div>
    ${rodapeLegal()}
    ${ONLINE ? "" : exemplo()}`;
};

/* Verificação SIMULADA: códigos aparecem na tela, nenhum dado real é pedido
   nem guardado. Na produção: código por SMS/WhatsApp e e-mail de verdade. */
let codigos = { celular:null, email:null };
function novoCodigo(){ return String(Math.floor(100000 + Math.random()*900000)); }

TELAS.verificar = () => {
  if(ONLINE) return telaContaReal();
  topSub.textContent = "Verificação da conta (demonstração)";
  view.innerHTML = `
    <h1>Verificar conta</h1>
    <div class="note warn" style="margin-top:0"><b>Demonstração:</b> o código aparece
      aqui na tela, como se tivesse chegado no seu e-mail.
      <b>Não digite CPF nem dado real</b> — nada é coletado nem guardado.</div>
    <p class="muted">Regra: <b>1 CPF = 1 e-mail = 1 celular</b>, sem repetir.
      Por enquanto, a confirmação para votar é <b>só pelo e-mail</b>.
      O celular fica cadastrado, sem código nesta etapa.</p>

    <div class="card">
      <div class="spread"><h3>✉️ E-mail</h3>
        <span class="tag ${S.emailOk?"ativo":"alerta"}">${S.emailOk?"VERIFICADO":"PENDENTE"}</span></div>
      <label class="field" for="emailDemo">E-mail (demonstração)</label>
      <input type="email" id="emailDemo" value="voce@exemplo.com.br" autocomplete="off">
      <div style="display:grid;gap:10px;margin-top:12px">
        <button class="btn ghost" onclick="enviarCodigo('email')">
          ${S.emailOk ? "Trocar de e-mail e validar" : "Enviar código para o e-mail"}</button>
      </div>
      <div id="boxEmail"></div>
    </div>

    ${verificado()
      ? `<div class="note good">✓ E-mail confirmado. Você já pode votar.
           <div style="margin-top:12px"><button class="btn" onclick="pilha=[];ir('votar')">Ir votar</button></div></div>`
      : `<div class="note">Falta confirmar seu <b>e-mail</b>.
           Enquanto isso, você pode ler tudo — só não vota.</div>`}`;
};

function enviarCodigo(canal){
  /* Trocar = desverificar na hora: só volta a votar depois de validar o novo. */
  if(canal === "celular") S.celularOk = false; else S.emailOk = false;
  salvar();
  codigos[canal] = novoCodigo();
  const box = $(canal === "celular" ? "#boxCelular" : "#boxEmail");
  box.innerHTML = `
    <div class="note" style="margin-bottom:0">
      ${canal === "celular" ? "📱 SMS de demonstração" : "✉️ E-mail de demonstração"}:
      seu código é <b style="font-size:20px;letter-spacing:3px">${codigos[canal]}</b>
      <label class="field" for="cod-${canal}">Digite o código</label>
      <input type="text" inputmode="numeric" maxlength="6" class="code" id="cod-${canal}"
             placeholder="000000" autocomplete="one-time-code">
      <div style="margin-top:12px">
        <button class="btn block" onclick="confirmarCodigo('${canal}')">Confirmar código</button>
      </div>
    </div>`;
  $("#cod-" + canal).focus();
  toast("Código de demonstração gerado na tela");
}

function confirmarCodigo(canal){
  const digitado = ($("#cod-" + canal).value || "").trim();
  if(digitado !== codigos[canal]){ toast("Código não confere. Confira e tente de novo."); return; }
  if(canal === "celular") S.celularOk = true; else S.emailOk = true;
  S.ultimaValidacao = new Date().toLocaleDateString("pt-BR");
  codigos[canal] = null; salvar();
  toast(canal === "celular" ? "Celular verificado ✓" : "E-mail verificado ✓");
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
  try{
    const r = await api("/api/cadastro", "POST", {cpf, email, celular});
    guardarToken(r.token); aplicarConta(r.usuario);
    toast("Conta criada. Agora confirme o código do seu e-mail.");
    ir("verificar", null, false);
  }catch(e){ toast(e.message); }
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
    guardarToken(r.token); aplicarConta(r.usuario);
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
    aplicarConta(r.usuario);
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
    aplicarConta(r.usuario);
    toast(canal === "email" ? "E-mail trocado. Confirme o novo para voltar a votar." : "Celular trocado e cadastrado ✓");
    ir("verificar", null, false);
  }catch(e){ toast(e.message); }
}
async function sairConta(){
  try{ await api("/api/logout", "POST", {}); }catch(e){}
  guardarToken(""); conta = null;
  S.celularOk = false; S.emailOk = false; salvar();
  toast("Você saiu. Sua conta e seus votos continuam guardados.");
  ir("verificar", null, false);
}

/* ---------- privacidade, termos, metodologia (linguagem de povo) ---------- */
TELAS.privacidade = () => {
  topSub.textContent = "Privacidade";
  view.innerHTML = `
    <h1>Privacidade</h1>
    <div class="card texto-longo">
      <p><b>O que a gente guarda:</b> seu e-mail, seu celular e um código
        embaralhado do seu CPF (hash). Nem a gente consegue ler seu CPF de volta.</p>
      <p><b>Para que serve:</b> garantir <b>1 pessoa = 1 conta = 1 voto</b>.
        Por enquanto, só vota quem tem o e-mail confirmado; CPF, e-mail e celular não se repetem.</p>
      <p><b>Seu voto é secreto:</b> a identidade prova que você pode votar;
        o voto fica guardado <b>sem ligação com você</b>. O comprovante prova
        que o voto entrou, sem mostrar quem votou.</p>
      <p><b>O que a gente nunca faz:</b> vender dado, mostrar anúncio de
        político, pedir senha ou dinheiro para votar.</p>
      <p><b>Seus direitos:</b> você pode pedir para ver, corrigir ou apagar
        seus dados a qualquer momento pelo canal de correção em
        <b>Metodologia e correção</b>. Apagar a conta não apaga o placar já
        contado, porque o voto não tem seu nome.</p>
      <p class="fonte">Texto em linguagem de povo, em revisão jurídica antes
        do lançamento oficial. Lei de referência: LGPD (Lei 13.709/2018).</p>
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
      <p class="fonte">Texto em linguagem de povo, em revisão jurídica antes
        do lançamento oficial.</p>
    </div>
    ${rodapeLegal()}`;
};
TELAS.metodologia = () => {
  topSub.textContent = "Metodologia e correção";
  view.innerHTML = `
    <h1>Metodologia e correção</h1>
    <div class="card texto-longo">
      <p><b>De onde vêm os números:</b> só de fonte oficial — Câmara dos
        Deputados, Senado, Portal da Transparência (CGU), PNCP, Receita
        Federal e TSE. Cada número mostra a fonte e a data da consulta.</p>
      <p><b>Como o espelho é montado:</b> o povo vota na pauta antes da
        votação oficial; depois, comparamos com o voto nominal de cada
        político, do jeito que a Casa publicou.</p>
      <p><b>Quais pautas entram:</b> as que mexem com a vida do povo e têm
        votação marcada. A pauta oficial vem em juridiquês; a gente traduz
        para linguagem de povo sem mudar o sentido, e o texto original fica
        a um toque, na fonte.</p>
      <p><b>Ficha limpa e ficha suja:</b> só com fonte oficial consultada
        (TSE/DivulgaCand e tribunais). Processo em andamento, sem condenação,
        não é ficha suja. Sem consulta, mostramos "não consultada" — nunca
        chutamos selo.</p>
      <p><b>Achou um erro?</b> Avise pelo canal abaixo. Conferimos na fonte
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
        : "Na demonstração, o pedido fica só neste aparelho. No lançamento, ele vai para a fila de conferência."}</p>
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
  toast("Demonstração: pedido registrado só neste aparelho.");
  ir("metodologia", null, false);
}

/* ---------- abertura ---------- */
if("serviceWorker" in navigator && location.protocol.startsWith("http")){
  navigator.serviceWorker.register("sw.js").catch(()=>{});
}
detectarBackend().finally(() => ir(S.entrou ? "inicio" : "abertura"));
