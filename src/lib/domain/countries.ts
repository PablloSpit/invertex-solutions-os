/**
 * Prospecção internacional (decisão de Pabllo, 26/12/2026): país selecionável
 * na Buscar/Otimização, região do país, mensagem e site gerado no idioma do
 * país. Interface do sistema continua pt-BR. Brasil é o padrão e mantém mapa
 * IBGE e regras atuais; fora do Brasil, mapa-múndi com o país destacado.
 * Lista embutida (sem API externa): código ISO, nome em português, idioma
 * principal de abordagem e moeda. Idioma sem modelo próprio cai em inglês.
 */
export interface Country {
  code: string; name: string; language: string; currency: string;
}
// code|nome pt|idioma|moeda
const RAW = `BR|Brasil|pt|BRL
US|Estados Unidos|en|USD
CA|Canadá|en|CAD
MX|México|es|MXN
AR|Argentina|es|ARS
CL|Chile|es|CLP
CO|Colômbia|es|COP
PE|Peru|es|PEN
VE|Venezuela|es|VES
EC|Equador|es|USD
BO|Bolívia|es|BOB
PY|Paraguai|es|PYG
UY|Uruguai|es|UYU
CR|Costa Rica|es|CRC
PA|Panamá|es|USD
GT|Guatemala|es|GTQ
HN|Honduras|es|HNL
SV|El Salvador|es|USD
NI|Nicarágua|es|NIO
CU|Cuba|es|CUP
DO|República Dominicana|es|DOP
PR|Porto Rico|es|USD
HT|Haiti|fr|HTG
JM|Jamaica|en|JMD
TT|Trinidad e Tobago|en|TTD
BS|Bahamas|en|BSD
BB|Barbados|en|BBD
BZ|Belize|en|BZD
GY|Guiana|en|GYD
SR|Suriname|nl|SRD
GF|Guiana Francesa|fr|EUR
PT|Portugal|pt|EUR
ES|Espanha|es|EUR
FR|França|fr|EUR
DE|Alemanha|de|EUR
IT|Itália|it|EUR
GB|Reino Unido|en|GBP
IE|Irlanda|en|EUR
NL|Países Baixos|nl|EUR
BE|Bélgica|nl|EUR
LU|Luxemburgo|fr|EUR
CH|Suíça|de|CHF
AT|Áustria|de|EUR
PL|Polônia|pl|PLN
CZ|Tchéquia|cs|CZK
SK|Eslováquia|sk|EUR
HU|Hungria|hu|HUF
RO|Romênia|ro|RON
BG|Bulgária|bg|BGN
GR|Grécia|el|EUR
HR|Croácia|hr|EUR
SI|Eslovênia|sl|EUR
RS|Sérvia|sr|RSD
BA|Bósnia e Herzegovina|bs|BAM
ME|Montenegro|sr|EUR
MK|Macedônia do Norte|mk|MKD
AL|Albânia|sq|ALL
DK|Dinamarca|da|DKK
SE|Suécia|sv|SEK
NO|Noruega|no|NOK
FI|Finlândia|fi|EUR
IS|Islândia|is|ISK
EE|Estônia|et|EUR
LV|Letônia|lv|EUR
LT|Lituânia|lt|EUR
UA|Ucrânia|uk|UAH
BY|Belarus|ru|BYN
RU|Rússia|ru|RUB
MD|Moldávia|ro|MDL
MT|Malta|en|EUR
CY|Chipre|el|EUR
AD|Andorra|ca|EUR
MC|Mônaco|fr|EUR
LI|Liechtenstein|de|CHF
SM|San Marino|it|EUR
TR|Turquia|tr|TRY
IL|Israel|he|ILS
PS|Palestina|ar|ILS
LB|Líbano|ar|USD
JO|Jordânia|ar|JOD
SY|Síria|ar|SYP
IQ|Iraque|ar|IQD
IR|Irã|fa|IRR
SA|Arábia Saudita|ar|SAR
AE|Emirados Árabes Unidos|ar|AED
QA|Catar|ar|QAR
KW|Kuwait|ar|KWD
BH|Bahrein|ar|BHD
OM|Omã|ar|OMR
YE|Iêmen|ar|YER
EG|Egito|ar|EGP
MA|Marrocos|ar|MAD
DZ|Argélia|ar|DZD
TN|Tunísia|ar|TND
LY|Líbia|ar|LYD
SD|Sudão|ar|SDG
ET|Etiópia|am|ETB
KE|Quênia|en|KES
TZ|Tanzânia|sw|TZS
UG|Uganda|en|UGX
RW|Ruanda|en|RWF
NG|Nigéria|en|NGN
GH|Gana|en|GHS
CI|Costa do Marfim|fr|XOF
SN|Senegal|fr|XOF
CM|Camarões|fr|XAF
AO|Angola|pt|AOA
MZ|Moçambique|pt|MZN
ZA|África do Sul|en|ZAR
NA|Namíbia|en|NAD
BW|Botsuana|en|BWP
ZM|Zâmbia|en|ZMW
ZW|Zimbábue|en|USD
MG|Madagascar|fr|MGA
MU|Maurício|fr|MUR
CV|Cabo Verde|pt|CVE
ST|São Tomé e Príncipe|pt|STN
GW|Guiné-Bissau|pt|XOF
GQ|Guiné Equatorial|es|XAF
ML|Mali|fr|XOF
BF|Burkina Faso|fr|XOF
NE|Níger|fr|XOF
TD|Chade|fr|XAF
CD|RD Congo|fr|CDF
CG|Congo|fr|XAF
GA|Gabão|fr|XAF
SO|Somália|so|SOS
ER|Eritreia|ti|ERN
DJ|Djibuti|fr|DJF
MR|Mauritânia|ar|MRU
LR|Libéria|en|LRD
SL|Serra Leoa|en|SLE
GN|Guiné|fr|GNF
BJ|Benim|fr|XOF
TG|Togo|fr|XOF
MW|Malaui|en|MWK
LS|Lesoto|en|LSL
SZ|Essuatíni|en|SZL
KM|Comores|fr|KMF
SC|Seicheles|fr|SCR
GM|Gâmbia|en|GMD
SS|Sudão do Sul|en|SSP
CF|República Centro-Africana|fr|XAF
BI|Burundi|fr|BIF
IN|Índia|en|INR
PK|Paquistão|en|PKR
BD|Bangladesh|bn|BDT
LK|Sri Lanka|en|LKR
NP|Nepal|ne|NPR
BT|Butão|dz|BTN
MV|Maldivas|dv|MVR
AF|Afeganistão|fa|AFN
CN|China|zh|CNY
HK|Hong Kong|zh|HKD
TW|Taiwan|zh|TWD
JP|Japão|ja|JPY
KR|Coreia do Sul|ko|KRW
KP|Coreia do Norte|ko|KPW
MN|Mongólia|mn|MNT
TH|Tailândia|th|THB
VN|Vietnã|vi|VND
ID|Indonésia|id|IDR
MY|Malásia|ms|MYR
SG|Singapura|en|SGD
PH|Filipinas|en|PHP
KH|Camboja|km|KHR
LA|Laos|lo|LAK
MM|Mianmar|my|MMK
BN|Brunei|ms|BND
TL|Timor-Leste|pt|USD
KZ|Cazaquistão|ru|KZT
UZ|Uzbequistão|uz|UZS
TM|Turcomenistão|tk|TMT
KG|Quirguistão|ru|KGS
TJ|Tajiquistão|tg|TJS
GE|Geórgia|ka|GEL
AM|Armênia|hy|AMD
AZ|Azerbaijão|az|AZN
AU|Austrália|en|AUD
NZ|Nova Zelândia|en|NZD
PG|Papua-Nova Guiné|en|PGK
FJ|Fiji|en|FJD
SB|Ilhas Salomão|en|SBD
VU|Vanuatu|en|VUV
NC|Nova Caledônia|fr|XPF
PF|Polinésia Francesa|fr|XPF
WS|Samoa|en|WST
TO|Tonga|en|TOP
KI|Quiribati|en|AUD
FM|Micronésia|en|USD
MH|Ilhas Marshall|en|USD
PW|Palau|en|USD
NR|Nauru|en|AUD
TV|Tuvalu|en|AUD
AG|Antígua e Barbuda|en|XCD
DM|Dominica|en|XCD
GD|Granada|en|XCD
KN|São Cristóvão e Névis|en|XCD
LC|Santa Lúcia|en|XCD
VC|São Vicente e Granadinas|en|XCD
AW|Aruba|nl|AWG
CW|Curaçao|nl|XCG
GL|Groenlândia|da|DKK
FO|Ilhas Faroé|fo|DKK
GI|Gibraltar|en|GIP
IM|Ilha de Man|en|GBP
JE|Jersey|en|GBP
GG|Guernsey|en|GBP`;

export const COUNTRIES: Country[] = RAW.split("\n").map((line) => {
  const [code, name, language, currency] = line.split("|");
  return { code, name, language, currency };
});
export const DEFAULT_COUNTRY = COUNTRIES[0];

export function countryByCode(code?: string | null): Country {
  return COUNTRIES.find((c) => c.code === code?.toUpperCase()) ?? DEFAULT_COUNTRY;
}
export function countryByName(name?: string | null): Country | null {
  if (!name) return null;
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  return COUNTRIES.find((c) => norm(c.name) === norm(name) || c.code === name.toUpperCase()) ?? null;
}
export const isBrazil = (c: Country) => c.code === "BR";

/** Idiomas com modelo de mensagem próprio; resto aborda em inglês. */
export const MESSAGE_LANGUAGES = ["pt", "en", "es", "fr", "de", "it"] as const;
export type MessageLanguage = (typeof MESSAGE_LANGUAGES)[number];
export function messageLanguageFor(country: Country): MessageLanguage {
  return (MESSAGE_LANGUAGES as readonly string[]).includes(country.language)
    ? (country.language as MessageLanguage) : "en";
}
export const LANGUAGE_NAMES: Record<string, string> = {
  pt: "português", en: "inglês", es: "espanhol", fr: "francês",
  de: "alemão", it: "italiano", nl: "holandês", ar: "árabe",
};

/** Regiões (estados/províncias) dos principais países; demais: campo livre. */
export const COUNTRY_REGIONS: Record<string, string[]> = {
  US: ["Alabama","Alaska","Arizona","Arkansas","Califórnia","Carolina do Norte","Carolina do Sul","Colorado","Connecticut","Dakota do Norte","Dakota do Sul","Delaware","Flórida","Geórgia","Havaí","Idaho","Illinois","Indiana","Iowa","Kansas","Kentucky","Louisiana","Maine","Maryland","Massachusetts","Michigan","Minnesota","Mississippi","Missouri","Montana","Nebraska","Nevada","New Hampshire","New Jersey","New Mexico","New York","Ohio","Oklahoma","Oregon","Pensilvânia","Rhode Island","Tennessee","Texas","Utah","Vermont","Virgínia","Virgínia Ocidental","Washington","Wisconsin","Wyoming","Distrito de Columbia"],
  CA: ["Alberta","Colúmbia Britânica","Manitoba","New Brunswick","Newfoundland e Labrador","Nova Escócia","Ontário","Prince Edward Island","Quebec","Saskatchewan"],
  MX: ["Aguascalientes","Baja California","Baja California Sur","Campeche","Chiapas","Chihuahua","Cidade do México","Coahuila","Colima","Durango","Estado do México","Guanajuato","Guerrero","Hidalgo","Jalisco","Michoacán","Morelos","Nayarit","Nuevo León","Oaxaca","Puebla","Querétaro","Quintana Roo","San Luis Potosí","Sinaloa","Sonora","Tabasco","Tamaulipas","Tlaxcala","Veracruz","Yucatán","Zacatecas"],
  AR: ["Buenos Aires","Capital Federal","Catamarca","Chaco","Chubut","Córdoba","Corrientes","Entre Ríos","Formosa","Jujuy","La Pampa","La Rioja","Mendoza","Misiones","Neuquén","Río Negro","Salta","San Juan","San Luis","Santa Cruz","Santa Fe","Santiago del Estero","Terra do Fogo","Tucumán"],
  CL: ["Antofagasta","Araucanía","Arica e Parinacota","Atacama","Aysén","Biobío","Coquimbo","Los Lagos","Los Ríos","Magallanes","Maule","Metropolitana de Santiago","Ñuble","O'Higgins","Tarapacá","Valparaíso"],
  CO: ["Antioquia","Atlántico","Bogotá","Bolívar","Boyacá","Caldas","Caquetá","Casanare","Cauca","Cesar","Chocó","Córdoba","Cundinamarca","Huila","La Guajira","Magdalena","Meta","Nariño","Norte de Santander","Quindío","Risaralda","Santander","Sucre","Tolima","Valle del Cauca"],
  PE: ["Amazonas","Ancash","Apurímac","Arequipa","Ayacucho","Cajamarca","Callao","Cusco","Huancavelica","Huánuco","Ica","Junín","La Libertad","Lambayeque","Lima","Loreto","Madre de Dios","Moquegua","Pasco","Piura","Puno","San Martín","Tacna","Tumbes","Ucayali"],
  ES: ["Andaluzia","Aragão","Astúrias","Baleares","Canárias","Cantábria","Castela e Leão","Castela-Mancha","Catalunha","Comunidade Valenciana","Extremadura","Galícia","La Rioja","Madri","Múrcia","Navarra","País Basco"],
  PT: ["Aveiro","Beja","Braga","Bragança","Castelo Branco","Coimbra","Évora","Faro","Guarda","Leiria","Lisboa","Madeira","Portalegre","Porto","Santarém","Setúbal","Viana do Castelo","Vila Real","Viseu","Açores"],
  DE: ["Baden-Württemberg","Baviera","Berlim","Brandemburgo","Bremen","Hamburgo","Hesse","Mecklemburgo-Pomerânia","Baixa Saxônia","Renânia do Norte-Vestfália","Renânia-Palatinado","Sarre","Saxônia","Saxônia-Anhalt","Schleswig-Holstein","Turíngia"],
  FR: ["Auvergne-Rhône-Alpes","Borgonha-Franco-Condado","Bretanha","Centro-Vale do Loire","Córsega","Grand Est","Hauts-de-France","Île-de-France","Normandia","Nova Aquitânia","Occitânia","País do Loire","Provence-Alpes-Côte d'Azur"],
  IT: ["Abruzzo","Basilicata","Calábria","Campânia","Emília-Romanha","Friuli-Venezia Giulia","Lácio","Ligúria","Lombardia","Marche","Molise","Piemonte","Puglia","Sardenha","Sicília","Toscana","Trentino-Alto Ádige","Úmbria","Vale de Aosta","Vêneto"],
  GB: ["Inglaterra","Escócia","País de Gales","Irlanda do Norte"],
  AU: ["Austrália Ocidental","Austrália do Sul","Nova Gales do Sul","Queensland","Tasmânia","Victoria","Território da Capital Australiana","Território do Norte"],
  IN: ["Andhra Pradesh","Assam","Bihar","Delhi","Goa","Gujarat","Haryana","Himachal Pradesh","Jharkhand","Karnataka","Kerala","Madhya Pradesh","Maharashtra","Odisha","Punjab","Rajasthan","Tamil Nadu","Telangana","Uttar Pradesh","Uttarakhand","Bengala Ocidental"],
  JP: ["Hokkaido","Aomori","Iwate","Miyagi","Akita","Yamagata","Fukushima","Ibaraki","Tochigi","Gunma","Saitama","Chiba","Tóquio","Kanagawa","Niigata","Toyama","Ishikawa","Fukui","Yamanashi","Nagano","Gifu","Shizuoka","Aichi","Mie","Shiga","Quioto","Osaka","Hyogo","Nara","Wakayama","Tottori","Shimane","Okayama","Hiroshima","Yamaguchi","Tokushima","Kagawa","Ehime","Kochi","Fukuoka","Saga","Nagasaki","Kumamoto","Oita","Miyazaki","Kagoshima","Okinawa"],
  AO: ["Bengo","Benguela","Bié","Cabinda","Cuando Cubango","Cuanza Norte","Cuanza Sul","Cunene","Huambo","Huíla","Luanda","Lunda Norte","Lunda Sul","Malanje","Moxico","Namibe","Uíge","Zaire"],
  MZ: ["Cabo Delgado","Gaza","Inhambane","Manica","Maputo","Maputo Cidade","Nampula","Niassa","Sofala","Tete","Zambézia"],
};
export const regionsFor = (country: Country): string[] =>
  COUNTRY_REGIONS[country.code] ?? [];

/** Filtros internacionais da tarefa: país, idioma, moeda e regras de abordagem. */
export function internationalFilters(country: Country, region?: string) {
  const lang = messageLanguageFor(country);
  return {
    pais: country.name,
    pais_codigo: country.code,
    regiao: region?.trim() || null,
    idioma_abordagem: lang,
    idioma_nome: LANGUAGE_NAMES[lang] ?? lang,
    moeda: country.currency,
    internacional: !isBrazil(country),
    regra_internacional: isBrazil(country)
      ? "Brasil: regras atuais (Vale/programada, aprovação manual, anti-repetição)."
      : `Buscar somente em ${country.name}${region ? `, região ${region}` : ""}, ` +
        `nas fontes públicas (Google Maps, Instagram, Threads, Facebook, Google). ` +
        `Registrar país (${country.code}), região, cidade e telefone com código do país. ` +
        `Mensagem e site/preview no idioma do país (${LANGUAGE_NAMES[lang] ?? lang}). ` +
        `Aprovação manual e anti-repetição iguais; nada enviado automaticamente. ` +
        `Fonte social internacional depende do que a busca pública mostrar: ` +
        `sem contato/atividade comprovável, descarta — nunca inventa.`,
  };
}
