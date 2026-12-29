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
   local (nome do lugar da pauta: "Brasil", nome do estado ou da cidade,
   vindos de uf/municipio da pauta — nunca presumidos). O campo `esfera`
   continua sendo o texto exibido no selo, para compatibilidade com o
   banco/worker e com os ids já existentes.
   Região (28/12/2026, correção da Sabrina na mesma noite): estado/
   cidade seguem a região CADASTRADA da pessoa (conta ou aparelho).
   NÃO existe cidade/estado de amostra: quem não cadastrou região vê o
   convite para cadastrar (e o conteúdo federal); dado de Maringá/
   Paiçandu só aparece para quem é dessas cidades. Pauta estadual/municipal
   só entra de fonte oficial (robô -> /api/pautas); região sem fonte
   coletada mostra vazio honesto com link oficial da esfera dela. */
const PAUTAS = [
  { id:"ia", nivel:"federal", local:"Brasil", tema:"Tecnologia",
    situacao:"aberta", previstaRotulo:"fevereiro de 2027",
    esfera:"MEU PAÍS · PL 2.338/2023", prazo:"Votação prevista p/ fev/2027",
    titulo:"Criar regras para a inteligência artificial no Brasil?",
    codigoOficial:"PL nº 2.338/2023",
    explicacao:{ tituloComum:"Criar regras para a inteligência artificial no Brasil?",
      codigoOficial:"PL nº 2.338/2023", tipoComum:"Projeto de lei",
      oQueE:"É um projeto de lei para regulamentar o uso de inteligência artificial no país e criar um sistema nacional para fiscalizar.",
      comoImpacta:"Pela pauta oficial coletada, afeta quem usa, vende ou é atingido por sistemas de inteligência artificial no Brasil. Isso só vale se for aprovado e virar regra.",
      autor:"Autor não informado na fonte coletada.",
      situacao:"Aprovado no Senado em 2024; na Câmara, a urgência foi aprovada em 16/12/2026 e a votação do texto foi adiada.",
      proximoPasso:"Votação do texto prevista para fevereiro de 2027.",
      ementaOficial:"O projeto regulamenta o uso de IA no país e cria um sistema nacional para fiscalizar. Já foi aprovado no Senado em 2024. Na Câmara, a urgência foi aprovada em 16/12/2026 por 298 votos a 154, mas a votação do texto foi adiada para fevereiro de 2027.",
      rotulo:"Resumo em linguagem simples a partir da ementa oficial" },
    texto:"O projeto regulamenta o uso de IA no país e cria um sistema nacional para fiscalizar. Já foi aprovado no Senado em 2024. Na Câmara, a urgência foi aprovada em 16/12/2026 por 298 votos a 154, mas a votação do texto foi adiada para fevereiro de 2027. Dá tempo de o povo votar antes.",
    fonte:"Câmara dos Deputados — pauta e resultado do Plenário de 16 e 21/12/2026",
    fonteUrl:"https://dadosabertos.camara.leg.br", fonteData:"24/12/2026",
    votos:0, favor:0, real:true },
  { id:"reparo", nivel:"federal", local:"Brasil", tema:"Consumidor",
    situacao:"encerrada", encerradaEm:"21/12/2026",
    resultadoOficial:"Aprovado pela Câmara dos Deputados em 21/12/2026 e enviado à sanção do presidente. A multa máxima para quem desrespeitar caiu de R$ 50 milhões para R$ 50 mil.",
    esfera:"MEU PAÍS · PL 805/2024", prazo:"Aprovado em 21/12/2026",
    titulo:"Proibir produto feito para quebrar cedo (obsolescência programada)?",
    codigoOficial:"PL nº 805/2024",
    explicacao:{ tituloComum:"Proibir produto feito para quebrar cedo (obsolescência programada)?",
      codigoOficial:"PL nº 805/2024", tipoComum:"Projeto de lei",
      oQueE:"É um projeto de lei que cria o direito ao conserto: fabricante não pode reduzir de propósito a vida útil do produto.",
      comoImpacta:"Pela pauta oficial coletada, afeta consumidores e fabricantes. A multa máxima para quem desrespeitar caiu de R$ 50 milhões para R$ 50 mil no texto aprovado.",
      autor:"Autor não informado na fonte coletada.",
      situacao:"Aprovado pela Câmara dos Deputados em 21/12/2026.",
      proximoPasso:"Texto enviado à sanção do presidente.",
      ementaOficial:"O projeto cria o direito ao conserto: fabricante não pode reduzir de propósito a vida útil do produto. A Câmara aprovou em 21/12/2026 e o texto foi à sanção do presidente. A multa máxima para quem desrespeitar caiu de R$ 50 milhões para R$ 50 mil.",
      rotulo:"Resumo em linguagem simples a partir da ementa oficial" },
    texto:"O projeto cria o direito ao conserto: fabricante não pode reduzir de propósito a vida útil do produto. A Câmara aprovou em 21/12/2026 e o texto foi à sanção do presidente. A multa máxima para quem desrespeitar caiu de R$ 50 milhões para R$ 50 mil.",
    fonte:"Câmara dos Deputados — pauta e resultado do Plenário de 21/12/2026",
    fonteUrl:"https://dadosabertos.camara.leg.br", fonteData:"24/12/2026",
    votos:0, favor:0, real:true }
];

/* As três esferas, ativas. Estado/cidade NÃO são fixos aqui: o local,
   a fonte e os textos saem da região da pessoa via esferaInfo() (ver
   "região cadastrada" abaixo). CIDADES_CONHECIDAS guarda só as câmaras
   com fonte oficial conhecida — nunca é padrão de tela. */
const ESTADOS = { AC:"Acre", AL:"Alagoas", AP:"Amapá", AM:"Amazonas",
  BA:"Bahia", CE:"Ceará", DF:"Distrito Federal", ES:"Espírito Santo",
  GO:"Goiás", MA:"Maranhão", MT:"Mato Grosso", MS:"Mato Grosso do Sul",
  MG:"Minas Gerais", PA:"Pará", PB:"Paraíba", PR:"Paraná", PE:"Pernambuco",
  PI:"Piauí", RJ:"Rio de Janeiro", RN:"Rio Grande do Norte",
  RS:"Rio Grande do Sul", RO:"Rondônia", RR:"Roraima", SC:"Santa Catarina",
  SP:"São Paulo", SE:"Sergipe", TO:"Tocantins" };
/* Site oficial da assembleia de cada UF (p/ o vazio honesto apontar a
   esfera da pessoa). PR usa a página de dados abertos já conhecida. */
const ASSEMBLEIAS = { AC:"https://www.al.ac.leg.br", AL:"https://www.al.al.leg.br",
  AP:"https://www.al.ap.leg.br", AM:"https://www.aleam.am.leg.br",
  BA:"https://www.alba.ba.gov.br", CE:"https://www.al.ce.gov.br",
  DF:"https://www.cl.df.gov.br", ES:"https://www.al.es.leg.br",
  GO:"https://www.al.go.leg.br", MA:"https://www.al.ma.leg.br",
  MT:"https://www.al.mt.gov.br", MS:"https://www.al.ms.gov.br",
  MG:"https://www.almg.gov.br", PA:"https://www.alepa.pa.gov.br",
  PB:"https://www.al.pb.leg.br",
  PR:"https://transparencia.assembleia.pr.leg.br/servicos/dados-abertos",
  PE:"https://www.alepe.pe.gov.br", PI:"https://www.al.pi.leg.br",
  RJ:"https://www.alerj.rj.gov.br", RN:"https://www.al.rn.leg.br",
  RS:"https://www.al.rs.gov.br", RO:"https://www.al.ro.leg.br",
  RR:"https://www.al.rr.leg.br", SC:"https://www.alesc.sc.gov.br",
  SP:"https://www.al.sp.gov.br", SE:"https://www.al.se.leg.br",
  TO:"https://www.al.to.leg.br" };
const CIDADES_CONHECIDAS = [
  { local:"Maringá", uf:"PR", fonteNome:"Câmara Municipal de Maringá — SAPL (matérias e vereadores)",
    fonteUrl:"https://sapl.cmm.pr.gov.br",
    coleta:"o robô coleta do SAPL da Câmara de Maringá" },
  { local:"Paiçandu", uf:"PR", fonteNome:"Câmara Municipal de Paiçandu — site oficial",
    fonteUrl:"https://cmpaicandu.pr.gov.br",
    coleta:"a Câmara de Paiçandu ainda não publica dado aberto coletável (pesquisado em 28/12/2026)" }
];
const ESFERAS = [
  { nivel:"federal", rotulo:"Meu país", local:"Brasil",
    quem:"Presidente, deputados federais e senadores",
    decide:"leis do país, orçamento, INSS e imposto de renda.",
    fonteNome:"Câmara dos Deputados — dados abertos",
    fonteUrl:"https://dadosabertos.camara.leg.br" },
  { nivel:"estadual", rotulo:"Meu estado",
    quem:"Governador e deputados estaduais",
    decide:"polícia, hospital estadual, ensino médio e leis do estado." },
  { nivel:"municipal", rotulo:"Minha cidade",
    quem:"Prefeito e vereadores",
    decide:"saúde, escola municipal, rua, lixo e leis da cidade." }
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

/* Bancada do Paraná eleita em 2026 (só p/ quem é do PR). Votos: totalização do TSE.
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

/* Amostra fixa de emendas removida na reorganização (29/12/2026):
   "Para onde foi o dinheiro da emenda" usa emenda real da base
   coletada (maioresEmendas/autor), nunca exemplo digitado no código. */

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
/* regiaoDefinida distingue região que a pessoa informou da ausência
   dela (visitante/conta antiga): sem região definida, a tela mostra o
   convite para cadastrar a região — nenhuma cidade fixa de amostra.
   regiaoBannerDispensado grava a dispensa do pedido de região. */
const padrao = { entrou:false, celularOk:false, emailOk:false,
                 votos:{}, comprovantes:{}, seguidos:{}, ultimaValidacao:null,
                 regiao:{ uf:"", municipio:"" }, regiaoDefinida:false,
                 regiaoBannerDispensado:false };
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
/* Estado da conexão p/ rótulo: "verificando" até /api/saude responder
   — nunca afirmar "fora do ar" antes de conferir (29/12/2026 o
   rodapé dizia fora do ar com a API respondendo). */
let CONEXAO = "verificando";   // verificando | online | offline
function textoConexao(){
  return CONEXAO === "online" ? "Servidor conectado."
    : CONEXAO === "offline"
      ? "Servidor fora do ar: leitura liberada, cadastro e voto indisponíveis."
      : "Verificando conexão com o servidor…";
}
let conta = null;          // {email, celularMascarado, emailOk, celularOk, podeVotar, uf, municipio}
let placares = {};         // pautaId -> {favor, contra, total}
let pautasOnline = null;   // pautas vindas de /api/pautas (null = ainda não buscou)
let pautasServidor = { pagina:0, temMais:false, total:null };
let meusVotosServidor = null; // pautas votadas da conta (sem a escolha)
let votosPoliticos = { estadual:undefined, municipal:undefined };
let mostrarTodosPoliticos = false;
let votacaoDetalhe = null;    // {esfera, id} da lista nominal aberta

async function api(caminho, metodo, corpo){
  const r = await fetch(caminho, {
    method: metodo || "GET",
    credentials: "same-origin",
    headers: {"Content-Type":"application/json"},
    body: corpo ? JSON.stringify(corpo) : undefined
  });
  let dados = {};
  try{ dados = await r.json(); }catch(e){}
  /* Resposta do servidor (mesmo erro de regra, ex. 401) prova que ele
     está no ar: o rótulo nunca fica "fora do ar" com dado chegando. */
  if(CONEXAO !== "online"){ ONLINE = true; CONEXAO = "online"; }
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
    if(conta.uf && conta.municipio){
      S.regiao = { uf: conta.uf, municipio: conta.municipio };
      S.regiaoDefinida = true;
    }
    salvar();
  }
  return conta;
}
async function carregarConta(){
  if(!ONLINE) return;
  try{ aplicarConta(await api("/api/eu")); }
  catch(e){ conta = null; /* 401 = sem sessão; não é erro para a pessoa */ }
}
/* Pauta que vem do servidor: nivel/local estruturados quando o worker
   os devolve; senão o nível sai da esfera (canônica ou selo antigo) e o
   local sai de uf/municipio DA PAUTA. Pauta estadual de SP é São Paulo,
   nunca "Paraná" por padrão; pauta municipal sem cidade conhecida fica
   sem local presumido. */
function nivelLocalDaPauta(p){
  const uf = (p.uf || "").toUpperCase();
  const municipio = p.municipio || "";
  let nivel = ["federal","estadual","municipal"].includes(p.nivel) ? p.nivel : null;
  if(!nivel){
    const texto = String(p.esfera || "").toUpperCase();
    if(["federal","estadual","municipal"].includes(texto.toLowerCase()))
      nivel = texto.toLowerCase();
    else if(texto.includes("MINHA CIDADE") || texto.includes("MUNICIPAL") ||
            texto.includes("MARINGÁ") || texto.includes("PAIÇANDU") ||
            texto.includes("MARINGA") || texto.includes("PAICANDU"))
      nivel = "municipal";
    else if(texto.includes("MEU ESTADO") || texto.includes("ESTADUAL") ||
            texto.includes("PARANÁ") || texto.includes("ALEP"))
      nivel = "estadual";
    else nivel = "federal";
  }
  const local = p.local ||
    (nivel === "municipal" ? (municipio ||
       (/PAIÇANDU|PAICANDU/i.test(p.esfera || "") ? "Paiçandu" :
        /MARINGÁ|MARINGA/i.test(p.esfera || "") ? "Maringá" : ""))
     : nivel === "estadual" ? (ESTADOS[uf] ||
       (/PARANÁ|ALEP/i.test(p.esfera || "") ? "Paraná" : uf || ""))
     : "Brasil");
  return { nivel, local,
           uf: uf || (nivel === "estadual" && local === "Paraná" ? "PR" :
                      nivel === "municipal" && ["Maringá","Paiçandu"].includes(local) ? "PR" : ""),
           municipio: municipio || (nivel === "municipal" ? local : "") };
}
function situacaoDaPauta(p){
  const t = String(p.situacao || p.status || p.estado || "").toLowerCase();
  if(/encerr|aprovad|rejeitad|sancionad|arquivad|conclu/.test(t)) return "encerrada";
  return "aberta";
}
const MARCADOR_EXPLICACAO = "EDP_EXPLICACAO_V1:";
function separarExplicacaoTexto(textoBruto){
  const texto = String(textoBruto || "");
  if(!texto.startsWith(MARCADOR_EXPLICACAO))
    return { texto, explicacao:null };
  try{
    const explicacao = JSON.parse(texto.slice(MARCADOR_EXPLICACAO.length));
    if(explicacao && typeof explicacao === "object")
      return { texto:String(explicacao.ementaOficial || ""), explicacao };
  }catch(e){}
  return { texto, explicacao:null };
}
function normalizarPautaOnline(p){
  const { nivel, local, uf, municipio } = nivelLocalDaPauta(p);
  const sep = separarExplicacaoTexto(p.texto || p.resumo || "");
  const explicacao = p.explicacao || sep.explicacao || null;
  return { id:p.id, nivel, local,
    esfera:p.esfera || esferaInfo(nivel).rotulo.toUpperCase(),
    prazo:p.prazo || "", titulo:p.titulo || "", texto:sep.texto,
    explicacao,
    codigoOficial:p.codigo_oficial || p.codigoOficial ||
      (explicacao && explicacao.codigoOficial) || "",
    tema:p.tema || p.categoria || "",
    situacao:situacaoDaPauta(p),
    situacaoOficial:p.situacao || "",
    resultadoOficial:p.resultado_oficial || p.resultado || "",
    prevista:p.data_prevista || p.prevista || p.data_votacao || p.votacao_prevista || "",
    previstaRotulo:p.prevista_rotulo || "",
    autor:p.autor || p.politico || p.parlamentar ||
      (explicacao && explicacao.autor) || "",
    uf, municipio,
    idOficial:p.id_oficial || p.idOficial || "",
    jaVotei:!!(p.ja_votei ?? p.jaVotei),
    participacaoEm:p.participacao_em || p.participacaoEm || "",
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
  const fontes = [...(pautasOnline || []),
                  ...((meusVotosServidor && meusVotosServidor.pautas) || [])];
  for(const p of fontes){
    const embutida = porId.get(p.id);
    porId.set(p.id, embutida
      ? Object.assign({}, embutida, p, {
          nivel:embutida.nivel, local:embutida.local,
          situacao:p.situacao || embutida.situacao,
          tema:p.tema || embutida.tema,
          fonte:p.fonte || embutida.fonte,
          fonteUrl:p.fonteUrl || embutida.fonteUrl,
          fonteData:p.fonteData || embutida.fonteData,
          explicacao:p.explicacao || embutida.explicacao || null,
          codigoOficial:p.codigoOficial || embutida.codigoOficial || "",
          jaVotei:!!(p.jaVotei || embutida.jaVotei),
          participacaoEm:p.participacaoEm || embutida.participacaoEm || "",
          resultadoOficial:p.resultadoOficial || embutida.resultadoOficial || "" })
      : p);
  }
  return [...porId.values()];
}
/* Pautas de uma esfera, já filtradas pelo lugar pedido:
   estadual -> só a UF pedida; municipal -> só a cidade+UF pedidas
   (comparação sem acento/caixa). Sem lugar, todas da esfera. */
function pautasDaEsfera(nivel, lugar){
  return ordenarPautas(todasPautas().filter(p => p.nivel === nivel &&
    p.situacao !== "encerrada" &&
    (!lugar || (nivel === "estadual"
      ? (p.uf ? p.uf === lugar.uf : normTxt(p.local) === normTxt(ESTADOS[lugar.uf] || ""))
      : nivel === "municipal"
        ? normTxt(p.municipio || p.local) === normTxt(lugar.municipio) &&
          (!p.uf || !lugar.uf || p.uf === lugar.uf)
        : true))));
}
/* /api/pautas: paginação do worker é limit/offset. A região NÃO vai
   como filtro duro na busca geral (isso esconderia as pautas federais,
   que não têm UF); quem chama pede escopos explícitos (esfera/uf) e o
   filtro pré-aplicado da tela é editável aqui no app. Município não
   vai ao servidor: a comparação sem acento é feita aqui. */
async function buscarPautasServidor(opcoes){
  if(!ONLINE) return false;
  const o = Object.assign({ pagina:1, limite:50, busca:"", esfera:"",
                            situacao:"", uf:"", municipio:"", acrescentar:false }, opcoes || {});
  const q = new URLSearchParams();
  q.set("limit", o.limite); q.set("offset", (o.pagina - 1) * o.limite);
  if(o.busca) q.set("busca", o.busca);
  if(o.esfera && o.esfera !== "todas") q.set("esfera", o.esfera);
  if(o.situacao && o.situacao !== "todas") q.set("situacao", o.situacao);
  if(o.uf) q.set("uf", o.uf);
  if(o.municipio) q.set("municipio", o.municipio);
  try{
    const resp = await api("/api/pautas?" + q.toString());
    const lista = Array.isArray(resp) ? resp
      : (resp.pautas || resp.dados || resp.itens || []);
    if(!Array.isArray(lista)) return false;
    const novas = lista.map(normalizarPautaOnline);
    if(o.acrescentar || o.busca || o.esfera || o.situacao || o.uf || o.municipio){
      /* busca de escopo soma ao que já temos, sem apagar o resto */
      const ids = new Set((pautasOnline || []).map(p => p.id));
      pautasOnline = (pautasOnline || []).concat(novas.filter(p => !ids.has(p.id)));
    } else {
      pautasOnline = novas;
    }
    for(const p of lista) if(p.placar) placares[p.id] = p.placar;
    const total = (resp && (resp.total ?? resp.total_itens)) ?? null;
    if(!o.esfera && !o.uf && !o.busca) pautasServidor = {
      pagina: o.pagina, total,
      temMais: !!(resp && (resp.tem_mais ?? resp.temMais ??
        (total !== null && o.pagina * o.limite < total))) };
    return true;
  }catch(e){ return false; }
}
/* Carrega a página geral + os escopos da região efetiva (estadual e
   municipal da UF dela), p/ a região dela não ficar
   fora da primeira página nacional. */
async function carregarPautasOnline(){
  /* Escopos em paralelo: abertura não espera fila sequencial. */
  const r = regiaoEfetiva();
  await Promise.all([
    buscarPautasServidor({ pagina:1 }),
    buscarPautasServidor({ pagina:1, esfera:"estadual", uf:r.uf }),
    buscarPautasServidor({ pagina:1, esfera:"municipal", uf:r.uf, municipio:r.municipio }),
    buscarPautasServidor({ pagina:1, esfera:"municipal", uf:r.uf })
  ]);
}
/* Placares vêm junto de /api/pautas e /api/meus-votos (campo placar).
   A fila antiga de 1 requisição por pauta (100+ na abertura) saiu na
   reorganização. Só a pauta aberta sem placar busca o dela, uma vez. */
async function carregarPlacarDaPauta(id){
  if(!ONLINE || placares[id]) return;
  try{ placares[id] = await api("/api/pautas/" + encodeURIComponent(id) + "/placar"); }catch(e){}
}
/* Pautas votadas da conta: o servidor devolve participação + pauta
   + placar, SEM a escolha (voto secreto). É isto que faz o voto
   municipal/estadual aparecer no Espelho mesmo fora da primeira
   página de pautas. */
async function carregarMeusVotos(){
  if(!ONLINE || !conta){ meusVotosServidor = null; return false; }
  try{
    const resp = await api("/api/meus-votos");
    const lista = Array.isArray(resp.pautas) ? resp.pautas : [];
    meusVotosServidor = { pautas:lista.map(normalizarPautaOnline),
                          porEsfera:resp.por_esfera || null,
                          total:resp.total ?? lista.length };
    for(const p of lista) if(p.placar) placares[p.id] = p.placar;
    return true;
  }catch(e){ meusVotosServidor = null; return false; }
}
/* Votos nominais estadual/municipal da região cadastrada. O worker
   só devolve bloco da região pedida; aqui a região confere de novo
   antes de mostrar — dado de outro lugar nunca vira "seu". */
async function carregarVotosPoliticos(esfera){
  const r = regiaoEfetiva();
  if(!ONLINE || r.semRegiao || !["estadual","municipal"].includes(esfera)){
    votosPoliticos[esfera] = null; return false;
  }
  const q = new URLSearchParams({ esfera, uf:r.uf });
  if(esfera === "municipal") q.set("municipio", r.municipio);
  try{
    const resp = await api("/api/votos-politicos?" + q.toString());
    const bloco = resp.bloco || null;
    const confere = bloco && bloco.esfera === esfera &&
      String(bloco.uf || "").toUpperCase() === r.uf &&
      (esfera === "estadual" ||
       normTxt(bloco.municipio) === normTxt(r.municipio));
    votosPoliticos[esfera] = confere ? bloco : null;
    return !!confere;
  }catch(e){ votosPoliticos[esfera] = null; return false; }
}
async function carregarVotosPoliticosRegiao(){
  await Promise.all([carregarVotosPoliticos("estadual"),
                     carregarVotosPoliticos("municipal")]);
}
const TEXTO_GUARDADO = "Guardamos só e-mail, celular, região e o CPF como hash.";
/* Sem faixa permanente no topo (reorganização 29/12/2026): o estado
   da conexão e o que guardamos viram linha no rodapé legal. */
function pintarBanner(){ /* mantido p/ chamadas antigas; sem faixa */ }
async function detectarBackend(){
  if(!location.protocol.startsWith("http")){
    CONEXAO = "offline"; pintarBanner(); return; // arquivo isolado
  }
  /* Duas tentativas com folga: servidor frio/lento não vira "fora do
     ar" para sempre. Assim que a saúde responde, redesenha já — o
     rótulo não espera conta/pautas/votos carregarem. */
  for(let tentativa = 0; tentativa < 2 && !ONLINE; tentativa++){
    try{
      const ctrl = new AbortController();
      const t = setTimeout(()=>ctrl.abort(), 6000);
      const r = await fetch("/api/saude", {signal: ctrl.signal, credentials:"same-origin"});
      clearTimeout(t);
      if(r.ok){ ONLINE = true; }
    }catch(e){ /* tenta de novo antes de declarar fora do ar */ }
    if(!ONLINE && tentativa === 0)
      await new Promise(res => setTimeout(res, 800));
  }
  CONEXAO = ONLINE ? "online" : "offline";
  pintarBanner();
  redesenharAtual();
  if(ONLINE){
    /* Conta primeiro (região manda nos escopos); o resto em paralelo. */
    await carregarConta();
    await Promise.all([carregarPautasOnline(), carregarMeusVotos(),
                       carregarVotosPoliticosRegiao()]);
  }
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
function iniciaisNome(nome){
  const partes = String(nome || "").trim().split(/\s+/)
    .filter(x => x.length > 2 || /^[A-ZÀ-Ý]$/.test(x));
  const letras = (partes[0]?.[0] || "") +
    (partes.length > 1 ? partes[partes.length - 1][0] : "");
  return (letras || "?").toUpperCase();
}
const avatarHTML = (nome, grande) =>
  `<span class="avatar${grande ? " avatar-grande" : ""}" aria-hidden="true">${esc(iniciaisNome(nome))}</span>`;

/* ---------- navegação com rota (reorganização 29/12/2026) ----------
   A tela atual vive no endereço (#/votar, #/pauta/<id>,
   #/politico/estadual:<id>...): recarregar mantém a tela, voltar/
   avançar do navegador funcionam e a rolagem de cada rota é
   preservada ao voltar ou filtrar. Resposta atrasada nunca
   sequestra a navegação: quem carrega confere aindaNaTela() antes
   de redesenhar. Quatro destinos: Votar, Políticos, Dinheiro,
   Meu voto. Conta/região é a engrenagem; Canais oficiais mora no
   rodapé. Rotas antigas (inicio/estado/cidade/espelho) viram
   apelido para o destino novo, sem tela empilhada. */
const DESTINOS = ["votar", "politicos", "dinheiro", "meuvoto"];
const ROTA_DA_TELA = { votar:"votar", politicos:"politicos",
  dinheiro:"dinheiro", meuvoto:"meuvoto", abertura:"abertura",
  verificar:"conta", denunciar:"canais", denunciaPasso:"canal",
  quemfaz:"quem-faz", cargos:"cargos", reclamo:"reclamo",
  observatorio:"observatorio", emendas:"emendas",
  emendaDetalhe:"emenda", autorEmenda:"autor",
  fichaPolitico:"politico", votosNominais:"votos-nominais",
  votosPoliticosDetalhe:"votacao", sobre:"sobre",
  privacidade:"privacidade", termos:"termos", metodologia:"metodologia" };
const TELA_DA_ROTA = Object.fromEntries(
  Object.entries(ROTA_DA_TELA).map(([tela, rota]) => [rota, tela]));
let rotaAtual = { tela:null, arg:null, hash:"" };
let rolagemPorRota = {};
let pilha = [];   // compatibilidade: último item = rota atual
function normalizarDestino(tela, arg){
  if(tela === "inicio") return ["votar", null];
  if(tela === "estado"){ filtroEsfera = "estadual";
    filtroPautas.esfera = "estadual"; return ["votar", null]; }
  if(tela === "cidade"){ filtroEsfera = "municipal";
    filtroPautas.esfera = "municipal"; return ["votar", null]; }
  if(tela === "espelho") return ["meuvoto", null];
  if(tela === "ficha") return ["fichaPolitico", "federal:" + arg];
  if(tela === "pauta") return ["votar", arg];
  return [tela, arg];
}
function hashDaRota(tela, arg){
  if(tela === "votar" && arg) return "#/pauta/" + encodeURIComponent(arg);
  const rota = ROTA_DA_TELA[tela] || tela;
  return "#/" + rota + (arg != null && arg !== ""
    ? "/" + encodeURIComponent(arg) : "");
}
function rotaDoHash(hash){
  const partes = String(hash || "").replace(/^#\/?/, "").split("/")
    .filter(Boolean).map(x => { try{ return decodeURIComponent(x); }
                               catch(e){ return x; } });
  if(!partes.length) return null;
  if(partes[0] === "pauta" && partes[1])
    return { tela:"votar", arg:partes[1] };
  const apelidos = { inicio:["votar", null],
    estado:["votar", null], cidade:["votar", null],
    espelho:["meuvoto", null] };
  if(apelidos[partes[0]]){
    if(partes[0] === "estado"){ filtroEsfera = "estadual";
      filtroPautas.esfera = "estadual"; }
    if(partes[0] === "cidade"){ filtroEsfera = "municipal";
      filtroPautas.esfera = "municipal"; }
    return { tela:apelidos[partes[0]][0], arg:null };
  }
  const tela = TELA_DA_ROTA[partes[0]];
  if(!tela) return null;
  return { tela, arg:partes.length > 1 ? partes.slice(1).join("/") : null };
}
function destinoDaTela(tela){
  if(DESTINOS.includes(tela)) return tela;
  if(["fichaPolitico", "votosNominais", "votosPoliticosDetalhe"]
      .includes(tela)) return "politicos";
  if(["observatorio", "emendas", "emendaDetalhe", "autorEmenda"]
      .includes(tela)) return "dinheiro";
  return null;
}
function aindaNaTela(tela, arg){
  return rotaAtual.tela === tela &&
    (arg === undefined || String(rotaAtual.arg ?? "") === String(arg ?? ""));
}
function guardarRolagem(){
  if(rotaAtual.hash)
    rolagemPorRota[rotaAtual.hash] =
      (view && view.scrollTop) || window.scrollY || 0;
}
function renderizar(tela, arg, manterRolagem){
  [tela, arg] = normalizarDestino(tela, arg);
  if(!TELAS[tela]){ tela = "votar"; arg = null; }
  const hash = hashDaRota(tela, arg);
  rotaAtual = { tela, arg, hash };
  pilha = [{ tela, arg }];
  if(tela === "votar") pautaDetalhe = arg || null;
  TELAS[tela](arg);
  const destino = destinoDaTela(tela);
  document.querySelectorAll("#tabbar button").forEach(b => {
    const ativa = b.dataset.tab === destino;
    b.classList.toggle("on", ativa);
    if(ativa) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  backBtn.hidden = DESTINOS.includes(tela) || tela === "abertura";
  const rolagem = manterRolagem ? (rolagemPorRota[hash] || 0) : 0;
  if(view) view.scrollTop = rolagem;
  if(window.scrollTo) window.scrollTo(0, rolagem);
  const chipOn = view.querySelector ? view.querySelector(".chips .chip.on") : null;
  if(chipOn && chipOn.parentElement)
    chipOn.parentElement.scrollLeft =
      Math.max(0, chipOn.offsetLeft - 16);
}
function ir(tela, arg, empilhar){
  [tela, arg] = normalizarDestino(tela, arg);
  guardarRolagem();
  const hash = hashDaRota(tela, arg);
  const temHash = typeof location !== "undefined" && "hash" in location;
  if(empilhar === false){
    /* Redesenho da mesma tela (filtro/carga): troca o endereço sem
       criar entrada no histórico e preserva a rolagem. */
    if(temHash && location.hash !== hash &&
       typeof history !== "undefined" && history.replaceState)
      history.replaceState(null, "", hash);
    renderizar(tela, arg, true);
    return;
  }
  if(temHash && location.hash !== hash) location.hash = hash;
  renderizar(tela, arg, false);   // já desenha; hashchange igual é ignorado
}
function redesenharAtual(){
  if(!rotaAtual.tela) return;
  guardarRolagem();   // filtro/carga redesenha sem jogar pro topo
  renderizar(rotaAtual.tela, rotaAtual.arg, true);
}
backBtn.onclick = () => {
  guardarRolagem();
  if(typeof history !== "undefined" && history.length > 1 &&
     location.hash) history.back();
  else ir("votar");
};
document.querySelectorAll("#tabbar button").forEach(b =>
  b.onclick = () => ir(b.dataset.tab));
const contaBtn = document.querySelector("#contaBtn");
if(contaBtn) contaBtn.onclick = () => ir("verificar");
if(typeof window !== "undefined" && window.addEventListener)
  window.addEventListener("hashchange", () => {
    if(location.hash === rotaAtual.hash) return;  // ir() já desenhou
    const rota = rotaDoHash(location.hash);
    if(!rota) return;
    guardarRolagem();
    renderizar(rota.tela, rota.arg, true);
  });

const EMAIL_CORRECAO = "exercitodopovobr@gmail.com";
const VERSAO_LEGAL = "Versão 0.1 — 28/12/2026 · em revisão jurídica";
function naoPartidoHTML(){
  return `<div class="note compacta"><b>Não é partido, não pede dinheiro e não convoca ato.</b>
    <span class="small">Erro? <a href="mailto:${EMAIL_CORRECAO}">${EMAIL_CORRECAO}</a></span></div>`;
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
const AVISO_PLACAR = "<b>Não é pesquisa representativa</b>: participação voluntária de contas verificadas.";
/* Abaixo de 50 votos verificados: só a contagem absoluta, sem %,
   sem barra e sem dizer quem está na frente. */
function placarHTML(id, congelado){
  const pl = placares[id];
  const total = pl ? (pl.total || 0) : 0;
  if(!ONLINE || !pl || total < MIN_PLACAR){
    return `<div class="note compacta" style="margin-bottom:0"><b>Placar do povo${congelado ? " (congelado)" : ""}:</b>
      ${total.toLocaleString("pt-BR")} voto(s) verificado(s) — <b>ainda não há placar</b>
      (mínimo ${MIN_PLACAR}). <span class="small">${AVISO_PLACAR}</span></div>`;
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
/* ---------- região cadastrada (sem amostra fixa) ----------
   regiaoCadastrada: o que a pessoa informou (conta manda; aparelho é
   reserva). Sem região completa, regiaoEfetiva devolve semRegiao e a
   tela mostra o convite para cadastrar — nunca uma cidade de amostra. */
const normTxt = t => String(t || "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const nomeEstado = uf => ESTADOS[uf] || uf || "";
function regiaoCadastrada(){
  if(conta && conta.uf && conta.municipio)
    return { uf:conta.uf, municipio:conta.municipio, definida:true, amostra:false };
  if(S.regiaoDefinida && S.regiao.uf && S.regiao.municipio)
    return { uf:S.regiao.uf, municipio:S.regiao.municipio, definida:true, amostra:false };
  /* aparelho antigo com cidade salva antes da flag: cidade preenchida
     só existia se a pessoa salvou — conta como definida. */
  if(S.regiao.uf && S.regiao.municipio)
    return { uf:S.regiao.uf, municipio:S.regiao.municipio, definida:true, amostra:false };
  return null;
}
function regiaoEfetiva(){
  return regiaoCadastrada() ||
    { uf:"", municipio:"", definida:false, amostra:false, semRegiao:true };
}
/* Convite p/ quem ainda não cadastrou região (visitante ou conta
   antiga): nenhuma cidade aparece como se fosse dela. */
function conviteRegiaoHTML(){
  if(!regiaoEfetiva().semRegiao || S.regiaoBannerDispensado) return "";
  return `<div class="note compacta"><b>Qual é a sua região?</b>
    Informe estado e cidade para ver suas pautas, seus políticos e os
    gastos da sua prefeitura.
    <div class="acoes-linha">
      <button class="btn" onclick="ir('verificar')">Informar minha região</button>
    </div></div>`;
}
const contaSemRegiao = () => !!(conta && !(conta.uf && conta.municipio));
/* Pedido único e dispensável p/ conta antiga sem região: não trava o
   uso, e a dispensa fica gravada neste aparelho. */
function bannerRegiaoHTML(){
  if(!contaSemRegiao() || S.regiaoBannerDispensado) return "";
  const local = regiaoCadastrada();
  return `<div class="note compacta"><b>Qual é a sua região?</b>
    ${local ? `Neste aparelho: <b>${esc(local.municipio)}/${esc(local.uf)}</b>.` : ""}
    Informe estado e cidade para ver suas pautas, seus políticos e os
    gastos da sua prefeitura.
    <div class="acoes-linha">
      <button class="btn" onclick="ir('verificar')">Informar minha região</button>
      <button class="btn ghost" onclick="dispensarBannerRegiao()">Agora não</button>
    </div></div>`;
}
function dispensarBannerRegiao(){
  S.regiaoBannerDispensado = true; salvar();
  redesenharAtual();
}
/* Fonte oficial da esfera de um lugar (da pessoa ou da própria
   pauta): assembleia da UF / câmara conhecida; sem fonte
   conhecida, link genérico oficial, dito como genérico. */
function fonteEsfera(nivel, lugar){
  const uf = (lugar && lugar.uf) || "";
  const municipio = (lugar && lugar.municipio) || "";
  if(nivel === "estadual"){
    if(uf === "PR") return { fonteNome:"Assembleia Legislativa do Paraná (ALEP) — dados abertos",
      fonteUrl:ASSEMBLEIAS.PR };
    if(ASSEMBLEIAS[uf]) return {
      fonteNome:`Assembleia Legislativa de ${nomeEstado(uf)} — site oficial`,
      fonteUrl:ASSEMBLEIAS[uf] };
    return { fonteNome:"Portal oficial do governo brasileiro (gov.br)",
      fonteUrl:"https://www.gov.br" };
  }
  if(nivel === "municipal"){
    const conhecida = CIDADES_CONHECIDAS.find(c =>
      normTxt(c.local) === normTxt(municipio) && (!uf || c.uf === uf));
    if(conhecida) return { fonteNome:conhecida.fonteNome, fonteUrl:conhecida.fonteUrl,
                            coleta:conhecida.coleta };
    return { fonteNome:"Portal oficial do governo brasileiro (gov.br) — procure o site oficial da Câmara da sua cidade",
      fonteUrl:"https://www.gov.br" };
  }
  return { fonteNome:"Câmara dos Deputados — dados abertos",
    fonteUrl:"https://dadosabertos.camara.leg.br" };
}
/* Info da esfera já localizada: sem `lugar`, usa a região efetiva da
   pessoa (vazia p/ quem não cadastrou — a tela convida a cadastrar). */
function esferaInfo(nivel, lugar){
  const base = ESFERAS.find(e => e.nivel === nivel) || ESFERAS[0];
  if(nivel === "federal") return Object.assign({}, base, fonteEsfera(nivel));
  const r = lugar || regiaoEfetiva();
  const local = nivel === "estadual" ? nomeEstado(r.uf) : (r.municipio || "");
  return Object.assign({}, base, fonteEsfera(nivel, r),
    { local, uf:r.uf || "", municipio:r.municipio || "" });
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
/* Relevância visual (reorganização 29/12/2026): pauta que muda
   regra para a população pesa mais que requerimento burocrático.
   0 = projeto/emenda constitucional/medida provisória;
   1 = projeto complementar/decreto; 2 = resolução/mensagem/veto;
   3 = requerimento, parecer, indicação, moção (trâmite interno). */
function relevanciaPauta(p){
  const tipo = (typeof tipoNumeroAnoJS === "function"
    ? tipoNumeroAnoJS(p).tipo : "") || "";
  if(["PEC","PL","PLO","MPV"].includes(tipo)) return 0;
  if(["PLC","PLP","PELOM","PDL"].includes(tipo)) return 1;
  if(["PRC","PRE","MSG","VETO"].includes(tipo)) return 2;
  if(["REQ","RIC","PRL","IND","MOC"].includes(tipo)) return 3;
  return 1;
}
const ehBurocratica = p => relevanciaPauta(p) >= 3;
/* Ordem: abertas primeiro; região efetiva (cidade, depois estado)
   primeiro; relevância; votação prevista mais próxima primeiro. */
function ordenarPautas(lista){
  const r = regiaoEfetiva();
  const pesoRegiao = p =>
    (r.municipio && p.nivel === "municipal" && normTxt(p.municipio || p.local) === normTxt(r.municipio) &&
     (!p.uf || p.uf === r.uf)) ? 0 :
    (r.uf && p.nivel === "estadual" && (p.uf ? p.uf === r.uf
      : normTxt(p.local) === normTxt(nomeEstado(r.uf)))) ? 1 :
    p.nivel === "municipal" ? 2 : p.nivel === "estadual" ? 3 : 4;
  return lista.slice().sort((a,b) => {
    const enc = (a.situacao === "encerrada") - (b.situacao === "encerrada");
    if(enc) return enc;
    const reg = pesoRegiao(a) - pesoRegiao(b);
    if(reg) return reg;
    const rel = relevanciaPauta(a) - relevanciaPauta(b);
    if(rel) return rel;
    const da = dataPrevista(a), db = dataPrevista(b);
    if(da && db) return da - db;
    if(da) return -1;
    if(db) return 1;
    return 0;
  });
}
const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
function camposRegiaoHTML(prefixo){
  /* Pré-preenche só com região que a pessoa informou — nenhuma cidade
     fixa entra no cadastro como se fosse dela. */
  const r = regiaoCadastrada() || { uf:"", municipio:"" };
  return `
    <label class="field" for="${prefixo}Uf">Estado (UF) onde você mora</label>
    <select id="${prefixo}Uf" autocomplete="address-level1">
      <option value="" ${r.uf ? "" : "selected"}>Escolha seu estado</option>
      ${UFS.map(uf => `<option value="${uf}" ${uf===r.uf?"selected":""}>${uf} · ${ESTADOS[uf]}</option>`).join("")}
    </select>
    <label class="field" for="${prefixo}Municipio">Cidade onde você mora</label>
    <input type="text" id="${prefixo}Municipio"
      placeholder="Nome da sua cidade" value="${escAttr(r.municipio)}" autocomplete="address-level2">
    <p class="small muted" style="margin-top:8px">Abre pautas, políticos e observatório na sua região. Corrija quando quiser.</p>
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
    <button onclick="ir('denunciar')">Canais oficiais</button>
    <button onclick="ir('quemfaz')">Quem faz o quê</button>
    <button onclick="ir('sobre')">Sobre</button>
    <button onclick="ir('privacidade')">Privacidade</button>
    <button onclick="ir('termos')">Termos de uso</button>
    <button onclick="ir('metodologia')">Metodologia e correção</button>
  </nav>
  <p class="fonte" style="text-align:center">${textoConexao()}
    ${TEXTO_GUARDADO}</p>`;
}
function travaVoto(){
  return `<div class="note warn compacta">🔒 <b>Para votar, confirme seu e-mail.</b>
    <div class="acoes-linha"><button class="btn gold" onclick="ir('verificar')">Verificar minha conta</button></div></div>`;
}

/* ---------- seletor de esfera (país / estado / cidade, todos ativos) ---------- */
let filtroEsfera = "todas";  // abre Brasil+estado+cidade dela   // esfera aberta na tela de votar
let cidadeSel = null;           // {uf, municipio} aberto em Minha cidade (null = região efetiva)
const cidadeAberta = () => cidadeSel || regiaoEfetiva();
const escAttr = s => esc(String(s)).replace(/'/g, "&#39;");
/* Um seletor só, em uma linha rolável: país / estado / cidade.
   Sem região cadastrada, os chips são só "Meu estado"/"Minha cidade". */
function seletorEsferaHTML(acao, extra){
  const r = regiaoEfetiva();
  return `<div class="chips" role="group" aria-label="Escolher esfera">${ESFERAS.map(e => {
    const info = esferaInfo(e.nivel);
    const sufixo = e.nivel === "federal" || !info.local ? ""
      : " · " + info.local;
    return `<button class="chip ${filtroEsfera===e.nivel?"on":""}"
      aria-pressed="${filtroEsfera===e.nivel}"
      onclick="${acao}('${e.nivel}')">${e.rotulo}${esc(sufixo)}</button>`;
  }).join("")}${extra || ""}</div>`;
}
/* Troca a esfera e fica na tela de votar. */
function trocarEsferaVotar(nivel){
  filtroEsfera = nivel;
  filtroPautas.esfera = nivel;
  pautaDetalhe = null;
  ir("votar", null, false);
}
/* Esfera escolhida abre em Votar (destino único, sem tela por esfera). */
function selecionarEsfera(nivel){
  filtroEsfera = nivel;
  filtroPautas.esfera = nivel;
  pautaDetalhe = null;
  ir("votar");
}
function trocarCidade(uf, municipio){
  cidadeSel = { uf, municipio };
  ir("cidade", null, false);
}
let opcoesCidade = [];
function trocarCidadeIdx(i){
  const o = opcoesCidade[i];
  if(o) trocarCidade(o.uf, o.municipio);
}
/* Estado vazio honesto da região pedida: nenhuma pauta inventada,
   nenhuma pauta de outro lugar disfarçada — fonte oficial da esfera
   dela à mão. Sem região cadastrada, convite para cadastrar. */
function semPautaHTML(nivel, lugar){
  const r = lugar || regiaoEfetiva();
  const e = esferaInfo(nivel, r);
  const onde = nivel === "estadual" ? `de ${esc(nomeEstado(r.uf))}`
    : nivel === "municipal" ? `de ${esc(r.municipio)}/${esc(r.uf)}` : "federal";
  const conhecida = nivel === "municipal" ? fonteEsfera(nivel, r).coleta : null;
  const coleta = conhecida ? esc(conhecida)
    : nivel === "estadual" && r.uf === "PR"
      ? "o robô coleta da Assembleia Legislativa do Paraná (ALEP)"
      : nivel === "municipal"
        ? "ainda não temos fonte aberta da Câmara da sua cidade"
        : nivel === "estadual"
          ? "ainda não temos fonte aberta da Assembleia do seu estado"
          : "o robô coleta da Câmara e do Senado";
  if(r.semRegiao && nivel !== "federal") return conviteRegiaoHTML();
  return `<div class="note compacta"><b>Nenhuma pauta ${onde} aberta ainda.</b>
    Só entra pauta oficial coletada — ${coleta}.
    Fonte: <a href="${e.fonteUrl}" target="_blank" rel="noopener">${esc(e.fonteNome)} ↗</a>
    </div>`;
}
/* ---------- pauta em linguagem simples (29/12/2026) ----------
   O robô já importa título comum + explicação da ementa oficial.
   Para pauta antiga no banco (só sigla/jargão, ex.: "PRL 1 —
   Parecer exarado no RIC 3344/2026"), esta reserva monta a mesma
   explicação aqui no app, com a mesma regra: fiel à ementa, sem
   opinião, impacto só quando a ementa sustenta. */
const TIPOS_COMUNS_JS = { PL:"Projeto de lei", PLO:"Projeto de lei",
  PLC:"Projeto de lei complementar", PLP:"Projeto de lei complementar",
  PEC:"Proposta de emenda à Constituição",
  PELOM:"Proposta de emenda à Lei Orgânica do município",
  PDL:"Projeto de decreto legislativo", PRC:"Projeto de resolução",
  PRE:"Projeto de resolução", PRL:"Parecer do relator",
  RIC:"Requerimento de informações", REQ:"Requerimento",
  MPV:"Medida provisória", IND:"Indicação", MOC:"Moção",
  MSG:"Mensagem do Executivo", VETO:"Veto do prefeito" };
const O_QUE_E_TIPO_JS = {
  "Projeto de lei":"É um projeto de lei: uma proposta de regra nova ou de mudança de regra que ainda precisa ser votada.",
  "Projeto de lei complementar":"É um projeto de lei complementar: uma proposta de regra que detalha um assunto previsto na Constituição ou na Lei Orgânica e ainda precisa ser votada.",
  "Proposta de emenda à Constituição":"É uma proposta para mudar a Constituição. Não é uma lei comum e ainda precisa ser votada.",
  "Proposta de emenda à Lei Orgânica do município":"É uma proposta para mudar a Lei Orgânica, que é a regra principal do município. Ainda precisa ser votada.",
  "Projeto de decreto legislativo":"É um projeto de decreto legislativo: uma decisão da Casa sobre um assunto da competência dela, ainda em votação.",
  "Projeto de resolução":"É um projeto de resolução: uma regra ou decisão interna da Casa, ainda em votação.",
  "Parecer do relator":"É a análise escrita do relator, o parlamentar encarregado de estudar a proposta e dizer à Casa o que concluiu. O parecer não é a lei em si.",
  "Requerimento de informações":"É um pedido formal de informações a um órgão público. Não muda lei: serve para cobrar uma resposta oficial.",
  "Requerimento":"É um pedido formal feito dentro da Casa. Não é uma lei nova.",
  "Medida provisória":"É uma medida provisória do governo, que o Congresso ainda precisa analisar e votar.",
  "Indicação":"É um pedido formal à prefeitura. Indicação não cria lei nem obriga a prefeitura a fazer: ela pede que o Executivo avalie e, se decidir, execute.",
  "Moção":"É uma manifestação formal da Casa, como apoio, repúdio ou pesar. Não cria lei nem serviço.",
  "Mensagem do Executivo":"É uma proposta enviada pelo governo para a Casa analisar e votar.",
  "Veto do prefeito":"É o veto do prefeito a um texto aprovado pelos vereadores. A Câmara ainda decide se mantém ou derruba o veto." };
const limparTxtJS = t => String(t || "").replace(/\s+/g, " ").trim();
function caixaLegivelJS(texto){
  texto = limparTxtJS(texto);
  const letras = [...texto].filter(c => /[A-Za-zÀ-ÿ]/.test(c));
  if(letras.length && letras.filter(c => c === c.toUpperCase()).length /
     letras.length > 0.75)
    return texto.toLowerCase().replace(/\bn[ºo](?=\s*\d)/gi, "nº");
  return texto;
}
const maiusculaInicialJS = t => t ? t[0].toUpperCase() + t.slice(1) : t;
const minusculaInicialJS = t =>
  t && /[A-ZÀ-Ý]/.test(t[0]) && !/[A-ZÀ-Ý]/.test(t[1] || "")
    ? t[0].toLowerCase() + t.slice(1) : t;
function primeiraFraseJS(texto, limite){
  texto = limparTxtJS(texto);
  const corte = texto.search(/\.\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/);
  let frase = corte >= 0 ? texto.slice(0, corte + 1) : texto;
  if(frase.length > (limite || 320))
    frase = frase.slice(0, limite || 320).replace(/\s+\S*$/, "") + "…";
  return frase;
}
function codigoDaPauta(p){
  if(p.codigoOficial) return p.codigoOficial;
  const titulo = String(p.titulo || "");
  // Print da Sabrina: "PRL 1 — Parecer exarado no RIC 3344/2026".
  // O código da pauta é o PRL 1/2026; o RIC é a proposição citada.
  const inicial = titulo.match(
    /^(PRL|RIC|REQ|PLP|PLC|PEC|PDL|PRC|PRE|PLO|PELOM|MPV|IND|MOC|MSG|VETO|PL)\s*(?:n[ºo.]?\s*)?(\d{1,6})(?:\s*\/\s*(\d{4}))?\b/i);
  if(inicial){
    const ano = inicial[3] ||
      (titulo + " " + (p.texto || "") + " " + (p.esfera || ""))
        .match(/\b(20\d{2})\b/)?.[1];
    if(ano) return `${inicial[1].toUpperCase()} nº ${inicial[2]}/${ano}`;
  }
  const fontes = [p.esfera, p.titulo, p.idOficial, p.id];
  for(const fonte of fontes){
    const m = String(fonte || "").match(
      /\b(PRL|RIC|REQ|PLP|PLC|PEC|PDL|PRC|PRE|PLO|PELOM|MPV|IND|MOC|MSG|VETO|PL)\s*(?:n[ºo.]?\s*)?(\d{1,6})\s*\/\s*(\d{4})\b/i);
    if(m) return `${m[1].toUpperCase()} nº ${m[2]}/${m[3]}`;
  }
  return "";
}
function tipoNumeroAnoJS(p){
  const codigo = codigoDaPauta(p);
  const m = codigo.match(/^([A-Z]+) nº (\d+)\/(\d{4})$/);
  return m ? { tipo:m[1], numero:m[2], ano:m[3], codigo }
           : { tipo:"", numero:"", ano:"", codigo };
}
function assuntoEmentaJS(ementa){
  let frase = primeiraFraseJS(ementa, 420).replace(/\.$/, "");
  const padroes = [
    [/^disp[õo]e\s+sobre\s+/i, ""], [/^trata\s+d[aeo]s?\s+/i, ""],
    [/^estabelece\s+(?:normas|regras|diretrizes)\s+(?:para|sobre)\s+/i, ""],
    [/^regulamenta\s+/i, ""], [/^altera\s+(?:a|o|as|os)\s+/i, "mudar "],
    [/^modifica\s+(?:a|o|as|os)\s+/i, "mudar "],
    [/^institui\s+/i, "criar "], [/^cria\s+/i, "criar "],
    [/^autoriza\s+/i, "autorizar "], [/^pro[íi]be\s+/i, "proibir "],
    [/^obriga\s+/i, "obrigar "], [/^determina\s+/i, "determinar "],
    [/^veda\s+/i, "proibir "], [/^concede\s+/i, "conceder "],
    [/^solicita\s+/i, ""], [/^indica\s+ao\s+(?:prefeito|executivo)\s+/i, ""],
    [/^estima\s+a\s+receita\s+e\s+fixa\s+a\s+despesa\s+/i,
     "orçamento: receita e despesa "]];
  for(const [padrao, troca] of padroes){
    const novo = frase.replace(padrao, troca);
    if(novo !== frase){ frase = novo; break; }
  }
  frase = frase.replace(/,?\s*e\s+d[áa]\s+outras\s+provid[êe]ncias\b.*$/i, "");
  return caixaLegivelJS(frase);
}
function impactoJS(tipoComum, ementa){
  const texto = limparTxtJS(ementa);
  if(["Requerimento de informações", "Parecer do relator", "Moção"]
      .includes(tipoComum))
    return "Não cria obrigação direta para a população. " +
      "A ementa oficial não detalha o impacto.";
  if(!texto || texto.length < 25)
    return "A ementa oficial não detalha o impacto.";
  if(tipoComum === "Indicação"){
    const assunto = assuntoEmentaJS(texto);
    if(assunto) return "Se a prefeitura atender, o pedido é: " +
      minusculaInicialJS(primeiraFraseJS(assunto, 220)) +
      ". A indicação, sozinha, não garante a obra ou o serviço.";
    return "A ementa oficial não detalha o impacto.";
  }
  const grupos = [
    [/\bidos[oa]s?\b|terceira idade/i, "pessoas idosas"],
    [/\bcrian[çc]as?\b|adolescentes?\b/i, "crianças e adolescentes"],
    [/\bestudantes?\b|\balunos?\b/i, "estudantes"],
    [/\bprofessores?\b/i, "professores"],
    [/sa[úu]de p[úu]blica|usu[áa]rios do sus/i,
     "quem usa o serviço público de saúde"],
    [/\bmoradores?\b|\bbairro\b/i, "moradores da área citada"],
    [/\bempresas?\b|com[ée]rcio|ind[úu]stria/i, "empresas e comércio citados"],
    [/\bservidores?\b/i, "servidores públicos"],
    [/\bconsumidores?\b/i, "consumidores"],
    [/\bpropriet[áa]rios?\b|im[óo]veis?\b/i, "proprietários de imóveis"],
    [/\bcontribuintes?\b|imposto|tributo/i, "contribuintes"]];
  const acoes = [
    [/\bpro[íi]be\b|\bveda\b/i, "passaria a proibir o que a ementa descreve"],
    [/\bobrigat[óo]ri[ao]\b|\bobrig[ao]\b/i,
     "criaria uma obrigação para quem a ementa cita"],
    [/\bautoriza\b/i, "autorizaria o poder público a fazer o que a ementa descreve"],
    [/\binstitui\b|\bcria\b/i, "criaria o que a ementa descreve"],
    [/\baltera\b|\bmodifica\b/i, "mudaria a regra atual citada na ementa"],
    [/\bmulta\b|penalidade/i, "prevê multa ou sanção para quem descumprir"],
    [/\bbenef[íi]cio\b|aux[íi]lio\b|isen[çc][ãa]o|desconto/i,
     "trata de benefício, auxílio, isenção ou desconto citado na ementa"]];
  const achadosGrupos = grupos.filter(([re]) => re.test(texto)).map(([, r]) => r);
  const achadosAcoes = acoes.filter(([re]) => re.test(texto)).map(([, r]) => r);
  const valor = texto.match(/R\$\s*[\d.]+(?:,\d{2})?(?:\s*(?:mil|milhões|bilhões))?/i);
  if(!achadosGrupos.length && !achadosAcoes.length && !valor)
    return "A ementa oficial não detalha o impacto.";
  const partes = [];
  if(achadosGrupos.length)
    partes.push("Pela ementa, afeta principalmente " +
      achadosGrupos.slice(0, 3).join(", ") + ".");
  if(achadosAcoes.length)
    partes.push("Na prática, " + achadosAcoes.slice(0, 2).join("; ") + ".");
  if(valor) partes.push("Custo citado na ementa: " + valor[0] +
    " — a ementa não diz aqui quem paga ou recebe, salvo se o texto oficial completo detalhar.");
  if(/^(Projeto|Proposta)/.test(tipoComum))
    partes.push("Isso só vale se for aprovado e virar regra.");
  return partes.join(" ");
}
function explicacaoDaPauta(p){
  if(p.explicacao && p.explicacao.tituloComum){
    const e = p.explicacao;
    return { tituloComum:e.tituloComum,
      codigoOficial:e.codigoOficial || codigoDaPauta(p),
      tipoComum:e.tipoComum || "",
      oQueE:e.oQueE || "", comoImpacta:e.comoImpacta || "",
      autor:e.autor || p.autor || "Autor não informado na fonte coletada.",
      situacao:e.situacao || "", proximoPasso:e.proximoPasso || "",
      ementaOficial:e.ementaOficial || p.texto || "",
      rotulo:e.rotulo || "Resumo em linguagem simples a partir da ementa oficial" };
  }
  const { tipo, numero, ano, codigo } = tipoNumeroAnoJS(p);
  const tipoComum = TIPOS_COMUNS_JS[tipo] || "Proposta";
  const ementa = limparTxtJS(p.texto);
  const referencia = (p.titulo + " " + ementa).match(
    /\b(RIC|REQ|PLP|PLC|PEC|PDL|PRC|PL)\s*(?:n[ºo.]?\s*)?(\d{1,6})\s*\/\s*(\d{4})\b/i);
  let titulo = limparTxtJS(p.titulo);
  const tituloCodigo = /^(PRL|RIC|REQ|PLP|PLC|PEC|PDL|PRC|PRE|PLO|PELOM|MPV|IND|MOC|MSG|VETO|PL)\b/i
    .test(titulo) || /parecer exarado/i.test(titulo);
  if(tipoComum === "Parecer do relator" && referencia){
    const alvo = (TIPOS_COMUNS_JS[referencia[1].toUpperCase()] ||
      "proposição").toLowerCase();
    titulo = `Parecer do relator sobre ${alvo} nº ${referencia[2]}/${referencia[3]}`;
  } else if(tipoComum === "Requerimento de informações"){
    const assunto = assuntoEmentaJS(ementa);
    titulo = assunto.length > 12
      ? "Pedido de informações: " + minusculaInicialJS(assunto)
      : "Pedido formal de informações a órgão público";
  } else if(tituloCodigo || !titulo){
    const assunto = assuntoEmentaJS(ementa);
    if(assunto.length >= 12)
      titulo = tipoComum === "Indicação"
        ? "Pedir à prefeitura: " + minusculaInicialJS(assunto)
        : maiusculaInicialJS(assunto);
    else if(numero && ano)
      titulo = `${tipoComum} nº ${numero}/${ano} — assunto não detalhado na ementa coletada`;
    else titulo = `${tipoComum} — assunto não detalhado na ementa coletada`;
  }
  if(titulo.length > 118)
    titulo = titulo.slice(0, 118).replace(/\s+\S*$/, "") + "…";
  const definicao = O_QUE_E_TIPO_JS[tipoComum] ||
    `É uma proposição do tipo ${tipoComum.toLowerCase()}, ainda em análise na Casa.`;
  let oQueE;
  if(tipoComum === "Parecer do relator" && referencia &&
     /parecer exarado/i.test(ementa) && ementa.length < 80)
    oQueE = definicao + " A ementa coletada só diz que o parecer é " +
      "sobre um pedido de informações; ela não detalha o assunto " +
      "nem qual órgão deve responder.";
  else if(ementa)
    oQueE = definicao + " Pela ementa oficial: " +
      minusculaInicialJS(maiusculaInicialJS(
        caixaLegivelJS(primeiraFraseJS(ementa, 360))).replace(/\.$/, "")) + ".";
  else oQueE = definicao + " A ementa coletada não detalha o assunto.";
  const encerrada = p.situacao === "encerrada";
  const situacaoBruta = p.resultadoOficial || p.situacaoOficial || "";
  const situacao = situacaoBruta === "aberta"
    ? "Está aberta para votar."
    : situacaoBruta === "arquivada" ? "Arquivada."
    : situacaoBruta === "aprovada" ? "Aprovada."
    : situacaoBruta === "rejeitada" ? "Rejeitada."
    : situacaoBruta === "encerrada" ? "Encerrada na fonte oficial."
    : situacaoBruta ||
      (encerrada ? "Encerrada na fonte oficial." : "Está em tramitação.");
  const proximoPasso = encerrada
    ? "Não há próximo passo de votação informado na fonte coletada."
    : p.prevista || p.previstaRotulo
      ? previstaRotulo(p) + ". A Casa pode manter, adiar ou mudar a pauta."
      : "Próximo passo: análise e votação na Casa. A data não foi informada na fonte coletada.";
  return { tituloComum:titulo, codigoOficial:codigo, tipoComum, oQueE,
    comoImpacta:impactoJS(tipoComum, ementa),
    autor:p.autor || "Autor não informado na fonte coletada.",
    situacao, proximoPasso, ementaOficial:ementa,
    rotulo:"Resumo em linguagem simples a partir da ementa oficial" };
}
function explicacaoHTML(p, compacta){
  const e = explicacaoDaPauta(p);
  const fonte = fonteHTML(
    p.fonte || esferaInfo(p.nivel, { uf:p.uf, municipio:p.municipio || p.local }).fonteNome,
    p.fonteUrl || esferaInfo(p.nivel, { uf:p.uf, municipio:p.municipio || p.local }).fonteUrl,
    p.fonteData);
  if(compacta) return `
    <p class="muted small" style="margin:8px 0 0"><b>O que é:</b> ${esc(e.oQueE)}</p>
    <p class="muted small" style="margin:6px 0 0"><b>Como impacta você:</b> ${esc(e.comoImpacta)}</p>`;
  return `<div class="explicacao">
    <p><b>O que é</b><br>${esc(e.oQueE)}</p>
    <p><b>Como impacta você</b><br>${esc(e.comoImpacta)}</p>
    <p><b>Autor:</b> ${esc(e.autor)}<br>
      <b>Situação:</b> ${esc(e.situacao)}<br>
      <b>Próximo passo:</b> ${esc(e.proximoPasso)}</p>
    <p class="small muted">${esc(e.rotulo)}.</p>
    ${e.ementaOficial ? `<details class="ementa-oficial">
      <summary>Ementa oficial completa</summary>
      <p>${esc(e.ementaOficial)}</p></details>` : ""}
    ${fonte}
  </div>`;
}
function pautaCardHTML(x, destaque){
  const encerrada = x.situacao === "encerrada";
  const e = explicacaoDaPauta(x);
  const jaVotou = !!(S.votos[x.id] || x.jaVotei);
  const compacta = !destaque && ehBurocratica(x);
  return `<article class="card pauta-card${destaque ? " pauta-destaque" : ""}${compacta ? " pauta-compacta" : ""}">
    <div class="spread"><span class="tag">${esc(esferaInfo(x.nivel, { uf:x.uf, municipio:x.municipio || x.local }).rotulo.toUpperCase())}${x.local ? " · " + esc(x.local) : ""}</span>
      <span class="tag ${encerrada ? "alerta" : "ativo"}">${encerrada ? "ENCERRADA" : "ABERTA"}</span></div>
    <h3>${esc(e.tituloComum)}</h3>
    ${e.codigoOficial ? `<p class="codigo-oficial">${esc(e.codigoOficial)}</p>` : ""}
    <p class="muted small meta">${esc(x.local)}${x.tema ? " · " + esc(x.tema) : ""} · Autor: ${esc(e.autor)}
      · ${esc(encerrada ? (x.prazo || e.situacao || "Encerrada") : previstaRotulo(x))}
      ${jaVotou ? ` · <b class="ja-votou">você já votou</b>` : ""}</p>
    ${compacta
      ? `<p class="muted small" style="margin:6px 0 0"><b>O que é:</b> ${esc(e.oQueE)}</p>`
      : explicacaoHTML(x, true)}
    ${fonteHTML(x.fonte || esferaInfo(x.nivel, { uf:x.uf, municipio:x.municipio || x.local }).fonteNome,
                x.fonteUrl || esferaInfo(x.nivel, { uf:x.uf, municipio:x.municipio || x.local }).fonteUrl, x.fonteData)}
    <button class="btn ${encerrada ? "ghost" : ""} block"
      onclick="abrirPauta('${escAttr(x.id)}')">${encerrada ? "Ver resultado" : jaVotou ? "Ver pauta e comparação" : "Abrir e votar"}</button>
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
      <p class="muted subtitulo">Vote nas pautas antes deles — e confira o voto de cada político.</p>
    </div>
    ${naoPartidoHTML()}
    <button class="btn block" onclick="entrar()">Entrar e olhar</button>
    <p class="small muted" style="text-align:center;margin-top:14px">
      ${CONEXAO === "offline"
        ? "Servidor fora do ar: leitura liberada, cadastro e voto indisponíveis."
        : "Só vota quem tem o <b>e-mail confirmado</b>. Seu voto é secreto."}</p>
    ${rodapeLegal()}`;
};
function entrar(){ S.entrou = true; salvar(); ir("votar"); }

/* ---------- destino Políticos ----------
   Busca + listas por esfera (federais do estado dela, deputados
   estaduais, vereadores), ficha única igual pras três. Bancada
   federal coletada hoje é só a do Paraná (6 nomes): para quem é do
   PR, é a bancada do estado dela; para outro estado, vazio honesto
   com a fonte do TSE; sem região, convite — nunca a bancada de
   outro estado como se fosse dela. */
let politicosEsfera = "federal";
let buscaPolitico = "";
function cardPoliticoFederalHTML(p){
  return `<button class="card row pessoa-card" onclick="ir('fichaPolitico','federal:${p.id}')">
    ${avatarHTML(p.nome)}
    <span style="flex:1"><b>${esc(p.nome)}</b><br>
    <span class="muted small">${esc(p.cargo)} · ${esc(p.votosEleicao)}</span></span>
    <span class="chev">›</span>
  </button>`;
}
function bancadaHTML(busca){
  const r = regiaoEfetiva();
  const q = normTxt(busca || "");
  const deputados = POLITICOS.slice().sort((a,b) =>
    parseInt(b.votosEleicao.replace(/\D/g,""),10) - parseInt(a.votosEleicao.replace(/\D/g,""),10))
    .filter(p => !q || normTxt(p.nome + " " + p.cargo).includes(q));
  if(r.semRegiao)
    return `<h2>Deputados federais do seu estado</h2>${conviteRegiaoHTML()}`;
  if(r.uf !== "PR")
    return `<h2>Deputados federais de ${esc(nomeEstado(r.uf))}</h2>
      <div class="note compacta"><b>Ainda não temos a bancada de
        ${esc(nomeEstado(r.uf))} coletada aqui.</b>
        Confira na fonte: <a href="${FONTE_BANCADA_URL}" target="_blank" rel="noopener">TSE — resultados oficiais ↗</a>
        </div>`;
  return `<h2>Deputados federais do Paraná (${deputados.length})</h2>
    <p class="small muted subtitulo">Os 6 mais votados que coletamos, de 30 cadeiras do Paraná · assumem em 01/02/2027. Quem já tinha mandato aparece na ficha com emendas, votos e cota.</p>
    ${deputados.length ? deputados.map(cardPoliticoFederalHTML).join("")
      : `<div class="note compacta">Nenhum deputado federal com esse nome nesta lista.</div>`}
    ${fonteHTML(FONTE_BANCADA, FONTE_BANCADA_URL, FONTE_BANCADA_DATA)}`;
}
function listaPoliticosDestinoHTML(){
  const q = normTxt(buscaPolitico);
  if(q.length >= 2){
    /* Busca atravessa as esferas já carregadas, rotulada por esfera. */
    const federais = regiaoEfetiva().uf === "PR"
      ? POLITICOS.filter(p => normTxt(p.nome + " " + p.cargo).includes(q)) : [];
    const regionais = ["estadual", "municipal"].flatMap(esfera =>
      ((votosPoliticos[esfera] || {}).politicos || [])
        .filter(p => normTxt((p.nome || "") + " " + (p.cargo || "") +
                             " " + (p.partido || "")).includes(q))
        .map(p => ({ ...p, esfera })));
    if(!federais.length && !regionais.length)
      return `<div class="note compacta"><b>Nenhum político com esse nome nas listas coletadas.</b>
        Só entra político de fonte oficial da sua região.</div>`;
    return `<h2>Encontrados (${federais.length + regionais.length})</h2>
      ${federais.map(cardPoliticoFederalHTML).join("")}
      ${regionais.map(p => politicoRegionalCardHTML(p, p.esfera)).join("")}`;
  }
  return listaPoliticosEsferaHTML(politicosEsfera);
}
function trocarPoliticosEsfera(nivel){
  politicosEsfera = nivel;
  mostrarTodosPoliticos = false;
  redesenharAtual();
}
function buscarPolitico(q){
  buscaPolitico = q;
  const box = $("#listaPoliticos");
  if(box) box.innerHTML = listaPoliticosDestinoHTML();
}
TELAS.politicos = () => {
  rotaAtual = { tela:"politicos", arg:null, hash:hashDaRota("politicos", null) };
  const r = regiaoEfetiva();
  topSub.textContent = r.semRegiao ? "Sua região manda"
    : `${r.municipio} · ${nomeEstado(r.uf)} · Brasil`;
  const rotulos = { federal:"Meu país",
    estadual:"Meu estado" + (r.semRegiao ? "" : " · " + nomeEstado(r.uf)),
    municipal:"Minha cidade" + (r.semRegiao ? "" : " · " + r.municipio) };
  view.innerHTML = `
    <h1>Políticos</h1>
    <p class="muted small subtitulo">Como cada um votou, quanto indicou de emenda e a ficha dele — com fonte.</p>
    ${bannerRegiaoHTML()}
    <div class="chips" role="group" aria-label="Escolher esfera">
      ${["federal", "estadual", "municipal"].map(nivel => `
        <button class="chip ${politicosEsfera === nivel ? "on" : ""}"
          aria-pressed="${politicosEsfera === nivel}"
          onclick="trocarPoliticosEsfera('${nivel}')">${esc(rotulos[nivel])}</button>`).join("")}
    </div>
    <label class="field" for="buscaPolitico">Buscar político pelo nome</label>
    <input type="text" class="busca" id="buscaPolitico"
      placeholder="Ex.: Fahur, vereador, deputado…"
      value="${escAttr(buscaPolitico)}" oninput="buscarPolitico(this.value)">
    <div id="listaPoliticos">${listaPoliticosDestinoHTML()}</div>
    ${rodapeLegal()}`;
};

/* Votar acompanha as assembleias das três esferas: lista as pautas em
   votação que o robô coletou de fonte oficial, não uma seleção.
   Abre com o filtro pré-aplicado na região da pessoa (país + estado +
   cidade dela; sem região, só o país até cadastrar) — editável.
   Região primeiro na ordem. */
let pautaDetalhe = null;
let filtroPautas = { esfera:"todas", local:"minha-regiao", tema:"todas",
                     situacao:"aberta", busca:"" };
let mostrarPautas = 20;
function temasDisponiveis(){
  return [...new Set(todasPautas().map(p => p.tema).filter(Boolean))].sort();
}
/* A pauta é da região? País é de todo mundo; estadual é a UF dela;
   municipal é a cidade+UF dela (sem acento/caixa). */
function pautaDaRegiao(p, r){
  if(p.nivel === "federal") return true;
  if(!r.uf) return false;   // sem região cadastrada: só o país
  if(p.nivel === "estadual")
    return p.uf ? p.uf === r.uf : normTxt(p.local) === normTxt(nomeEstado(r.uf));
  return !!r.municipio &&
    normTxt(p.municipio || p.local) === normTxt(r.municipio) &&
    (!p.uf || p.uf === r.uf);
}
function pautasFiltradas(){
  const f = filtroPautas, r = regiaoEfetiva();
  const q = f.busca.trim().toLowerCase();
  const localOk = p => {
    if(f.local === "todas") return true;
    if(f.local === "minha-regiao") return pautaDaRegiao(p, r);
    if(f.local === "Brasil") return p.nivel === "federal";
    if(f.local.startsWith("uf:"))
      return p.nivel === "estadual" && pautaDaRegiao(p, { uf:f.local.slice(3), municipio:"" });
    if(f.local.startsWith("cidade:")){
      const [municipio, uf] = f.local.slice(7).split("|");
      return p.nivel === "municipal" &&
        normTxt(p.municipio || p.local) === normTxt(municipio) && (!p.uf || p.uf === uf);
    }
    return true;
  };
  return ordenarPautas(todasPautas().filter(p =>
    (f.esfera === "todas" || p.nivel === f.esfera) &&
    (f.situacao === "todas" || p.situacao === f.situacao) &&
    (f.tema === "todas" || p.tema === f.tema) &&
    localOk(p) &&
    (!q || (p.titulo + " " + p.texto + " " + p.esfera + " " + (p.autor||"") +
            " " + (p.tema||"") + " " + p.local).toLowerCase().includes(q))));
}
function listaVotarHTML(){
  const lista = pautasFiltradas();
  const visiveis = lista.slice(0, mostrarPautas);
  let vazio = "";
  if(!lista.length){
    const r = regiaoEfetiva();
    if(filtroPautas.esfera === "municipal" ||
       (filtroPautas.local.startsWith("cidade:") && filtroPautas.esfera === "todas"))
      vazio = semPautaHTML("municipal",
        filtroPautas.local.startsWith("cidade:")
          ? { municipio:filtroPautas.local.slice(7).split("|")[0],
              uf:filtroPautas.local.slice(7).split("|")[1] }
          : cidadeAberta());
    else if(filtroPautas.esfera === "estadual" || filtroPautas.local.startsWith("uf:"))
      vazio = semPautaHTML("estadual",
        filtroPautas.local.startsWith("uf:")
          ? { uf:filtroPautas.local.slice(3), municipio:"" } : r);
    else if(filtroPautas.esfera !== "todas")
      vazio = semPautaHTML(filtroPautas.esfera, null);
    else
      vazio = `<div class="note compacta"><b>Nenhuma pauta com esses filtros.</b>
        Só entra pauta oficial coletada, com fonte e data.
        ${ONLINE ? "" : "Servidor fora do ar: a lista completa volta com ele."}</div>`;
  }
  const destaque = visiveis.filter(x => !ehBurocratica(x) &&
    x.situacao !== "encerrada").slice(0, 3);
  const idsDestaque = new Set(destaque.map(x => x.id));
  const resto = visiveis.filter(x => !idsDestaque.has(x.id));
  return `<p class="muted small subtitulo" aria-live="polite">${lista.length} pauta(s)${pautasServidor.total ? " · " + pautasServidor.total + " no servidor" : ""}</p>
    ${vazio}
    ${destaque.length ? `<h2>Em destaque</h2>
      ${destaque.map(x => pautaCardHTML(x, true)).join("")}` : ""}
    ${resto.length ? `${destaque.length ? "<h2>Outras pautas</h2>" : ""}
      ${listaPautasHTML(resto)}` : ""}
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
TELAS.votar = (arg) => {
  if(arg) return telaPautaDetalhe(arg);
  if(pautaDetalhe) return telaPautaDetalhe(pautaDetalhe);
  const r = regiaoEfetiva();
  topSub.textContent = r.semRegiao ? "Brasil"
    : `${r.municipio} · ${nomeEstado(r.uf)} · Brasil`;
  if(filtroPautas.esfera === "todas") filtroPautas.esfera = filtroEsfera;
  const f = filtroPautas;
  const op = (v, rotulo, atual) =>
    `<option value="${escAttr(v)}" ${v===atual?"selected":""}>${esc(rotulo)}</option>`;
  const opcoesLocal = r.semRegiao ? [
    op("minha-regiao", "Brasil (informe sua região p/ filtrar)", f.local),
    op("todas", "Todos os lugares", f.local),
    op("Brasil", "Brasil", f.local)
  ] : [
    op("minha-regiao", `Minha região (${r.municipio}/${r.uf} + Brasil)`, f.local),
    op("todas", "Todos os lugares", f.local),
    op("Brasil", "Brasil", f.local),
    op("uf:" + r.uf, nomeEstado(r.uf), f.local),
    op(`cidade:${r.municipio}|${r.uf}`, r.municipio, f.local)
  ];
  view.innerHTML = `
    <h1>Votar</h1>
    ${contaSemRegiao() ? bannerRegiaoHTML() : r.semRegiao ? conviteRegiaoHTML() : ""}
    <p class="muted small subtitulo">Você vota antes deles — pauta oficial explicada em linguagem comum.</p>
    ${seletorEsferaHTML("trocarEsferaVotar")}
    <label class="field" for="buscaPauta">Buscar pauta</label>
    <div class="busca-linha">
      <input type="text" id="buscaPauta" class="busca" placeholder="Ex.: inteligência artificial, saúde, orçamento…"
        value="${escAttr(f.busca)}" onkeydown="if(event.key==='Enter')buscarPautasTexto()">
      <button class="btn" onclick="buscarPautasTexto()">Buscar</button>
    </div>
    <details class="refino">
      <summary>Refinar (tema, situação, lugar)</summary>
      <div class="filtros">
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
        <div><label class="field" for="fLocal">Cidade / estado</label>
          <select id="fLocal" onchange="atualizarFiltroPautas('local',this.value)">
            ${opcoesLocal.join("")}
          </select></div>
      </div>
    </details>
    <div id="listaPautas">${listaVotarHTML()}</div>
    <div class="note compacta">Seu voto é secreto — nem a gente sabe.
      <span class="small">${AVISO_PLACAR}</span></div>
    ${rodapeLegal()}`;
};
function telaPautaDetalhe(id){
  const p = todasPautas().find(x => x.id === id);
  if(!p){
    view.innerHTML = `<h1>Pauta</h1>
      <div class="note compacta"><b>Esta pauta ainda não carregou aqui.</b>
      ${ONLINE ? "Ela pode estar fora da primeira página coletada."
               : "Servidor fora do ar: a lista completa volta com ele."}
      Seu voto, se você já votou, continua em <b>Meu voto</b>.</div>
      <button class="btn block" onclick="ir('votar')">Ver pautas abertas</button>`;
    return;
  }
  if(ONLINE && !placares[p.id])
    carregarPlacarDaPauta(p.id).then(() => {
      if(aindaNaTela("votar", p.id)) redesenharAtual();
    });
  const encerrada = p.situacao === "encerrada";
  const e = explicacaoDaPauta(p);
  topSub.textContent = (encerrada ? "Pauta encerrada · arquivo" : "Pauta aberta") +
    " · " + esferaInfo(p.nivel).rotulo;
  const meu = S.votos[p.id];
  const jaVotou = !!(meu || p.jaVotei);
  view.innerHTML = `
    <button class="btn ghost btn-voltar" onclick="ir('votar')">← Todas as pautas</button>
    <div class="spread" style="margin-top:12px"><span class="tag">${esc(esferaInfo(p.nivel, { uf:p.uf, municipio:p.municipio || p.local }).rotulo.toUpperCase())}${p.local ? " · " + esc(p.local) : ""}</span>
      <span class="tag ${encerrada ? "alerta" : "ativo"}">${encerrada ? "ENCERRADA" : "ABERTA"}</span></div>
    <div class="card" style="margin-top:10px">
      <h3 style="font-size:21px;line-height:1.25">${esc(e.tituloComum)}</h3>
      ${e.codigoOficial ? `<p class="codigo-oficial">${esc(e.codigoOficial)}</p>` : ""}
      <p class="muted small">${esc(esferaInfo(p.nivel).rotulo)} · ${esc(p.local)}
        ${p.tema ? " · " + esc(p.tema) : ""}<br>
        <b>${esc(encerrada ? (p.prazo || e.situacao || "Encerrada") : previstaRotulo(p))}</b></p>
      ${explicacaoHTML(p, false)}
      ${encerrada && p.resultadoOficial
        ? `<div class="note good" style="margin-bottom:0"><b>Resultado oficial:</b> ${esc(p.resultadoOficial)}</div>` : ""}
    </div>
    ${comparacaoPoliticosHTML(p)}
    ${encerrada
      ? `<div class="note warn compacta">Pauta encerrada — resultado oficial e placar do povo congelado, aqui mesmo.</div>`
      : `${verificado() ? "" : travaVoto()}
    <div class="vote-grid">
      <button class="btn-vote favor ${meu==="favor"?"picked":""}" ${verificado() && !jaVotou ? "" : "disabled"}
        aria-pressed="${meu==="favor"}" onclick="votar('${escAttr(p.id)}','favor')">✓ A FAVOR</button>
      <button class="btn-vote contra ${meu==="contra"?"picked":""}" ${verificado() && !jaVotou ? "" : "disabled"}
        aria-pressed="${meu==="contra"}" onclick="votar('${escAttr(p.id)}','contra')">✕ CONTRA</button>
    </div>
    ${meu ? `<div class="note good compacta">Voto registrado: <b>${meu==="favor"?"A FAVOR":"CONTRA"}</b> ·
      comprovante em <b>Meu voto</b>.</div>`
      : p.jaVotei ? `<div class="note good compacta">Você já votou nesta pauta neste cadastro.
      A escolha fica só no aparelho onde você votou, para o voto continuar secreto.</div>` : ""}`}
    ${placarHTML(p.id, encerrada)}
    <p class="small muted" style="margin-top:10px">Seu voto é secreto — nem a gente sabe.</p>`;
}
function abrirPauta(id){
  const p = todasPautas().find(x => x.id === id);
  if(p) filtroEsfera = p.nivel;
  ir("votar", id);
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
    await Promise.all([carregarPautasOnline(), carregarMeusVotos()]);
    toast("Voto registrado. Comprovante em Meu voto.");
  }catch(e){ toast(e.message); }
  if(aindaNaTela("votar", id)) redesenharAtual();
}

/* ---------- comparação "você × ele" (reorganização 29/12/2026) ----------
   O Espelho não é mais aba empilhada: a comparação mora dentro da
   pauta (placar do povo × como os políticos da esfera votaram) e
   dentro da ficha (como ele votou nas pautas em que você votou).
   Pautas votadas da conta (servidor + aparelho) nunca somem. */
function blocoVotos(esfera){
  return ["estadual", "municipal"].includes(esfera)
    ? votosPoliticos[esfera] : null;
}
function votacaoDaPauta(p){
  const bloco = blocoVotos(p.nivel);
  if(!bloco) return null;
  return (bloco.votacoes || []).find(v => v.pautaId === p.id) || null;
}
function contagemTexto(contagem){
  const partes = Object.entries(contagem || {})
    .filter(([, q]) => q)
    .map(([voto, q]) => `${voto}: ${Number(q).toLocaleString("pt-BR")}`);
  return partes.length ? partes.join(" · ") : "sem voto nominal coletado";
}
function pillVotoPolitico(voto){
  const v = String(voto || "").toUpperCase();
  const classe = v.startsWith("SIM") ? "sim"
    : v.startsWith("NÃO") && v !== "NÃO VOTOU" ? "nao" : "abs";
  const rotulo = v === "SIM" ? "✓ SIM" : v === "NÃO" ? "✕ NÃO" : v;
  return `<span class="pill ${classe}">${esc(rotulo)}</span>`;
}
function comparacaoPoliticosHTML(p){
  if(p.id === "ia") return `<div class="card">
    <p class="small muted" style="margin-top:0"><b>Como os deputados votaram a urgência</b> em 16/12/2026 (dado real)</p>
    <div class="bar" role="img" aria-label="Sim 298, não 154"><div class="f" style="width:66%"></div><div class="c" style="width:34%"></div></div>
    <div class="legend"><span class="f">✓ Sim: 298</span><span class="c">Não: 154 ✕</span></div>
    <p class="small muted">2 abstenções · 454 deputados votaram. A votação do texto foi adiada para fevereiro de 2027.</p>
    ${fonteHTML("Câmara dos Deputados — resultado do Plenário de 16/12/2026",
                "https://dadosabertos.camara.leg.br", "24/12/2026")}
    <button class="btn gold block" onclick="ir('votosNominais')">
      Ver quem votou a favor e contra — lista nominal</button>
  </div>`;
  if(!["estadual", "municipal"].includes(p.nivel)) return "";
  const votacao = votacaoDaPauta(p);
  const quem = p.nivel === "estadual" ? "deputados estaduais" : "vereadores";
  if(!votacao) return `<div class="note compacta">
    Ainda não há votação nominal de ${quem} coletada e ligada a esta pauta.
    Quando a Casa votar e o robô coletar da fonte oficial, a comparação aparece aqui.</div>`;
  return `<div class="card">
    <h3>Como os ${quem} votaram</h3>
    <p class="muted" style="margin:6px 0"><b>${esc(contagemTexto(votacao.contagem))}</b>
      ${votacao.resultado ? " · resultado: " + esc(votacao.resultado) : ""}
      ${votacao.dataHora ? " · " + esc(dataBR(votacao.dataHora)) : ""}</p>
    ${fonteHTML((blocoVotos(p.nivel) || {}).fonte || "Fonte oficial",
                votacao.fonteUrl || (blocoVotos(p.nivel) || {}).fonteUrl || "", "")}
    <button class="btn gold block" onclick="abrirVotacaoRegional('${p.nivel}','${escAttr(votacao.id)}')">
      Ver voto de cada ${p.nivel === "estadual" ? "deputado estadual" : "vereador"}</button>
  </div>`;
}
function nivelDoIdLocal(id){
  if(String(id).startsWith("estadual-")) return "estadual";
  if(String(id).startsWith("municipal-")) return "municipal";
  return "federal";
}
function pautasVotadas(){
  const conhecidas = todasPautas().filter(p => S.votos[p.id] || p.jaVotei);
  const ids = new Set(conhecidas.map(p => p.id));
  const r = regiaoEfetiva();
  const locais = Object.keys(S.votos || {}).filter(id => !ids.has(id))
    .map(id => {
      const nivel = nivelDoIdLocal(id);
      return { id, nivel,
        local:nivel === "municipal" ? (r.municipio || "Minha cidade")
          : nivel === "estadual" ? nomeEstado(r.uf) : "Brasil",
        uf:r.uf || "", municipio:r.municipio || "",
        esfera:esferaInfo(nivel).rotulo.toUpperCase(),
        titulo:"Pauta votada neste aparelho", texto:"",
        situacao:"aberta", jaVotei:true, placeholderLocal:true,
        explicacao:{ tituloComum:"Pauta votada neste aparelho",
          codigoOficial:"", tipoComum:"",
          oQueE:"O título desta pauta não está carregado neste aparelho agora. Seu voto e o comprovante continuam guardados aqui.",
          comoImpacta:"A ementa oficial não detalha o impacto.",
          autor:"Autor não informado na fonte coletada.",
          situacao:"Voto registrado neste aparelho.",
          proximoPasso:"Abra Meu voto com o servidor no ar para recarregar a pauta.",
          ementaOficial:"",
          rotulo:"Resumo em linguagem simples a partir da ementa oficial" },
        fonte:"", fonteUrl:"", fonteData:"", real:true };
    });
  return [...conhecidas, ...locais].sort((a, b) =>
    String(b.participacaoEm || "").localeCompare(
      String(a.participacaoEm || "")));
}
function contagemVotosEsfera(){
  const contagem = { federal:0, estadual:0, municipal:0 };
  for(const p of pautasVotadas())
    if(contagem[p.nivel] != null) contagem[p.nivel]++;
  return contagem;
}
function cardPautaVotadaHTML(p){
  const e = explicacaoDaPauta(p);
  const meu = S.votos[p.id];
  const votacao = votacaoDaPauta(p);
  const quem = p.nivel === "estadual" ? "deputados estaduais"
    : p.nivel === "municipal" ? "vereadores" : "políticos";
  return `<article class="card">
    <div class="spread"><span class="tag">${esc(esferaInfo(p.nivel, { uf:p.uf, municipio:p.municipio || p.local }).rotulo.toUpperCase())}${p.local ? " · " + esc(p.local) : ""}</span>
      <span class="tag ativo">VOCÊ VOTOU</span></div>
    <h3 style="margin-top:8px">${esc(e.tituloComum)}</h3>
    ${e.codigoOficial ? `<p class="codigo-oficial">${esc(e.codigoOficial)}</p>` : ""}
    ${meu ? `<p class="muted" style="margin:6px 0">Você votou
        <b>${meu === "favor" ? "✓ A FAVOR" : "✕ CONTRA"}</b></p>`
      : `<p class="muted" style="margin:6px 0">Você votou nesta pauta neste cadastro.
        A escolha fica só no aparelho onde você votou, para o voto continuar secreto.</p>`}
    ${explicacaoHTML(p, true)}
    ${placarHTML(p.id, p.situacao === "encerrada")}
    ${votacao ? `<p class="muted small" style="margin-top:10px">
        <b>Como os ${quem} votaram:</b> ${esc(contagemTexto(votacao.contagem))}
        ${votacao.resultado ? " · " + esc(votacao.resultado) : ""}</p>
      <button class="btn gold block" onclick="abrirVotacaoRegional('${p.nivel}','${escAttr(votacao.id)}')">
        Ver voto de cada ${p.nivel === "estadual" ? "deputado estadual" : "vereador"}</button>`
      : ["estadual", "municipal"].includes(p.nivel)
        ? `<p class="muted small" style="margin-top:10px">Ainda não há votação nominal de ${quem} coletada e ligada a esta pauta.</p>` : ""}
    ${(S.comprovantes || {})[p.id]
      ? `<div class="hash">${esc((S.comprovantes || {})[p.id])}</div>
         <p class="small muted" style="margin:0">Comprovante sem mostrar quem você é — identidade e voto separados.</p>`
      : meu ? `<p class="muted small">Comprovante não está neste aparelho; o voto continua registrado.</p>` : ""}
    ${p.placeholderLocal ? ""
      : `<button class="btn ghost block" onclick="abrirPauta('${escAttr(p.id)}')">Abrir pauta e comparação</button>`}
  </article>`;
}
function politicoRegionalCardHTML(p, esfera){
  return `<button class="card row pessoa-card" onclick="ir('fichaPolitico','${esfera}:${escAttr(p.id)}')">
    ${avatarHTML(p.nome)}
    <span style="flex:1"><b>${esc(p.nome || "")}</b><br>
      <span class="muted small">${esc(p.cargo || "")}${p.partido ? " · " + esc(p.partido) : ""}<br>
      ${Number(p.totalVotosColetados || 0).toLocaleString("pt-BR")} voto(s) nominal(is) coletado(s) · ${esc(contagemTexto(p.contagem))}</span></span>
    <span class="chev">›</span>
  </button>`;
}
function listaPoliticosEsferaHTML(esfera){
  if(esfera === "federal") return bancadaHTML();
  const r = regiaoEfetiva();
  const titulo = esfera === "estadual"
    ? `Deputados estaduais${r.semRegiao ? "" : " de " + nomeEstado(r.uf)}`
    : `Vereadores${r.semRegiao ? "" : " de " + r.municipio}`;
  if(r.semRegiao) return `<h2>${esc(titulo)}</h2>${conviteRegiaoHTML()}`;
  const bloco = blocoVotos(esfera);
  const coletavel = esfera === "estadual" ? r.uf === "PR"
    : normTxt(r.municipio) === "maringa";
  if(bloco === undefined && !coletavel){
    const e = esferaInfo(esfera, r);
    return `<h2>${esc(titulo)}</h2>
      <div class="note compacta"><b>Ainda sem voto nominal coletado aqui.</b>
        Ainda não temos fonte aberta coletável ${esfera === "estadual"
          ? "da Assembleia do seu estado" : "da Câmara da sua cidade"}.
        Dado de outro lugar não aparece como seu.
        Fonte: <a href="${e.fonteUrl}" target="_blank" rel="noopener">${esc(e.fonteNome)} ↗</a>
      </div>`;
  }
  if(bloco === undefined && !ONLINE){
    return `<h2>${esc(titulo)}</h2>
      <div class="note compacta"><b>Sem conexão agora.</b>
        Os votos nominais aparecem quando o servidor responder.
        Dado de outro lugar não aparece como seu.</div>`;
  }
  if(bloco === undefined){
    carregarVotosPoliticos(esfera).then(() => {
      if(["politicos", "fichaPolitico", "votar", "meuvoto"]
          .includes(rotaAtual.tela)) redesenharAtual();
    });
    return `<h2>${esc(titulo)}</h2>
      <p class="muted" aria-live="polite">Buscando votos nominais na fonte oficial…</p>`;
  }
  if(!bloco){
    const e = esferaInfo(esfera, r);
    const conhecida = esfera === "municipal" ? fonteEsfera(esfera, r).coleta : null;
    const texto = conhecida ? esc(conhecida) + "."
      : esfera === "estadual" && r.uf === "PR"
        ? "O robô coleta as planilhas oficiais de votação da ALEP; a primeira importação está a caminho."
        : esfera === "municipal" && normTxt(r.municipio) === "maringa"
          ? "O robô coleta as votações nominais do SAPL da Câmara de Maringá; a primeira importação está a caminho."
          : esfera === "estadual"
            ? "Ainda não temos fonte aberta coletável da Assembleia do seu estado."
            : "Ainda não temos fonte aberta coletável da Câmara da sua cidade.";
    return `<h2>${esc(titulo)}</h2>
      <div class="note compacta"><b>Ainda sem voto nominal coletado aqui.</b>
        ${texto} Dado de outro lugar não aparece como seu.
        Fonte: <a href="${e.fonteUrl}" target="_blank" rel="noopener">${esc(e.fonteNome)} ↗</a>
      </div>`;
  }
  const politicos = bloco.politicos || [];
  const limite = esfera === "estadual" && !mostrarTodosPoliticos
    ? 10 : politicos.length;
  return `<h2>${esc(titulo)} (${politicos.length})</h2>
    <p class="muted small subtitulo">${esc(bloco.cobertura || "")}
      ${bloco.janela ? " Janela coletada: " + esc(bloco.janela.split(" a ").map(dataBR).join(" a ")) + "." : ""}</p>
    ${politicos.slice(0, limite).map(p => politicoRegionalCardHTML(p, esfera)).join("")}
    ${politicos.length > limite
      ? `<button class="btn ghost block" onclick="alternarPoliticos()">Ver todos os ${politicos.length}</button>`
      : esfera === "estadual" && mostrarTodosPoliticos && politicos.length > 10
        ? `<button class="btn ghost block" onclick="alternarPoliticos()">Mostrar menos</button>` : ""}
    ${fonteHTML(bloco.fonte || "Fonte oficial", bloco.fonteUrl || "",
                dataBR(bloco.coletadoEm))}`;
}
function alternarPoliticos(){
  mostrarTodosPoliticos = !mostrarTodosPoliticos;
  redesenharAtual();
}
function votacaoRegionalCardHTML(v, esfera){
  const pauta = todasPautas().find(p => p.id === v.pautaId);
  const e = v.explicacao || (pauta ? explicacaoDaPauta(pauta) : null);
  const meu = pauta ? S.votos[pauta.id] : null;
  return `<article class="card">
    <div class="spread"><span class="tag">${esc(esferaInfo(esfera).rotulo.toUpperCase())}</span>
      ${v.resultado ? `<span class="tag ativo">${esc(String(v.resultado).toUpperCase())}</span>` : ""}</div>
    <h3 style="margin-top:8px">${esc(v.tituloComum || (e && e.tituloComum) || "Votação nominal")}</h3>
    ${v.codigoOficial ? `<p class="codigo-oficial">${esc(v.codigoOficial)}</p>` : ""}
    <p class="muted small meta">${v.dataHora ? esc(dataBR(v.dataHora)) + " · " : ""}${v.sessao ? esc(v.sessao) + " · " : ""}
      <b>${esc(contagemTexto(v.contagem))}</b></p>
    ${e ? `<p class="muted small" style="margin:8px 0 0"><b>O que é:</b> ${esc(e.oQueE || "")}</p>
      <p class="muted small" style="margin:6px 0 0"><b>Como impacta você:</b> ${esc(e.comoImpacta || "")}</p>` : ""}
    ${meu ? `<p class="muted" style="margin:8px 0 0">Você votou <b>${meu === "favor" ? "✓ A FAVOR" : "✕ CONTRA"}</b> nesta pauta.</p>` : ""}
    ${pauta ? placarHTML(pauta.id, pauta.situacao === "encerrada")
      : `<p class="muted small" style="margin-top:10px">Placar do povo desta pauta ainda não carregado aqui. <span class="small">${AVISO_PLACAR}</span></p>`}
    <button class="btn gold block" onclick="abrirVotacaoRegional('${esfera}','${escAttr(v.id)}')">
      Ver voto de cada ${esfera === "estadual" ? "deputado estadual" : "vereador"}</button>
    ${pauta ? `<button class="btn ghost block" onclick="abrirPauta('${escAttr(pauta.id)}')">Abrir pauta</button>` : ""}
  </article>`;
}
function abrirVotacaoRegional(esfera, id){
  votacaoDetalhe = { esfera, id };
  ir("votosPoliticosDetalhe", esfera + ":" + id);
}
TELAS.votosPoliticosDetalhe = (arg) => {
  const texto = String(arg || "");
  const esfera = texto.split(":")[0];
  const id = texto.slice(esfera.length + 1);
  const bloco = blocoVotos(esfera);
  const votacao = bloco && (bloco.votacoes || []).find(v => String(v.id) === id);
  topSub.textContent = "Voto nominal · " + esferaInfo(esfera).rotulo;
  if(!votacao){
    view.innerHTML = `<h1>Votação nominal</h1>
      <div class="note compacta">Esta votação ainda não foi coletada aqui.
      Volte para Políticos e escolha outra.</div>
      <button class="btn block" onclick="ir('politicos')">Voltar para Políticos</button>`;
    return;
  }
  const nomes = new Map((bloco.politicos || []).map(p => [p.id, p]));
  const pauta = todasPautas().find(p => p.id === votacao.pautaId);
  const e = votacao.explicacao || (pauta ? explicacaoDaPauta(pauta) : null);
  view.innerHTML = `
    <h1>${esc(votacao.tituloComum || "Votação nominal")}</h1>
    ${votacao.codigoOficial ? `<p class="codigo-oficial">${esc(votacao.codigoOficial)}</p>` : ""}
    <p class="muted small subtitulo">${votacao.dataHora ? esc(dataBR(votacao.dataHora)) + " · " : ""}
      ${votacao.sessao ? esc(votacao.sessao) + " · " : ""}
      <b>${esc(contagemTexto(votacao.contagem))}</b>
      ${votacao.resultado ? " · resultado: " + esc(votacao.resultado) : ""}</p>
    ${e ? `<div class="card explicacao">
      <p><b>O que é</b><br>${esc(e.oQueE || "")}</p>
      <p><b>Como impacta você</b><br>${esc(e.comoImpacta || "")}</p>
      <p><b>Autor:</b> ${esc(e.autor || "Autor não informado na fonte coletada.")}<br>
        <b>Situação:</b> ${esc(e.situacao || "")}<br>
        <b>Próximo passo:</b> ${esc(e.proximoPasso || "")}</p>
      <p class="small muted">${esc(e.rotulo || "Resumo em linguagem simples a partir da ementa oficial")}.</p>
    </div>` : ""}
    ${pauta ? placarHTML(pauta.id, pauta.situacao === "encerrada") : ""}
    <h2>Quem votou como</h2>
    ${(votacao.votos || []).map(([pid, voto]) => {
      const p = nomes.get(pid) || { nome:pid, partido:"" };
      return `<div class="card row voto-row">
        <span style="flex:1"><b>${esc(p.nome || pid)}</b><br>
          <span class="muted small">${esc(p.cargo || "")}${p.partido ? " · " + esc(p.partido) : ""}</span></span>
        ${pillVotoPolitico(voto)}
      </div>`;
    }).join("")}
    ${fonteHTML(bloco.fonte || "Fonte oficial",
                votacao.fonteUrl || bloco.fonteUrl || "",
                dataBR(bloco.coletadoEm))}`;
};
/* Ficha única pras três esferas (reorganização 29/12/2026): abre
   pela pessoa — emendas, votos e cota/presença antes do selo
   jurídico, que desce para o fim. Dentro dela, a comparação
   "você × ele" nas pautas em que a pessoa votou. */
function seloFichaHTML(){
  return `<div class="card selo-ficha">
    <h3>Ficha limpa ou suja</h3>
    <p class="muted" style="margin:0"><b>Ainda sem consulta oficial</b> no TSE e nos tribunais — sem consulta registrada, nenhum selo é afirmado. Processo sem condenação <b>não é ficha suja</b>.</p>
  </div>`;
}
function cabecalhoFichaHTML(nome, cargo, extra){
  return `<div class="row" style="margin-bottom:14px">
    ${avatarHTML(nome, true)}
    <div><h1 style="font-size:25px;margin:0">${esc(nome || "")}</h1>
    <span class="muted">${esc(cargo || "")}</span>
    ${extra ? `<br><span class="muted small">${esc(extra)}</span>` : ""}</div>
  </div>`;
}
function comparacaoFichaHTML(esfera, id, nome){
  const votadas = pautasVotadas().filter(x => x.nivel === esfera);
  if(!votadas.length) return "";
  const linhas = votadas.map(pauta => {
    const e = explicacaoDaPauta(pauta);
    const meu = S.votos[pauta.id];
    let votoDele = null;
    if(esfera === "federal" && pauta.id === "ia"){
      const achado = VOTOS_IA.map(v => v.split("|"))
        .find(([n]) => normTxt(n) === normTxt(nome));
      if(achado) votoDele = { S:"SIM", N:"NÃO", A:"ABSTENÇÃO",
                              P:"PRESIDÊNCIA" }[achado[2]] || achado[2];
    } else {
      const votacao = votacaoDaPauta(pauta);
      const par = votacao && (votacao.votos || [])
        .find(([pid]) => String(pid) === String(id));
      if(par) votoDele = par[1];
    }
    return `<div class="status-line"><span style="flex:1">
        <b>${esc(e.tituloComum)}</b><br>
        <span class="muted small">${meu
          ? "Você votou " + (meu === "favor" ? "✓ A FAVOR" : "✕ CONTRA")
          : "Você votou nesta pauta (escolha só no seu aparelho)"}
        · ${votoDele ? "ele votou:" : "voto dele ainda não coletado e ligado a esta pauta"}</span></span>
        ${votoDele ? pillVotoPolitico(votoDele) : ""}</div>`;
  }).join("");
  return `<div class="card"><h3>Você × ele</h3>
    <p class="muted small subtitulo">Nas pautas em que você votou nesta esfera.</p>
    ${linhas}</div>`;
}
function botaoSeguirHTML(chave){
  const seguido = !!(S.seguidos[chave] ||
    S.seguidos[chave.split(":").slice(1).join(":")]);
  return `<button class="btn block ${seguido ? "ghost" : ""}"
    onclick="seguirPolitico('${escAttr(chave)}')">
    ${seguido ? "✓ Você está seguindo" : "Seguir este político"}</button>`;
}
function seguirPolitico(chave){
  S.seguidos[chave] = !S.seguidos[chave]; salvar();
  toast(S.seguidos[chave] ? "Você está seguindo este político"
                          : "Você deixou de seguir");
  redesenharAtual();
}
TELAS.fichaPolitico = (arg) => {
  const texto = String(arg || "");
  const esfera = texto.split(":")[0];
  const id = texto.slice(esfera.length + 1);
  if(esfera === "federal") return fichaFederal(id);
  const bloco = blocoVotos(esfera);
  const p = bloco && (bloco.politicos || []).find(x => String(x.id) === id);
  topSub.textContent = "Ficha do político";
  if(!p){
    view.innerHTML = `<h1>Ficha do político</h1>
      <div class="note compacta">Esta ficha ainda não foi coletada aqui.
      Volte para Políticos e escolha outro político.</div>
      <button class="btn block" onclick="ir('politicos')">Voltar para Políticos</button>`;
    return;
  }
  const chaveSeguir = esfera + ":" + p.id;
  const presenca = p.presenca || {};
  const emendas = p.emendas || null;
  view.innerHTML = `
    ${cabecalhoFichaHTML(p.nome,
      (p.cargo || "") + (p.partido ? " · " + p.partido : ""),
      p.partidoRotulo || "")}
    <div class="card">
      <h3>Votos nominais coletados</h3>
      <p class="muted" style="margin:0"><b>${Number(p.totalVotosColetados || 0).toLocaleString("pt-BR")}</b>
        voto(s) na janela coletada · ${esc(contagemTexto(p.contagem))}</p>
      <p class="muted small">${esc(bloco.cobertura || "")}
        ${bloco.janela ? " Janela: " + esc(bloco.janela.split(" a ").map(dataBR).join(" a ")) + "." : ""}</p>
      ${(p.recentes || []).map(v => `
        <button class="card row" style="margin-bottom:8px" onclick="abrirVotacaoRegional('${esfera}','${escAttr(v.votacaoId)}')">
          <span style="flex:1"><b>${esc(v.tituloComum || "Votação nominal")}</b><br>
            <span class="muted small">${v.codigoOficial ? esc(v.codigoOficial) + " · " : ""}${v.dataHora ? esc(dataBR(v.dataHora)) + " · " : ""}${v.resultado ? esc(v.resultado) : ""}</span></span>
          ${pillVotoPolitico(v.voto)}
        </button>`).join("") || `<p class="muted">Nenhum voto nominal coletado nesta janela.</p>`}
      ${fonteHTML(bloco.fonte || "Fonte oficial", bloco.fonteUrl || "",
                  dataBR(bloco.coletadoEm))}
    </div>
    <div class="card">
      <h3>Presença</h3>
      ${presenca.coletada
        ? `<p class="muted" style="margin:0">Presente em <b>${Number(presenca.presente || 0).toLocaleString("pt-BR")}</b>
            de ${Number(presenca.sessoesConsideradas || 0).toLocaleString("pt-BR")} sessão(ões) considerada(s);
            não consta em ${Number(presenca.naoConsta || 0).toLocaleString("pt-BR")}.</p>`
        : `<p class="muted" style="margin:0">Sem presença coletada nesta base.</p>`}
      <p class="muted small">${esc(presenca.aviso || "")}</p>
      ${presenca.fonteUrl ? fonteHTML("Fonte oficial de presença", presenca.fonteUrl, "") : ""}
    </div>
    ${emendas ? `<div class="card">
      <h3>Emendas estaduais</h3>
      <p class="muted" style="margin:0">${esc(emendas.aviso || "Sem emenda estadual coletada nesta base.")}</p>
      ${emendas.fonteUrl ? fonteHTML("Portal da Transparência do Paraná", emendas.fonteUrl, "") : ""}
    </div>` : ""}
    ${comparacaoFichaHTML(esfera, p.id, p.nome)}
    ${seloFichaHTML()}
    ${botaoSeguirHTML(chaveSeguir)}`;
};
function seguirPoliticoRegional(esfera, id){
  seguirPolitico(esfera + ":" + id);
}
function compartilhar(){
  const txt = "Na urgência do projeto de regras para a IA (PL 2.338/2023), os deputados votaram 298 a 154 em 16/12/2026. A votação do texto é em fevereiro de 2027. No Exército do Povo, você vota antes e compara depois.";
  if(navigator.share){ navigator.share({title:"Exército do Povo", text:txt}).catch(()=>{}); }
  else if(navigator.clipboard){ navigator.clipboard.writeText(txt).then(()=>toast("Texto copiado para compartilhar")); }
  else toast("Compartilhar entra na versão de produção");
}


let filtroVoto = "todos", buscaVoto = "", soMinhaUf = true; // abre na UF dela (sem região: todos)
const ROTULO_VOTO = { S:["✓ A FAVOR","sim"], N:["✕ CONTRA","nao"],
                      A:["ABSTENÇÃO","abs"], P:["PRESIDÊNCIA","abs"] };
function listaVotosHTML(){
  const q = buscaVoto.trim().toLowerCase();
  const lista = VOTOS_IA.map(v => { const [nome,pu,voto] = v.split("|");
      const [partido,uf] = pu.split("/"); return {nome,partido,uf,voto}; })
    .filter(d => filtroVoto==="todos" || d.voto===filtroVoto)
    .filter(d => !soMinhaUf || !regiaoEfetiva().uf || d.uf === regiaoEfetiva().uf)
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
    <p class="muted small subtitulo">Urgência do <b>PL 2.338/2023</b> · Câmara, <b>16/12/2026</b> ·
      <b>298 a favor, 154 contra, 2 abstenções</b> · lista nominal oficial</p>
    <label class="field" for="buscaVoto">Buscar deputado, partido ou UF</label>
    <input type="text" class="busca" id="buscaVoto" placeholder="Buscar deputado, partido ou UF…"
      value="${esc(buscaVoto)}" oninput="buscarVoto(this.value)">
    <div class="chips" style="margin-top:10px" role="group" aria-label="Filtrar por voto">${chips.map(([k,n]) =>
      `<button class="chip ${filtroVoto===k?"on":""}" aria-pressed="${filtroVoto===k}" onclick="filtrarVoto('${k}')">${n}</button>`).join("")}
      ${regiaoEfetiva().uf ? `<button class="chip ${soMinhaUf?"on":""}" aria-pressed="${soMinhaUf}" onclick="alternarMinhaUf()">Só ${esc(nomeEstado(regiaoEfetiva().uf))}</button>` : ""}
    </div>
    <div id="listaVotos">${listaVotosHTML()}</div>
    ${fonteHTML("Câmara dos Deputados — votação nominal da urgência do PL 2.338/2023 (REQ 4689/2026) em 16/12/2026",
                "https://dadosabertos.camara.leg.br", "24/12/2026")}`;
};
function filtrarVoto(k){ filtroVoto = k; ir("votosNominais", null, false); }
function alternarMinhaUf(){ soMinhaUf = !soMinhaUf; ir("votosNominais", null, false); }
function buscarVoto(q){ buscaVoto = q; $("#listaVotos").innerHTML = listaVotosHTML(); }

/* Ficha completa (28/12/2026, pedido da Sabrina): quem já tem
   mandato/histórico aparece com os dados que já existem — emendas
   indicadas, votos e cota da Câmara, situação no TSE — agregados pelo
   robô federal das fontes oficiais e lidos de /api/fichas. Sem
   importação, vazio honesto; selo de ficha limpa/suja só com consulta
   oficial registrada (processo sem condenação não é ficha suja). */
let fichasDados = null;   // null = ainda não buscou
let fichasErro = false;
async function carregarFichas(){
  if(!ONLINE){ fichasDados = { fichas:null }; return; }
  try{ fichasDados = await api("/api/fichas"); fichasErro = false; }
  catch(e){ fichasDados = { fichas:null }; fichasErro = true; }
}
function dataBR(iso){
  const m = String(iso || "").slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}
function blocoFichaEmendasHTML(e){
  if(!e || !e.localizadas) return `
    <div class="card"><h3>Emendas indicadas</h3>
      <p class="muted" style="margin:0">${esc((e && e.aviso) ||
        "Sem emenda localizada nesta base. Emenda parlamentar só existe para quem já exerceu mandato no Congresso.")}</p>
    </div>`;
  const anos = Object.keys(e.anos || {}).join(" e ");
  return `
    <div class="card">
      <span class="tag">EMENDAS INDICADAS · DADO OFICIAL</span>
      <h3 style="font-size:22px;margin-top:8px">${moedaCurta(e.totalPago)} pagos</h3>
      <p class="muted">${Number(e.localizadas).toLocaleString("pt-BR")} emendas
        ${anos ? "de " + esc(anos) : ""} · reservado para pagar (empenhado):
        ${moedaCurta(e.totalEmpenhado)}</p>
      ${(e.porTema || []).length ? `<h3 style="margin-top:12px">Para onde foi, por tema</h3>
      ${e.porTema.slice(0, 6).map(t => `
        <div class="status-line"><span style="flex:1">${esc(t.tema || "Tema não informado no arquivo oficial")}
          <span class="muted small">· ${Number(t.emendas || 0).toLocaleString("pt-BR")} emenda(s)</span></span>
          <b>${moedaCurta(t.valorPago)}</b></div>`).join("")}` : ""}
      ${(e.maiores || []).slice(0, 3).map(m => `
        <div class="status-line"><span style="flex:1">Emenda
          ${esc(String(m.codigo || ""))}${m.ano ? " · " + esc(String(m.ano)) : ""}
          ${m.municipio ? " · " + esc(m.municipio) + "/" + esc(m.uf || "") : ""}
          ${m.funcao ? `<br><span class="muted small">${esc(m.funcao)}</span>` : ""}</span>
          <b>${moedaCurta(m.valorPago)}</b></div>`).join("")}
      <p class="muted small">${esc(e.observacao || "")}</p>
      ${fonteHTML(e.fonte || "Portal da Transparência (CGU)",
                  e.fonteUrl || "", "")}
    </div>`;
}
function blocoFichaVotosCotaHTML(f){
  const v = f.votosCamara || {}, c = f.cota || {};
  const votos = v.coletados ? `
      <p class="muted" style="margin:0">${Number(v.coletados).toLocaleString("pt-BR")}
        votos nominais coletados${v.periodo ? " (" + esc(v.periodo.split(" a ")
          .map(dataBR).join(" a ")) + ")" : ""}:
        ${Object.entries(v.porTipo || {}).map(([t, q]) =>
          `${esc(t)} ${Number(q).toLocaleString("pt-BR")}`).join(" · ")}</p>
      ${(v.recentes || []).slice(0, 3).map(r => `
        <div class="status-line"><span style="flex:1"><b>${esc(r.tipoVoto || "—")}</b>
          ${r.data ? " · " + esc(dataBR(r.data)) : ""}
          ${r.descricao ? `<br><span class="muted small">${esc(r.descricao)}</span>` : ""}</span></div>`).join("")}
      <p class="muted small">${esc(v.observacao || "")}</p>
      ${fonteHTML(v.fonte || "Câmara dos Deputados — Dados Abertos",
                  v.fonteUrl || "", "")}`
    : `<p class="muted" style="margin:0">${esc(v.aviso ||
        "Sem voto nominal coletado nesta base.")}</p>`;
  const cota = c.documentos ? `
      <h3 style="margin-top:14px">Cota parlamentar — despesas do mandato</h3>
      <p class="muted" style="margin:0">Dinheiro público para despesas do mandato (a chamada CEAP): <b>${moedaCurta(c.totalDocumentos)}</b>
        em ${Number(c.documentos).toLocaleString("pt-BR")} documentos de despesa
        ${Object.keys(c.anos || {}).length
          ? "de " + esc(Object.keys(c.anos).join(" e ")) : ""}</p>
      ${(c.porTipo || []).slice(0, 3).map(t => `
        <div class="status-line"><span style="flex:1">${esc(t.tipo)}</span>
          <b>${moedaCurta(t.valor)}</b></div>`).join("")}
      <p class="muted small">${esc(c.observacao || "")}</p>
      ${fonteHTML(c.fonte || "Câmara dos Deputados — Dados Abertos",
                  c.fonteUrl || "", "")}`
    : `
      <h3 style="margin-top:14px">Cota parlamentar — despesas do mandato</h3>
      <p class="muted" style="margin:0">${esc(c.aviso ||
        "Sem despesa de cota coletada nesta base.")}</p>`;
  return `
    <div class="card"><h3>Votos na Câmara</h3>${votos}
      <p class="muted small">${esc(v.faltas || "")}</p>${cota}
    </div>`;
}
function blocoFichaTseHTML(t){
  if(!t || !t.consultada) return "";
  return `
    <div class="card"><h3>Situação no TSE</h3>
      <p class="muted" style="margin:0">${esc(t.cargo || "")}
        ${t.anoEleicao ? " · eleição de " + esc(String(t.anoEleicao)) : ""}
        ${t.situacaoTotalizacao
          ? " · <b>" + esc(t.situacaoTotalizacao) + "</b>" : ""}
        ${t.situacaoCandidatura
          ? " · registro: " + esc(t.situacaoCandidatura) : ""}</p>
      <p class="muted small">${esc(t.aviso || "")}</p>
      ${fonteHTML(t.fonte || "TSE — arquivo oficial de candidatos",
                  t.fonteUrl || "", dataBR(t.coletadoEm))}
    </div>`;
}
function fichaFederal(id){
  const p = POLITICOS.find(x => x.id === id);
  topSub.textContent = "Ficha do político";
  if(!p){
    view.innerHTML = `<h1>Ficha do político</h1>
      <div class="note compacta">Esta ficha ainda não foi coletada aqui.</div>
      <button class="btn block" onclick="ir('politicos')">Voltar para Políticos</button>`;
    return;
  }
  if(fichasDados === null){
    view.innerHTML = `${cabecalhoFichaHTML(p.nome, p.cargo)}
      <p class="muted" aria-live="polite">Buscando emendas, votos e cota na fonte oficial…</p>`;
    carregarFichas().then(() => {
      if(aindaNaTela("fichaPolitico", "federal:" + p.id))
        redesenharAtual();
    });
    return;
  }
  const f = fichasDados.fichas ? fichasDados.fichas[p.id] : null;
  view.innerHTML = `
    ${cabecalhoFichaHTML(p.nome, p.cargo)}
    ${f ? blocoFichaEmendasHTML(f.emendas) +
          blocoFichaVotosCotaHTML(f) + blocoFichaTseHTML(f.tse)
        : `<div class="card"><h3>Emendas, votos e cota</h3>
      <p class="muted" style="margin:0">${fichasErro
        ? "A consulta falhou agora; tente de novo em instantes."
        : "Ainda não chegaram aqui — o robô coleta das fontes oficiais e a primeira importação está a caminho."}
      Nada inventado.</p>
      <p class="fonte">Fontes: Câmara dos Deputados (dados abertos), Portal da Transparência e TSE</p>
    </div>`}
    ${comparacaoFichaHTML("federal", p.id, p.nome)}
    <div class="card">
      <h3>Eleição</h3>
      <div class="status-line"><span style="flex:1"><b>${esc(p.votosEleicao)}</b></span></div>
      <div class="status-line"><span style="flex:1">Mandato começa em <b>01/02/2027</b></span></div>
      ${fonteHTML(FONTE_BANCADA, FONTE_BANCADA_URL, FONTE_BANCADA_DATA)}
    </div>
    ${seloFichaHTML()}
    ${botaoSeguirHTML("federal:" + p.id)}
    `;
}
function seguir(id){ seguirPolitico("federal:" + id); }

/* ---------- Dinheiro público: 3 categorias claras ----------
   Pedidos da Sabrina (28 e 29/12/2026): exatamente 1) Emendas,
   2) Observatório das prefeituras, 3) Empresas que receberam
   dinheiro ou tiveram isenção — cada uma abre/expande, só com
   número oficial, fonte e data; sem coleta, vazio honesto. Os
   agregados vêm de /api/dinheiro (robô federal, fonte oficial). */
let dinheiroDados = null;   // null = ainda não buscou
let dinheiroErro = false;
async function carregarDinheiro(){
  if(!ONLINE){ dinheiroDados = { emendas:null, empresas:null }; return; }
  try{ dinheiroDados = await api("/api/dinheiro"); dinheiroErro = false; }
  catch(e){ dinheiroDados = { emendas:null, empresas:null }; dinheiroErro = true; }
}
function moedaCurta(v){
  const n = numeroBR(v);
  if(n === null) return "—";
  if(Math.abs(n) >= 1e9)
    return "R$ " + (n/1e9).toLocaleString("pt-BR",
      { minimumFractionDigits:1, maximumFractionDigits:2 }) + " bilhões";
  if(Math.abs(n) >= 1e6)
    return "R$ " + (n/1e6).toLocaleString("pt-BR",
      { minimumFractionDigits:1, maximumFractionDigits:1 }) + " milhões";
  return moedaBR(n);
}
function cnpjFmt(cnpj){
  const d = String(cnpj || "").replace(/\D/g, "");
  return d.length === 14
    ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")
    : "";
}
function linhaRankingHTML(item, detalhe){
  return `<div class="card row">
    <span style="flex:1"><b>${esc(String(item.empresa || "—"))}</b>
      ${detalhe ? `<br><span class="muted small">${esc(detalhe)}</span>` : ""}
      ${cnpjFmt(item.cnpj) ? `<br><span class="muted small">CNPJ ${cnpjFmt(item.cnpj)}</span>` : ""}
    </span>
    <span class="valor">${moedaCurta(item.valor)}</span>
  </div>`;
}
function blocoEmpresasHTML(titulo, bloco, detalheDe){
  if(!bloco || !(bloco.itens || []).length) return `
    <h3 style="margin-top:16px">${titulo}</h3>
    <div class="note compacta"><b>Ainda sem dado coletado aqui.</b>
      ${esc((bloco && bloco.aviso) || "A coleta oficial está a caminho — nada inventado.")}</div>`;
  return `
    <h3 style="margin-top:16px">${titulo}</h3>
    <p class="muted small subtitulo">${esc(bloco.periodo || "")}</p>
    ${bloco.itens.slice(0, 5).map(i => linhaRankingHTML(i, detalheDe(i))).join("")}
    <p class="muted small">${esc(bloco.observacao || "")}</p>
    ${fonteHTML(bloco.fonte || "Fonte oficial", bloco.fonteUrl || "",
                bloco.coletadoEm ? String(bloco.coletadoEm).slice(0, 10)
                                  .split("-").reverse().join("/") : "")}`;
}
/* Emendas por político (reorganização 29/12/2026): ranking de
   políticos individuais clicável até a ficha; comissão/bancada/
   relator separados e rotulados — emenda de comissão é gigante e
   não pode engolir o ranking de pessoas. Dado novo do robô traz
   porPolitico/porComissaoBancada; dado antigo (só porAutor) é
   separado aqui pelo tipo/nome, sem inventar. */
let buscaAutorEmenda = "";
const ACENTOS_AUTOR = { SAUDE:"Saúde", EDUCACAO:"Educação",
  AGRICULTURA:"Agricultura", SEGURANCA:"Segurança",
  INFRAESTRUTURA:"Infraestrutura", DESENVOLVIMENTO:"Desenvolvimento",
  ASSISTENCIA:"Assistência", PREVIDENCIA:"Previdência",
  CIENCIA:"Ciência", TECNOLOGIA:"Tecnologia", ORCAMENTO:"Orçamento",
  FISCALIZACAO:"Fiscalização", CONSTITUICAO:"Constituição",
  JUSTICA:"Justiça", DEFESA:"Defesa", RELACOES:"Relações",
  EXTERIORES:"Exteriores", AMAZONAS:"Amazonas" };
function nomeAutorLegivel(nome){
  let texto = String(nome || "—").trim();
  texto = texto.replace(/^COM\.\s*/i, "Comissão ")
               .replace(/^BANCADA\s+/i, "Bancada ");
  if(/[A-ZÀ-Ý]{3,}/.test(texto))
    texto = texto.split(" ").map((palavra0, idx) => {
      const palavra = palavra0 === palavra0.toUpperCase()
        ? palavra0.toLowerCase() : palavra0;
      const chave = palavra.toUpperCase().normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      if(ACENTOS_AUTOR[chave]) return ACENTOS_AUTOR[chave];
      if(idx && ["de","da","do","das","dos","e"].includes(palavra))
        return palavra;
      if(palavra !== palavra.toLowerCase()) return palavra;
      return palavra.charAt(0).toUpperCase() + palavra.slice(1);
    }).join(" ");
  return texto;
}
function tipoAutorApp(a){
  const tipo = normTxt(a.tipoAutor || a.tipo || "");
  if(tipo.includes("comissao")) return "Comissão";
  if(tipo.includes("bancada")) return "Bancada";
  if(tipo.includes("relator")) return "Relator";
  if(tipo.includes("individual") || tipo === "politico") return "Político";
  const nome = String(a.autor || "");
  if(/^COM\./i.test(nome) || /comiss/i.test(nome)) return "Comissão";
  if(/^BANCADA/i.test(nome)) return "Bancada";
  if(/relator/i.test(nome)) return "Relator";
  return a.tipoAutor ? String(a.tipoAutor) : "Político";
}
function autoresEmendas(emendas){
  if(!emendas) return { politicos:[], coletivos:[] };
  if((emendas.porPolitico || []).length ||
     (emendas.porComissaoBancada || []).length)
    return { politicos:emendas.porPolitico || [],
             coletivos:emendas.porComissaoBancada || [] };
  const todos = emendas.porAutor || [];
  return {
    politicos:todos.filter(a => tipoAutorApp(a) === "Político"),
    coletivos:todos.filter(a => tipoAutorApp(a) !== "Político") };
}
function abrirAutorEmenda(nome){
  const politico = POLITICOS.find(x =>
    normTxt(x.nome) === normTxt(nome));
  if(politico) ir("fichaPolitico", "federal:" + politico.id);
  else ir("autorEmenda", nome);
}
function linhaAutorEmendaHTML(a, coletivo){
  const nome = String(a.autor || "—");
  return `<button class="card row pessoa-card"
      onclick="abrirAutorEmenda('${escAttr(nome)}')">
    ${coletivo ? `<span class="avatar" aria-hidden="true">§</span>`
               : avatarHTML(nomeAutorLegivel(nome))}
    <span style="flex:1"><b>${esc(nomeAutorLegivel(nome))}</b><br>
    <span class="muted small">${coletivo
      ? esc(tipoAutorApp(a)) + " · não é uma pessoa · " : ""}${Number(a.emendas || 0).toLocaleString("pt-BR")} emendas coletadas</span></span>
    <span class="valor">${moedaCurta(a.valorPago)}</span>
    <span class="chev">›</span>
  </button>`;
}
function listaAutoresEmendaHTML(emendas){
  const { politicos, coletivos } = autoresEmendas(emendas);
  const q = normTxt(buscaAutorEmenda);
  const filtra = lista => q
    ? lista.filter(a => normTxt(nomeAutorLegivel(a.autor)).includes(q) ||
                        normTxt(a.autor).includes(q))
    : lista;
  const pol = filtra(politicos), col = filtra(coletivos);
  if(q && !pol.length && !col.length)
    return `<div class="note compacta"><b>Nenhum autor com esse nome nas emendas coletadas.</b>
      A base traz os maiores autores do período; nome fora dela não é inventado.</div>`;
  return `
    ${pol.length ? `<h3>Políticos que mais indicaram emendas pagas</h3>
      <p class="muted small subtitulo">Só pessoas, uma a uma. Toque para abrir a ficha.</p>
      ${pol.slice(0, q ? 20 : 8).map(a => linhaAutorEmendaHTML(a, false)).join("")}` : ""}
    ${col.length ? `<h3>Comissões e bancadas (não são pessoas)</h3>
      <p class="muted small subtitulo">Emenda de comissão/bancada é do grupo inteiro e costuma ser muito maior — por isso fica separada do ranking de políticos.</p>
      ${col.slice(0, q ? 20 : 5).map(a => linhaAutorEmendaHTML(a, true)).join("")}` : ""}`;
}
function buscarAutorEmenda(q){
  buscaAutorEmenda = q;
  const box = $("#listaAutoresEmenda");
  if(box && dinheiroDados) box.innerHTML =
    listaAutoresEmendaHTML(dinheiroDados.emendas);
}
function blocoEmendasHTML(emendas){
  const caminhoEmenda = `
    <button class="cta-gold" onclick="ir('emendas')">
      <span class="qmark">R$</span>
      <span><b>Para onde foi o dinheiro da emenda</b><br>
      <span class="muted small">As maiores emendas reais da base: quem indicou,
        para onde foi e o tema, com a fonte oficial →</span></span>
    </button>`;
  if(!emendas) return `
    <div class="note warn compacta"><b>Emendas coletadas ainda não chegaram aqui.</b>
      ${ONLINE ? (dinheiroErro
        ? "A consulta falhou agora; tente de novo em instantes."
        : "O robô coleta do Portal da Transparência (download oficial) e a primeira importação está a caminho.")
      : "Servidor fora do ar; as emendas coletadas voltam com ele."}
      Nada inventado.</div>
    ${caminhoEmenda}`;
  const anos = Object.keys(emendas.anosNaBase || {}).join(" e ");
  return `
    <div class="card">
      <span class="tag">EMENDAS COLETADAS · DADO OFICIAL</span>
      <h3 style="font-size:23px;margin-top:8px">${moedaCurta(emendas.totalPago)} pagos</h3>
      <p class="muted">${Number(emendas.totalNaBase || 0).toLocaleString("pt-BR")} emendas
        ${anos ? "de " + esc(anos) : ""} · reservado para pagar (empenhado): ${moedaCurta(emendas.totalEmpenhado)}</p>
      ${fonteHTML(emendas.fonte || "Portal da Transparência (CGU)",
                  "https://portaldatransparencia.gov.br/download-de-dados/emendas-parlamentares", "")}
    </div>
    <label class="field" for="buscaAutor">Buscar político ou comissão</label>
    <input type="text" class="busca" id="buscaAutor"
      placeholder="Ex.: Fahur, Zeca, Comissão da Saúde…"
      value="${escAttr(buscaAutorEmenda)}" oninput="buscarAutorEmenda(this.value)">
    <div id="listaAutoresEmenda">${listaAutoresEmendaHTML(emendas)}</div>
    ${(emendas.maioresEmendas || []).length ? `
    <h3>Maiores emendas pagas</h3>
    ${emendas.maioresEmendas.slice(0, 5).map(e => `
      <button class="card row pessoa-card" onclick="ir('emendaDetalhe','${escAttr(String(e.codigo || ""))}')">
        <span style="flex:1"><b>${esc(nomeAutorLegivel(e.autor))}</b><br>
        <span class="muted small">${esc(tipoAutorApp(e))} · Emenda ${esc(String(e.codigo || ""))}${e.ano ? " · " + esc(String(e.ano)) : ""}${e.funcao ? " · " + esc(e.funcao) : ""}${e.municipio ? " · " + esc(e.municipio) + "/" + esc(e.uf || "") : ""}</span></span>
        <span class="valor">${moedaCurta(e.valorPago)}</span>
        <span class="chev">›</span>
      </button>`).join("")}` : ""}
    <p class="muted small">${esc(emendas.observacao || "")}</p>
    ${caminhoEmenda}`;
}
function blocoObservatorioDinheiroHTML(r){
  if(r.semRegiao) return conviteRegiaoHTML();
  const cidades = [{ uf:r.uf, municipio:r.municipio }];
  const rotulo = r.municipio;
  const cta = `
    <button class="cta-gold" onclick="ir('observatorio')">
      <span class="qmark">R$</span>
      <span><b>Ver os contratos da sua prefeitura</b><br>
      <span class="muted small">Contratos de ${esc(rotulo)} por área, valor
        e data, com documento oficial →</span></span>
    </button>`;
  if(observatorio === null)
    return `<p class="muted" aria-live="polite">Buscando os gastos oficiais da prefeitura…</p>${cta}`;
  const grupos = cidades.map(c => (observatorio || []).find(p =>
    normTxt(p.municipio) === normTxt(c.municipio) && (!p.uf || p.uf === c.uf)));
  const comDados = grupos.filter(p => p &&
    ((p.contratos && p.contratos.length) || (p.areas || []).length));
  if(!comDados.length) return `
    <h2>Observatório · ${esc(rotulo)}</h2>
    <div class="note warn compacta"><b>Ainda não há contratos coletados de ${esc(rotulo)}.</b>
      O robô busca no PNCP; gasto de outra cidade não aparece como seu.</div>
    ${cta}`;
  return comDados.map(p => {
    /* Total de todas as áreas (o filtro da tela Observatório não
       encolhe o número daqui); sem contagens do servidor, soma o
       que foi mostrado, dito como tal no cartão. */
    const total = Array.isArray(p.areas) && p.areas.length
      ? p.areas.reduce((soma, a) => soma + (numeroBR(a.total) || 0), 0)
      : p.contratos.reduce((soma, c) => soma + (numeroBR(c.valor) || 0), 0);
    const qtd = p.totalSemFiltro ?? p.contratos.length;
    const porFornecedor = {};
    for(const c of p.contratos){
      const nome = c.fornecedor || "fornecedor não informado";
      porFornecedor[nome] = (porFornecedor[nome] || 0) + (numeroBR(c.valor) || 0);
    }
    const maior = Object.entries(porFornecedor)
      .sort((a, b) => b[1] - a[1])[0];
    return `<div class="card">
      <span class="tag">PREFEITURA DE ${esc(p.municipio.toUpperCase())}/${esc(p.uf)} · CONTRATOS COLETADOS</span>
      <h3 style="font-size:21px;margin-top:8px">${moedaCurta(total)} em ${qtd} contratos</h3>
      ${maior ? `<p class="muted">Maior fornecedor nos contratos mostrados:
        <b>${esc(maior[0])}</b> · ${moedaCurta(maior[1])}</p>` : ""}
      ${fonteHTML(p.fonte || "PNCP — Portal Nacional de Contratações Públicas",
                  p.fonteUrl || "https://pncp.gov.br",
                  /^\d{4}-\d{2}-\d{2}/.test(p.fonteData || "")
                    ? p.fonteData.slice(0, 10).split("-").reverse().join("/")
                    : p.fonteData || "")}
    </div>`;
  }).join("") + cidades.filter((c, i) => !grupos[i] ||
      !(grupos[i].contratos || []).length).map(c => `
    <div class="note compacta"><b>${esc(c.municipio)}:</b> ainda sem contratos
      coletados.</div>`).join("") + cta;
}
/* Tela Dinheiro: exatamente 3 categorias claras, nesta ordem
   (pedido da Sabrina, 29/12/2026). Nada fora delas: renúncia do agro
   entra na terceira; cartão solto e "sinal para olhar" saíram. */
let categoriaDinheiroAberta = "emendas";
function alternarCategoriaDinheiro(categoria){
  categoriaDinheiroAberta =
    categoriaDinheiroAberta === categoria ? null : categoria;
  redesenharAtual();
}
function categoriaDinheiroHTML(id, nome, explicacao, conteudo){
  const aberta = categoriaDinheiroAberta === id;
  return `
    <button class="card row categoria-dinheiro" aria-expanded="${aberta}"
      onclick="alternarCategoriaDinheiro('${id}')">
      <span style="flex:1"><b>${esc(nome)}</b><br>
      <span class="muted small">${esc(explicacao)}</span></span>
      <span class="chev" aria-hidden="true">${aberta ? "▾" : "▸"}</span>
    </button>
    ${aberta ? `<div class="categoria-dinheiro-conteudo">${conteudo}</div>` : ""}`;
}
function blocoEmpresasDinheiroHTML(empresas){
  const agro = `
    <h3 style="margin-top:16px">Renúncia fiscal por setor (agro)</h3>
    <div class="card">
      <span class="tag">AGRO · RENÚNCIA POR SETOR · DADO REAL</span>
      <h3 style="font-size:21px;margin-top:8px">R$ 88,9 bilhões em renúncia fiscal do agro</h3>
      <p class="muted">Estimativa oficial da Receita para 2026 (14,32% das renúncias do país) —
      imposto não pago por benefício fiscal, por setor; não é valor pago a uma empresa.</p>
      ${fonteHTML("Receita Federal — demonstrativo de renúncias do PLDO 2026",
                  "https://www.gov.br/receitafederal/pt-br", "24/12/2026")}
    </div>`;
  if(!empresas) return `
    <div class="note warn compacta"><b>Ranking de empresas ainda não chegou aqui.</b>
      ${ONLINE ? "O robô coleta contratos (PNCP), emendas por favorecido e renúncias "
        + "fiscais por empresa do Portal da Transparência; a primeira importação está a caminho."
        : "Servidor fora do ar; o ranking coletado volta com ele."}
      Nada inventado.</div>${agro}`;
  return `
    <p class="muted small subtitulo">Contrato, emenda e isenção são coisas diferentes —
      cada ranking separado, com período e fonte. <b>Receber não é crime.</b></p>
    ${blocoEmpresasHTML("Contratos do governo (PNCP)", empresas.contratosPncp,
      i => `${Number(i.contratos || 0).toLocaleString("pt-BR")} contrato(s) coletado(s)`)}
    ${blocoEmpresasHTML("Emendas parlamentares recebidas", empresas.emendasFavorecido,
      i => [i.municipio && i.uf ? i.municipio + "/" + i.uf : "",
            i.emendas ? Number(i.emendas).toLocaleString("pt-BR") + " repasse(s)" : ""]
           .filter(Boolean).join(" · "))}
    ${blocoEmpresasHTML("Isenção e benefício fiscal", empresas.renunciasFiscais,
      i => i.municipio && i.uf ? i.municipio + "/" + i.uf : "")}
    ${agro}`;
}
TELAS.dinheiro = () => {
  rotaAtual = { tela:"dinheiro", arg:null, hash:hashDaRota("dinheiro", null) };
  topSub.textContent = "Você vota. Ele vota. Você compara.";
  const r = regiaoEfetiva();
  if(dinheiroDados === null){
    view.innerHTML = `<h1>Dinheiro público</h1>
      <p class="muted" aria-live="polite">Buscando emendas e empresas na fonte oficial…</p>`;
    carregarDinheiro().then(() => {
      if(aindaNaTela("dinheiro")) redesenharAtual();
    });
    return;
  }
  if(observatorio === null && ONLINE)
    carregarObservatorio().then(() => {
      if(aindaNaTela("dinheiro")) redesenharAtual();
    });
  view.innerHTML = `
    <h1>Dinheiro público</h1>
    <p class="muted small subtitulo">Para onde vai — com fonte, sem acusação.
      Toque numa categoria para abrir.</p>
    ${categoriaDinheiroHTML("emendas", "Emendas",
      "Dinheiro que deputado e senador mandam para estados e cidades.",
      blocoEmendasHTML(dinheiroDados.emendas))}
    ${categoriaDinheiroHTML("observatorio", "Observatório das prefeituras",
      "Contratos e gastos da prefeitura da sua cidade.",
      blocoObservatorioDinheiroHTML(r))}
    ${categoriaDinheiroHTML("empresas",
      "Empresas que receberam dinheiro ou tiveram isenção",
      "Quem recebeu contrato ou emenda, ou pagou menos imposto por benefício fiscal.",
      blocoEmpresasDinheiroHTML(dinheiroDados.empresas))}
    `;
};

/* "Para onde foi o dinheiro da emenda": só emenda real da base
   coletada (maioresEmendas do robô). Amostra fixa saiu. */
function emendasReais(){
  return (dinheiroDados && dinheiroDados.emendas &&
          dinheiroDados.emendas.maioresEmendas) || [];
}
function garantirDinheiro(tela, arg){
  if(dinheiroDados !== null) return true;
  view.innerHTML = `<h1>Emendas</h1>
    <p class="muted" aria-live="polite">Buscando as emendas coletadas na fonte oficial…</p>`;
  carregarDinheiro().then(() => {
    if(aindaNaTela(tela, arg)) redesenharAtual();
  });
  return false;
}
TELAS.emendas = () => {
  topSub.textContent = "Dinheiro · Emendas";
  if(!garantirDinheiro("emendas", null)) return;
  const emendas = dinheiroDados.emendas;
  const lista = emendasReais();
  view.innerHTML = `
    <h1>Para onde foi o dinheiro da emenda</h1>
    <p class="muted small subtitulo">As maiores emendas reais da base coletada: quem indicou, para onde foi e o tema.</p>
    ${lista.length ? lista.map(e => `
      <button class="card pessoa-card" onclick="ir('emendaDetalhe','${escAttr(String(e.codigo || ""))}')">
        <div class="spread"><span class="tag">${esc(tipoAutorApp(e).toUpperCase())} · EMENDA ${esc(String(e.codigo || ""))}</span>
          <b style="color:var(--navy)">${moedaCurta(e.valorPago)} pagos</b></div>
        <h3 style="margin-top:8px">${esc(nomeAutorLegivel(e.autor))}</h3>
        <p class="muted" style="margin:0">${e.funcao ? esc(e.funcao) + " · " : ""}${e.municipio
          ? "destino identificado: <b>" + esc(e.municipio) + "/" + esc(e.uf || "") + "</b>"
          : "destino sem cidade única no arquivo oficial (não atribuído a cidade nenhuma)"}${e.ano ? " · " + esc(String(e.ano)) : ""}</p>
      </button>`).join("")
    : `<div class="note warn compacta"><b>Emendas coletadas ainda não chegaram aqui.</b>
        ${ONLINE ? "A primeira importação do robô está a caminho." : "Servidor fora do ar."}
        Nada inventado.</div>`}
    ${emendas ? fonteHTML(emendas.fonte || "Portal da Transparência (CGU)",
      "https://portaldatransparencia.gov.br/download-de-dados/emendas-parlamentares", "") : ""}
    <div class="note compacta"><b>Receber não é crime.</b> Confira na fonte oficial e tire sua conclusão.</div>
    ${rodapeLegal()}`;
};
TELAS.emendaDetalhe = (codigo) => {
  topSub.textContent = "Dinheiro · Emenda";
  if(!garantirDinheiro("emendaDetalhe", codigo)) return;
  const e = emendasReais().find(x => String(x.codigo) === String(codigo));
  if(!e){
    view.innerHTML = `<h1>Emenda</h1>
      <div class="note compacta"><b>Esta emenda não está entre as maiores coletadas aqui.</b>
      A base completa fica no Portal da Transparência.</div>
      <button class="btn block" onclick="ir('emendas')">Ver as maiores emendas</button>`;
    return;
  }
  const emendas = dinheiroDados.emendas;
  view.innerHTML = `
    <span class="tag">${esc(tipoAutorApp(e).toUpperCase())} · EMENDA ${esc(String(e.codigo || ""))}${e.ano ? " · " + esc(String(e.ano)) : ""}</span>
    <h1 style="font-size:26px;margin-top:12px">${esc(nomeAutorLegivel(e.autor))}</h1>
    <ol class="steps">
      <li><b>Quem indicou</b><br>${esc(nomeAutorLegivel(e.autor))} (${esc(tipoAutorApp(e).toLowerCase())})</li>
      <li><b>Para onde foi</b><br>${e.municipio
        ? esc(e.municipio) + "/" + esc(e.uf || "")
        : "O arquivo oficial não identifica uma cidade única para esta emenda — ela não é atribuída a cidade nenhuma aqui."}</li>
      <li><b>Tema (função no arquivo oficial)</b><br>${esc(e.funcao || "Tema não informado no arquivo oficial")}</li>
    </ol>
    <div class="kv">
      <div class="card"><b>${moedaCurta(e.valorEmpenhado)}</b><span>reservado para pagar (empenhado)</span></div>
      <div class="card"><b>${moedaCurta(e.valorPago)}</b><span>já pago</span></div>
    </div>
    <div class="note compacta"><b>Receber não é crime.</b> Confira nos documentos oficiais e tire sua conclusão.</div>
    ${fonteHTML((emendas && emendas.fonte) || "Portal da Transparência (CGU)",
      "https://portaldatransparencia.gov.br/download-de-dados/emendas-parlamentares", "")}
    <button class="btn ghost block" onclick="abrirAutorEmenda('${escAttr(String(e.autor || ""))}')">Ver as emendas deste autor</button>
    <button class="btn block" onclick="ir('emendas')">Ver outra emenda</button>`;
};
TELAS.autorEmenda = (nome) => {
  topSub.textContent = "Dinheiro · Autor de emendas";
  if(!garantirDinheiro("autorEmenda", nome)) return;
  const emendas = dinheiroDados.emendas;
  const { politicos, coletivos } = autoresEmendas(emendas);
  const a = [...politicos, ...coletivos]
    .find(x => normTxt(x.autor) === normTxt(nome));
  if(!a){
    view.innerHTML = `<h1>${esc(nomeAutorLegivel(nome))}</h1>
      <div class="note compacta"><b>Este autor não está entre os maiores coletados nesta base.</b>
      Nada é atribuído sem o dado oficial.</div>
      <button class="btn block" onclick="ir('dinheiro')">Voltar para Dinheiro</button>`;
    return;
  }
  const coletivo = tipoAutorApp(a) !== "Político";
  const anos = a.anos ? Object.keys(a.anos).join(" e ") : "";
  view.innerHTML = `
    ${cabecalhoFichaHTML(nomeAutorLegivel(a.autor),
      coletivo ? tipoAutorApp(a) + " — não é uma pessoa"
               : "Político · autor de emendas")}
    <div class="card">
      <span class="tag">EMENDAS INDICADAS · DADO OFICIAL</span>
      <h3 style="font-size:22px;margin-top:8px">${moedaCurta(a.valorPago)} pagos</h3>
      <p class="muted">${Number(a.emendas || 0).toLocaleString("pt-BR")} emendas coletadas
        ${anos ? "de " + esc(anos) : ""} · reservado para pagar (empenhado): ${moedaCurta(a.valorEmpenhado)}</p>
      ${(a.porTema || []).length ? `<h3 style="margin-top:12px">Para onde foi, por tema</h3>
      ${a.porTema.slice(0, 8).map(t => `
        <div class="status-line"><span style="flex:1">${esc(t.tema || "Tema não informado no arquivo oficial")}
          <span class="muted small">· ${Number(t.emendas || 0).toLocaleString("pt-BR")} emenda(s)</span></span>
          <b>${moedaCurta(t.valorPago)}</b></div>`).join("")}`
      : `<p class="muted small">Tema por emenda ainda não veio nesta importação — entra na próxima rodada do robô.</p>`}
      ${fonteHTML((emendas && emendas.fonte) || "Portal da Transparência (CGU)",
        "https://portaldatransparencia.gov.br/download-de-dados/emendas-parlamentares", "")}
    </div>
    ${coletivo ? "" : `<div class="note compacta">Ficha completa (votos, cota e eleição) hoje só para a bancada exibida em <b>Políticos</b>; aqui ficam as emendas coletadas deste autor.</div>`}
    <button class="btn block" onclick="ir('dinheiro')">Voltar para Dinheiro</button>`;
};

/* ---------- Observatório: gastos por prefeitura ----------
   Abre na cidade CADASTRADA da pessoa — nenhuma cidade fixa de
   amostra (correção da Sabrina, 28/12/2026). Sem região, convite
   para cadastrar. Consome /api/observatorio filtrando pela UF e
   casando a cidade aqui (sem acento/caixa). Cidade sem dado = vazio
   honesto nomeando a cidade dela. Nunca inventa, nunca acusa. */
let observatorio = null;      // null = ainda não buscou
let observatorioErro = false;
/* Filtro por áreas + ordenação (pedido da Sabrina, 29/12/2026).
   Padrão: maiores valores primeiro. A área vem do servidor quando ele
   já classifica; contrato antigo/sem área é classificado aqui pela
   mesma regra transparente do robô e do worker: unidade/órgão
   comprador do PNCP, depois categoria do processo, depois palavras
   do objeto; sem segurança, "Outras / não classificada". */
let filtroObservatorio = { area: "todas", ordem: "valor-desc" };
const AREAS_OBS = [["saude", "Saúde"], ["educacao", "Educação"], ["obras", "Obras e infraestrutura"], ["transporte", "Transporte e mobilidade"], ["tecnologia", "Tecnologia"], ["assistencia", "Assistência social"], ["cultura", "Cultura e esporte"], ["meioambiente", "Meio ambiente"], ["seguranca", "Segurança"], ["administracao", "Administração"], ["outras", "Outras / não classificada"]];
const AREA_ROTULOS_OBS = Object.fromEntries(AREAS_OBS);
const PRIORIDADE_AREA_OBS = ["saude", "educacao", "assistencia", "seguranca", "meioambiente", "cultura", "transporte", "tecnologia", "obras", "administracao"];
const PALAVRAS_AREA_OBS = {"saude": ["saude", "hospital", "upa", "ubs", "unidade basica", "pronto atendimento", "pronto socorro", "samu", "ambulator", "clinic", "medicament", "farmacia", "vacina", "enfermagem", "medic", "odontolog", "caps", "fisioterapia", "hemocentro", "vigilancia sanitaria", "epidemiolog", "zoonoses", "exames laboratoriais", "atencao basica", "saude mental"], "educacao": ["educacao", "escola", "escolar", "ensino", "creche", "cmei", "aluno", "merenda", "professor", "pedagog", "alfabetiza", "transporte escolar", "biblioteca escolar", "material escolar", "uniforme escolar"], "obras": ["obras", "infraestrutura", "paviment", "asfalt", "recape", "calcada", "drenagem", "saneamento", "esgoto", "abastecimento de agua", "construcao", "reforma predial", "edificacao", "ponte", "viaduto", "iluminacao publica", "urbanismo", "habitacao", "moradia", "engenharia", "arquitetura", "terraplenagem", "galeria pluvial", "meio fio", "tapa buraco", "manutencao predial", "servicos de engenharia"], "transporte": ["transporte", "mobilidade", "transito", "onibus", "frota", "veiculo", "combustivel", "semaforo", "sinalizacao viaria", "ciclovia", "terminal rodoviario", "estacionamento", "locacao de veiculos"], "tecnologia": ["tecnologia", "informatica", "software", "sistema de informacao", "plataforma digital", "smart", "internet", "computador", "notebook", "telefonia", "telecomunicacao", "digitaliza", "licenca de uso", "computacao em nuvem", "terminais inteligentes", "rede de computadores"], "assistencia": ["assistencia social", "cras", "creas", "acolhimento", "idoso", "conselho tutelar", "bolsa familia", "cadunico", "vulnerabilidade", "casa de passagem", "albergue", "situacao de rua", "auxilio funeral", "cesta basica", "banco de alimentos", "seguranca alimentar", "crianca e adolescente"], "cultura": ["cultura", "esporte", "lazer", "teatro", "museu", "festival", "ginasio", "quadra poliesportiva", "turismo", "patrimonio historico", "banda municipal", "orquestra", "biblioteca publica", "evento cultural"], "meioambiente": ["meio ambiente", "ambiental", "parque", "arborizacao", "poda de arvores", "residuos", "coleta de lixo", "reciclagem", "aterro sanitario", "limpeza urbana", "varricao", "agricultura", "agropecuaria", "produtor rural", "protecao animal", "bem estar animal", "nascente", "sustentabilidade"], "seguranca": ["seguranca publica", "guarda municipal", "policia", "defesa civil", "bombeiro", "videomonitoramento", "cameras de seguranca", "patrulha", "ordem publica"], "administracao": ["administracao", "fazenda", "financas", "gabinete", "procuradoria", "juridico", "recursos humanos", "gestao de pessoas", "planejamento", "almoxarifado", "contabilidade", "tributos", "arrecadacao", "comunicacao social", "publicidade", "imprensa", "ouvidoria", "controladoria", "previdencia", "folha de pagamento", "material de expediente", "papelaria"]};
const CATEGORIA_AREA_OBS = {"informatica": "tecnologia", "obras": "obras", "servicos de engenharia": "obras", "servicos de saude": "saude"};
function pontosAreaObs(texto){
  const limpo = " " + normTxt(texto).replace(/[^a-z0-9]+/g, " ") + " ";
  const pontos = {};
  for(const [area, palavras] of Object.entries(PALAVRAS_AREA_OBS)){
    const acertos = palavras.filter(p => limpo.includes(" " + p)).length;
    if(acertos) pontos[area] = acertos;
  }
  return pontos;
}
function melhorAreaObs(pontos, excluir = []){
  const candidatos = Object.keys(pontos).filter(a => !excluir.includes(a));
  if(!candidatos.length) return null;
  return candidatos.sort((a,b) => pontos[b] - pontos[a] ||
    PRIORIDADE_AREA_OBS.indexOf(a) - PRIORIDADE_AREA_OBS.indexOf(b))[0];
}
function classificarAreaObs(c){
  if(c && AREA_ROTULOS_OBS[c.area]) return c.area;
  const pontosUnidade = pontosAreaObs([c && c.unidade, c && c.orgao]
    .filter(Boolean).join(" "));
  const especifica = melhorAreaObs(pontosUnidade, ["administracao"]);
  if(especifica) return especifica;
  const categoria = normTxt(c && c.categoria).trim();
  for(const [chave, area] of Object.entries(CATEGORIA_AREA_OBS))
    if(categoria.startsWith(chave)) return area;
  const doObjeto = melhorAreaObs(pontosAreaObs(c && c.objeto),
    ["administracao"]);
  if(doObjeto) return doObjeto;
  if(pontosUnidade.administracao ||
     pontosAreaObs(c && c.objeto).administracao) return "administracao";
  return "outras";
}
function areasDosContratosObs(contratos){
  const porArea = new Map();
  for(const c of contratos){
    const area = classificarAreaObs(c);
    const a = porArea.get(area) || { area, rotulo: AREA_ROTULOS_OBS[area],
      contratos: 0, total: 0 };
    a.contratos++; a.total += numeroBR(c.valor) || 0;
    porArea.set(area, a);
  }
  return [...porArea.values()].sort((a,b) =>
    (a.area === "outras") - (b.area === "outras") ||
    b.contratos - a.contratos || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
}
function ordenarContratosObs(contratos, ordem){
  const dataDe = c => String(c.data_contrato || c.data || "");
  const cmpData = (a,b,crescente) => {
    if(!dataDe(a) && !dataDe(b)) return 0;
    if(!dataDe(a)) return 1;
    if(!dataDe(b)) return -1;
    return crescente ? dataDe(a).localeCompare(dataDe(b))
      : dataDe(b).localeCompare(dataDe(a));
  };
  const valorDe = c => numeroBR(c.valor) || 0;
  return [...contratos].sort((a,b) => {
    if(ordem === "valor-asc")
      return valorDe(a) - valorDe(b) || cmpData(a,b,false);
    if(ordem === "data-desc")
      return cmpData(a,b,false) || valorDe(b) - valorDe(a);
    if(ordem === "data-asc")
      return cmpData(a,b,true) || valorDe(b) - valorDe(a);
    return valorDe(b) - valorDe(a) || cmpData(a,b,false);
  });
}
async function atualizarFiltroObservatorio(campo, valor){
  filtroObservatorio[campo] = valor;
  if(ONLINE){
    observatorio = null;
    if(aindaNaTela("observatorio")) redesenharAtual();
    await carregarObservatorio();
  }
  /* Resposta atrasada não puxa a pessoa de volta: só redesenha
     se ela ainda estiver no Observatório. */
  if(aindaNaTela("observatorio")) redesenharAtual();
  const chipOn = view.querySelector ? view.querySelector(".chips .chip.on") : null;
  if(chipOn && chipOn.parentElement)
    chipOn.parentElement.scrollLeft = Math.max(0, chipOn.offsetLeft - 16);
}
function fontesObservatorioHTML(lugar){
  const fontes = [
    ["PNCP — Portal Nacional de Contratações Públicas", "https://pncp.gov.br"],
    ["Portal da Transparência (CGU)", "https://portaldatransparencia.gov.br"]];
  if(lugar.uf === "PR")
    fontes.push(["Tribunal de Contas do Paraná (TCE-PR)", "https://www.tce.pr.gov.br"]);
  const camara = fonteEsfera("municipal", lugar);
  if(!camara.fonteUrl.includes("gov.br") || lugar.uf === "PR")
    fontes.push([camara.fonteNome, camara.fonteUrl]);
  return fontes.map(([nome,url]) =>
    `<p class="fonte"><a href="${url}" target="_blank" rel="noopener">${esc(nome)} ↗</a></p>`).join("");
}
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
  /* Formato do worker: contratos soltos -> agrupa por prefeitura.
     O total é a soma dos contratos mostrados, dito como tal. */
  if(resp && Array.isArray(resp.contratos)){
    const porCidade = new Map();
    /* Filtro de área sem contrato: o servidor manda as contagens das
       outras áreas e a cidade — a tela mantém os chips p/ trocar. */
    if(!resp.contratos.length && Array.isArray(resp.areas) &&
       resp.areas.length && resp.municipio)
      porCidade.set(normTxt(resp.municipio) + "|" + (resp.uf || ""), {
        municipio: resp.municipio, uf: (resp.uf || "").toUpperCase(),
        periodo:"", total:null, somaContratos:0, populacao:null,
        contratos:[], fornecedores:[], mensal:[], fonte:"", fonteUrl:"",
        fonteData:"", areas: resp.areas,
        totalValorFiltro: resp.total_valor_filtro ?? null,
        totalSemFiltro: resp.total_sem_filtro_area ?? null,
        totalFiltro: resp.total ?? 0 });
    for(const c of resp.contratos){
      const chave = normTxt(c.municipio) + "|" + (c.uf || "").toUpperCase();
      if(!porCidade.has(chave)) porCidade.set(chave, {
        municipio:c.municipio || "", uf:(c.uf || "").toUpperCase(),
        periodo:"", total:null, somaContratos:0, populacao:null,
        contratos:[], fornecedores:[], mensal:[],
        fonte:c.fonte || "", fonteUrl:c.fonte_url || "",
        fonteData:c.data_fonte || "",
        areas: Array.isArray(resp.areas) ? resp.areas : null,
        totalValorFiltro: resp.total_valor_filtro ?? null,
        totalSemFiltro: resp.total_sem_filtro_area ?? null,
        totalFiltro: resp.total ?? null });
      const g = porCidade.get(chave);
      g.contratos.push(c);
      g.somaContratos += numeroBR(c.valor) || 0;
    }
    return [...porCidade.values()].filter(g => g.municipio);
  }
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
    uf: (p.uf || "").toUpperCase(),
    periodo: p.periodo || p.periodo_rotulo ||
      ((p.inicio || p.data_inicio) ? (p.inicio || p.data_inicio) + " a " + (p.fim || p.data_fim || "") : ""),
    total: p.total ?? p.total_gasto ?? p.total_periodo ?? p.valor_total ?? null,
    somaContratos: null,
    populacao: numeroBR(p.populacao),
    contratos: p.maiores_contratos || p.contratos || [],
    fornecedores: p.maiores_fornecedores || p.fornecedores || [],
    mensal: p.evolucao_mensal || p.mensal || p.por_mes || [],
    fonte: p.fonte || "", fonteUrl: p.fonte_url || p.url_fonte || p.url || "",
    fonteData: p.consultado_em || p.fonte_data || p.data_consulta || ""
  })).filter(p => p.municipio);
}
let observatorioCarregando = null;   // {chave, promessa} — sem busca dupla
async function carregarObservatorio(){
  const chave = filtroObservatorio.area + "|" + filtroObservatorio.ordem;
  if(observatorioCarregando){
    if(observatorioCarregando.chave === chave)
      return observatorioCarregando.promessa;
    await observatorioCarregando.promessa.catch(() => {});
    return carregarObservatorio();
  }
  const promessa = (async () => {
    const r = regiaoEfetiva();
    if(!ONLINE || r.semRegiao){ observatorio = []; return; }
    const uf = r.uf;
    const filtro = "&area=" + encodeURIComponent(filtroObservatorio.area) +
      "&ordem=" + encodeURIComponent(filtroObservatorio.ordem) + "&limit=200";
    try{
      const cidade = r.municipio;
      let resp = cidade
        ? await api("/api/observatorio?uf=" + encodeURIComponent(uf) +
                    "&municipio=" + encodeURIComponent(cidade) + filtro)
        : null;
      if(!resp || (!(resp.contratos || []).length &&
                   !(resp.areas || []).length))
        resp = await api("/api/observatorio?uf=" + encodeURIComponent(uf) + filtro);
      observatorio = normalizarObservatorio(resp);
      observatorioErro = false;
    }catch(e){ observatorio = []; observatorioErro = true; }
  })();
  observatorioCarregando = { chave, promessa };
  try{ await promessa; }
  finally{
    if(observatorioCarregando && observatorioCarregando.chave === chave)
      observatorioCarregando = null;
  }
}
function itemGastoHTML(item){
  const nome = item.fornecedor || item.empresa || item.nome || item.contratado || "—";
  const doc = item.documento || item.cnpj || item.cpf_cnpj || item.numero_contrato ||
              item.contrato || item.numero || "";
  const objeto = item.objeto || item.descricao || item.detalhe || "";
  const valor = item.valor ?? item.total ?? item.valor_contrato ?? null;
  const url = item.url || item.link || item.documento_url || item.fonte_url || "";
  const data = dataBR(item.data_contrato || item.data || "");
  const area = item.area_rotulo ||
    (item.objeto ? AREA_ROTULOS_OBS[classificarAreaObs(item)] : "");
  const unidade = item.unidade ||
    (item.orgao && !/^prefeitura/i.test(item.orgao) ? item.orgao : "");
  return `<div class="card row">
    <span style="flex:1"><b>${esc(String(nome))}</b>
      ${(area || data) ? `<br><span class="muted small">${area
        ? `<span class="tag">${esc(area.toUpperCase())}</span>` : ""}${area && data ? " · " : ""}${data ? esc(data) : ""}</span>` : ""}
      ${unidade ? `<br><span class="muted small">${esc(String(unidade))}</span>` : ""}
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
function prefeituraHTML(p){
  /* Servidor novo já filtra/ordena e manda contagens por área; dado
     antigo (sem areas) é filtrado/ordenado aqui, pela mesma regra. */
  const doServidor = Array.isArray(p.areas);
  const areas = doServidor ? p.areas : areasDosContratosObs(p.contratos);
  const totalSemFiltro = p.totalSemFiltro ??
    areas.reduce((soma, a) => soma + a.contratos, 0);
  const filtrados = doServidor ? p.contratos
    : ordenarContratosObs(filtroObservatorio.area === "todas"
        ? p.contratos
        : p.contratos.filter(c =>
            classificarAreaObs(c) === filtroObservatorio.area),
        filtroObservatorio.ordem);
  const qtdFiltro = p.totalFiltro ?? filtrados.length;
  const somaFiltro = p.totalValorFiltro ??
    filtrados.reduce((soma, c) => soma + (numeroBR(c.valor) || 0), 0);
  const areaAtiva = filtroObservatorio.area;
  const rotuloArea = AREA_ROTULOS_OBS[areaAtiva] || "";
  const total = p.total !== null ? p.total : somaFiltro;
  const ordens = [["valor-desc", "Maiores valores"],
    ["valor-asc", "Menores valores"], ["data-desc", "Mais recentes"],
    ["data-asc", "Mais antigos"]];
  const chip = (valor, rotulo, qtd) =>
    `<button class="chip ${areaAtiva === valor ? "on" : ""}"
      aria-pressed="${areaAtiva === valor}"
      onclick="atualizarFiltroObservatorio('area','${valor}')">${esc(rotulo)} (${qtd})</button>`;
  return `
    <h2>Prefeitura de ${esc(p.municipio)}/${esc(p.uf)}</h2>
    ${total !== null && total !== undefined ? `<div class="card">
      <span class="tag">${p.total !== null
        ? "TOTAL DO PERÍODO" + (p.periodo ? " · " + esc(p.periodo) : "")
        : areaAtiva === "todas" ? "SOMA DOS CONTRATOS MOSTRADOS"
        : "SOMA · " + esc(rotuloArea.toUpperCase())}</span>
      <h3 style="font-size:26px;margin-top:10px">${moedaBR(total)}</h3>
      <p class="muted small" style="margin:6px 0 0">${qtdFiltro} contrato(s)${areaAtiva !== "todas" ? " em " + esc(rotuloArea) : ""}${totalSemFiltro > filtrados.length && areaAtiva === "todas" ? " · mostrando " + filtrados.length + " de " + totalSemFiltro + " coletados" : ""}</p>
      ${p.populacao ? `<p class="muted">${moedaBR(numeroBR(total)/p.populacao)} por morador
        (${p.populacao.toLocaleString("pt-BR")} habitantes, fonte oficial)</p>` : ""}
    </div>` : ""}
    ${areas.length ? `
    <div class="chips" role="group" aria-label="Filtrar contratos por área">
      ${chip("todas", "Todas", totalSemFiltro)}${areas.map(a =>
        chip(a.area, a.rotulo, a.contratos)).join("")}
    </div>
    <label class="field" for="obsOrdem">Ordenar contratos</label>
    <select id="obsOrdem" onchange="atualizarFiltroObservatorio('ordem',this.value)">
      ${ordens.map(([valor, rotulo]) =>
        `<option value="${valor}" ${filtroObservatorio.ordem === valor ? "selected" : ""}>${rotulo}</option>`).join("")}
    </select>
    <p class="muted small">Área pela secretaria compradora, categoria do PNCP ou objeto do contrato — classificação nossa, não oficial da prefeitura.</p>` : ""}
    ${filtrados.length ? `<h3>Contratos</h3>${filtrados.map(itemGastoHTML).join("")}`
      : areas.length ? `<div class="note compacta"><b>Nenhum contrato coletado em ${esc(rotuloArea)}.</b>
          Troque a área nos filtros acima.</div>` : ""}
    ${p.fornecedores.length ? `<h3>Maiores fornecedores</h3>${p.fornecedores.map(itemGastoHTML).join("")}` : ""}
    ${mensalHTML(p.mensal)}
    ${fonteHTML(p.fonte || "Portal oficial de transparência / PNCP", p.fonteUrl,
      dataBR(p.fonteData) || p.fonteData)}`;
}
TELAS.observatorio = () => {
  rotaAtual = { tela:"observatorio", arg:null, hash:hashDaRota("observatorio", null) };
  const r = regiaoEfetiva();
  const cidades = r.semRegiao ? [] : [{ uf:r.uf, municipio:r.municipio }];
  topSub.textContent = "Observatório" + (r.semRegiao ? "" : " · " + r.municipio);
  if(r.semRegiao){
    view.innerHTML = `<h1>Observatório</h1>${conviteRegiaoHTML()}
      <div class="note compacta"><b>Gastar e receber não é crime.</b>
        Número oficial, com fonte e data — sem acusação.</div>`;
    return;
  }
  if(observatorio === null){
    view.innerHTML = `<h1>Observatório</h1>
      <p class="muted" aria-live="polite">Buscando os gastos oficiais da prefeitura…</p>`;
    carregarObservatorio().then(() => {
      if(aindaNaTela("observatorio")) redesenharAtual();
    });
    return;
  }
  const porCidade = cidades.map(c =>
    observatorio.find(p => normTxt(p.municipio) === normTxt(c.municipio) &&
      (!p.uf || p.uf === c.uf)) || null);
  const comDados = porCidade.filter(p => p && (p.total !== null ||
    p.somaContratos || p.contratos.length || p.fornecedores.length ||
    p.mensal.length || (p.areas || []).length));
  const rotuloCidades = cidades.map(c => c.municipio).join(" e ");
  view.innerHTML = `
    <h1>Observatório</h1>
    ${bannerRegiaoHTML()}
    <p class="muted small subtitulo">Gastos da prefeitura de
      <b>${esc(rotuloCidades)}</b> · contratos e fornecedores com documento</p>
    <div class="note compacta"><b>Gastar e receber não é crime.</b> Número oficial, com fonte e data — sem acusação.</div>
    ${!comDados.length ? `
      <div class="note warn compacta"><b>Ainda não há gastos coletados de ${esc(rotuloCidades)}.</b>
        ${ONLINE
          ? (observatorioErro
              ? "A consulta falhou agora; tente de novo em instantes."
              : "O robô ainda não trouxe contratos dessa prefeitura. Nada inventado, e gasto de outra cidade não aparece como seu.")
          : "Servidor fora do ar; os gastos coletados voltam com ele."}
      </div>
      <h2>Onde conferir direto na fonte</h2>
      ${fontesObservatorioHTML(cidades[0])}`
    : porCidade.map((p,i) => !p ? `
      <h2>${esc(cidades[i].municipio)}</h2>
      <div class="note compacta"><b>Ainda sem dados coletados de ${esc(cidades[i].municipio)}.</b></div>`
      : prefeituraHTML(p)).join("")}
    <button class="btn ghost block" style="margin-top:16px"
      onclick="observatorio=null;ir('observatorio',null,false)">Atualizar dados</button>`;
};

TELAS.denunciar = () => {
  topSub.textContent = "Você vota. Ele vota. Você compara.";
  view.innerHTML = `
    <h1>Canais oficiais</h1>
    <div class="note compacta">Este app <b>não recebe denúncia</b> — ensina o caminho oficial, no órgão certo.</div>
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
    <div class="note warn compacta">Guarde o <b>número do protocolo</b> — é a prova da reclamação.</div>`;
};

TELAS.quemfaz = () => {
  topSub.textContent = "Entenda quem faz o quê";
  view.innerHTML = `
    <h1>Quem faz o quê</h1>
    <div class="note compacta"><b>Executivo faz · Legislativo decide e fiscaliza · Judiciário julga.</b></div>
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
    <p class="muted small subtitulo">Ache seu problema — esfera errada é tempo perdido.</p>
    ${RECLAMO.map(r => `
      <div class="card">
        <div class="spread"><h3 style="flex:1">${r.problema}</h3>
        <span class="tag ativo">${r.quem.toUpperCase()}</span></div>
        <p class="muted" style="margin:8px 0 0">${r.porque}</p>
      </div>`).join("")}
    <button class="btn block" onclick="ir('denunciar')">Ver os canais oficiais, passo a passo</button>`;
};

TELAS.meuvoto = () => {
  rotaAtual = { tela:"meuvoto", arg:null, hash:hashDaRota("meuvoto", null) };
  const votadas = pautasVotadas();
  const contagem = contagemVotosEsfera();
  topSub.textContent = votadas.length
    ? `${contagem.federal} federal · ${contagem.estadual} estadual · ${contagem.municipal} municipal`
    : "Você vota. Ele vota. Você compara.";
  const grupo = (nivel, titulo) => {
    const lista = votadas.filter(p => p.nivel === nivel);
    if(!lista.length) return "";
    return `<h2>${titulo} (${lista.length})</h2>
      ${lista.map(cardPautaVotadaHTML).join("")}`;
  };
  view.innerHTML = `
    <h1>Meu voto</h1>
    <p class="muted small subtitulo">Suas pautas votadas e comprovantes, nas três esferas. Voto registrado não some daqui.</p>
    ${verificado() ? "" : travaVoto()}
    ${votadas.length
      ? grupo("federal", "Meu país") + grupo("estadual", "Meu estado") +
        grupo("municipal", "Minha cidade")
      : `<div class="card"><p class="muted" style="margin:0">Você ainda não votou em nenhuma pauta.</p>
         <div style="margin-top:12px"><button class="btn" onclick="ir('votar')">Ver pautas abertas</button></div></div>`}
    <p class="small muted">Seu voto é secreto — nem a gente sabe.
      Conta e região ficam na engrenagem, no topo.</p>
    <button class="btn gold block" onclick="compartilhar()">Compartilhar o espelho</button>
    ${rodapeLegal()}`;
};

/* Sem servidor não há cadastro nem código: a tela diz isso e só
   guarda a região neste aparelho para ordenar as pautas na leitura. */
TELAS.verificar = () => {
  if(ONLINE) return telaContaReal();
  topSub.textContent = "Conta · servidor fora do ar";
  view.innerHTML = `
    <h1>Verificar conta</h1>
    <div class="note warn compacta"><b>Servidor fora do ar.</b> Cadastro e voto indisponíveis —
      <b>não digite CPF nem dado real aqui</b>. A leitura segue liberada.</div>
    <p class="muted small">Regra: <b>1 CPF = 1 e-mail = 1 celular</b>, confirmação só pelo e-mail, CPF só como hash.</p>
    <div class="card">
      <h3>Sua região (só neste aparelho por enquanto)</h3>
      ${camposRegiaoHTML("off")}
      <div style="margin-top:16px">
        <button class="btn block" onclick="salvarRegiaoLocal('off')">Salvar região neste aparelho</button>
      </div>
    </div>
    ${rodapeLegal()}`;
};
/* Região nova: filtros e telas voltam a abrir nela. */
function aplicarRegiaoNova(uf, municipio){
  S.regiao = { uf, municipio }; S.regiaoDefinida = true; salvar();
  cidadeSel = null;
  observatorio = null; filtroObservatorio = { area: "todas", ordem: "valor-desc" };
  filtroPautas.local = "minha-regiao";
  votosPoliticos = { estadual:undefined, municipal:undefined };
  mostrarTodosPoliticos = false;
  if(ONLINE){
    carregarPautasOnline();
    carregarVotosPoliticosRegiao();
  }
}
function salvarRegiaoLocal(prefixo){
  const uf = document.querySelector("#" + prefixo + "Uf").value;
  const municipio = document.querySelector("#" + prefixo + "Municipio").value.trim();
  if(!uf || !municipio){ toast("Informe seu estado (UF) e sua cidade."); return; }
  aplicarRegiaoNova(uf, municipio);
  toast("Região salva: " + municipio + "/" + uf);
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
      <p class="muted small subtitulo"><b>1 CPF = 1 e-mail = 1 celular</b>, sem repetir · confirmação só pelo e-mail · voto secreto</p>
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
      <p class="muted small">Cadastrado e único — confirmação para votar é só pelo e-mail, por enquanto.</p>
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
           <div style="margin-top:12px"><button class="btn" onclick="ir('votar')">Ir votar</button></div></div>`
      : `<div class="note warn" style="margin-top:0">🔒 Para votar, falta confirmar seu <b>e-mail</b>.
           ${conta.revalidacaoVencida ? "Sua confirmação venceu (revalidação a cada 6 meses) — confirme seu e-mail de novo para voltar a votar." : ""}
           Você pode ler tudo — só não vota ainda.</div>`}
    ${linhaCelular()}
    ${linha("email", "✉️ E-mail", conta.emailOk, conta.email)}
    <div class="card">
      <h3>📍 Sua região</h3>
      <p class="muted small">${contaSemRegiao()
        ? "Conta sem região guardada — informe para abrir tudo na sua região."
        : "Pautas, políticos e observatório abrem na sua região."}</p>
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
    aplicarRegiaoNova(uf, municipio);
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
  aplicarRegiaoNova(uf, municipio);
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
        O povo vota nas pautas antes das assembleias (Câmara e Senado, assembleia
        do seu estado e câmara da sua cidade) e depois compara, um por um,
        com o voto oficial de cada político — o <b>Espelho do Povo</b>, dentro de cada pauta e de cada ficha.
        Estado e cidade seguem a região que você cadastrou; sem região
        cadastrada, o app convida você a informar a sua — nenhuma cidade
        fixa aparece como se fosse a sua.</p>
      <p><b>O que não é:</b> não é partido, não é eleição oficial, não substitui
        o voto na urna, não pede dinheiro, não convoca ato e não tem ligação com
        partido, candidato ou órgão de governo. Também não recebe denúncia:
        a tela <b>Canais oficiais</b> (no rodapé) só ensina o caminho oficial.</p>
      <p><b>De onde vêm os números:</b> só de fonte oficial (Câmara, Senado,
        assembleias estaduais, câmaras municipais, TSE, Portal da Transparência/CGU, PNCP, Receita Federal),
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
        ato e não recebe denúncia — a tela Canais oficiais, no rodapé, ensina o caminho oficial.</p>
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
        Deputados, Senado, assembleias estaduais, câmaras municipais, Portal da Transparência
        (CGU), PNCP, Receita Federal e TSE. Cada número é link para a fonte,
        com a data da consulta. <span class="small muted">${VERSAO_LEGAL}.</span></p>
      <p><b>Como o espelho é montado:</b> o povo vota na pauta antes da
        votação oficial; depois, comparamos com o voto nominal de cada
        político, do jeito que a Casa publicou.</p>
      <p><b>Quais pautas entram:</b> todas as pautas em votação nas assembleias
        das três esferas que o robô coletar de fonte oficial — Câmara e Senado,
        assembleia do seu estado e câmara da sua cidade, conforme a região
        cadastrada. Hoje a coleta estadual/municipal cobre o Paraná (ALEP) e
        câmaras com fonte aberta conhecida, que aparecem só para quem é
        dessas regiões. Não é uma seleção: cada pauta mostra
        esfera, fonte com link, data de consulta, situação (aberta/encerrada) e
        data prevista quando a fonte publica. Região sem fonte aberta coletável
        (ex.: Paiçandu, pesquisado em 28/12/2026) mostra o vazio honesto com o
        link oficial da esfera — nunca dado de outro lugar como se fosse seu.
        A pauta oficial vem em juridiquês; a gente traduz para linguagem de
        povo sem mudar o sentido, e o texto original fica a um toque, na fonte.</p>
      <p><b>Placar do povo:</b> com menos de ${MIN_PLACAR} votos verificados,
        mostramos só a contagem absoluta e "ainda não há placar" — sem percentual,
        sem barra e sem dizer quem está na frente. ${AVISO_PLACAR}
        Pauta encerrada fica no arquivo (Votar → Refinar → Encerradas), com o
        resultado oficial e o placar congelado.</p>
      <p><b>Observatório:</b> gastos da prefeitura da sua cidade só com número
        oficial, documento e fonte; sem dado da sua cidade, vazio honesto
        nomeando a sua cidade. Nunca inventamos valor, e receber dinheiro
        público não é crime nem acusação.</p>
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
/* Service worker sem recarregar no meio do uso (reorganização
   29/12/2026): a página é rede-primeiro, então a versão nova entra
   na próxima abertura; trocar o controlador NÃO recarrega a tela
   em que a pessoa está. */
if("serviceWorker" in navigator && location.protocol.startsWith("http")){
  navigator.serviceWorker.register("sw.js", { updateViaCache:"none" })
    .then(reg => { reg.update().catch(()=>{}); }).catch(()=>{});
}
/* Primeira tela desenhada antes de qualquer chamada: rota do
   endereço manda (recarregar mantém a tela); sem rota, quem já
   entrou cai em Votar e quem não entrou vê a abertura. O backend
   carrega em segundo plano e só redesenha a tela atual, com a
   rolagem preservada. */
const rotaInicial = rotaDoHash(
  typeof location !== "undefined" ? location.hash : "");
if(rotaInicial) renderizar(rotaInicial.tela, rotaInicial.arg, false);
else renderizar(S.entrou ? "votar" : "abertura", null, false);
detectarBackend().then(() => redesenharAtual());
