/**
 * Mapa-múndi do Dashboard: contorno mundial simplificado embutido (sem CDN,
 * sem biblioteca) e tabela local de coordenadas de cidades conhecidas —
 * Brasil (capitais + principais, reaproveitando brazil-map.ts) e exterior
 * (principais capitais/cidades por país). Registro cuja cidade não está na
 * tabela, ou sem cidade, NÃO ganha ponto inventado: vai para a lista
 * "sem localização exata".
 */
import { BRAZIL_PLACES, normalizeUf } from "./brazil-map.ts";

export interface WorldPlace {
  city: string;
  /** Nome do país como exibido (pt-BR). */
  country: string;
  /** UF (Brasil) ou estado/província quando conhecido; só para exibição fora do Brasil. */
  region?: string;
  lat: number;
  lng: number;
  /** Nomes alternativos aceitos na busca (original/inglês/espanhol). */
  aliases?: string[];
}

const BRAZIL_WORLD_PLACES: WorldPlace[] = BRAZIL_PLACES.map((place) => ({
  city: place.city,
  country: "Brasil",
  region: place.uf,
  lat: place.lat,
  lng: place.lng,
}));

/** Principais capitais e cidades do exterior onde a prospecção pode cair. */
export const WORLD_PLACES: WorldPlace[] = [
  ...BRAZIL_WORLD_PLACES,
  // América Latina
  { city: "Cidade do México", country: "México", lat: 19.43, lng: -99.13, aliases: ["Ciudad de México", "Mexico City", "CDMX"] },
  { city: "Guadalajara", country: "México", lat: 20.67, lng: -103.35 },
  { city: "Monterrey", country: "México", lat: 25.69, lng: -100.32 },
  { city: "Puebla", country: "México", lat: 19.04, lng: -98.21 },
  { city: "Tijuana", country: "México", lat: 32.51, lng: -117.04 },
  { city: "Cancún", country: "México", lat: 21.16, lng: -86.85 },
  { city: "Mérida", country: "México", lat: 20.97, lng: -89.62 },
  { city: "Buenos Aires", country: "Argentina", lat: -34.6, lng: -58.38 },
  { city: "Córdoba", country: "Argentina", lat: -31.42, lng: -64.18 },
  { city: "Rosário", country: "Argentina", lat: -32.95, lng: -60.64, aliases: ["Rosario"] },
  { city: "Mendoza", country: "Argentina", lat: -32.89, lng: -68.85 },
  { city: "Santiago", country: "Chile", lat: -33.45, lng: -70.67 },
  { city: "Valparaíso", country: "Chile", lat: -33.05, lng: -71.62 },
  { city: "Bogotá", country: "Colômbia", lat: 4.71, lng: -74.07 },
  { city: "Medellín", country: "Colômbia", lat: 6.24, lng: -75.58 },
  { city: "Cali", country: "Colômbia", lat: 3.42, lng: -76.52 },
  { city: "Lima", country: "Peru", lat: -12.05, lng: -77.04 },
  { city: "Arequipa", country: "Peru", lat: -16.41, lng: -71.54 },
  { city: "Montevidéu", country: "Uruguai", lat: -34.9, lng: -56.16, aliases: ["Montevideo"] },
  { city: "Assunção", country: "Paraguai", lat: -25.26, lng: -57.58, aliases: ["Asunción"] },
  { city: "La Paz", country: "Bolívia", lat: -16.49, lng: -68.12 },
  { city: "Santa Cruz de la Sierra", country: "Bolívia", lat: -17.78, lng: -63.18, aliases: ["Santa Cruz"] },
  { city: "Quito", country: "Equador", lat: -0.18, lng: -78.47 },
  { city: "Guayaquil", country: "Equador", lat: -2.19, lng: -79.89 },
  { city: "Caracas", country: "Venezuela", lat: 10.48, lng: -66.9 },
  { city: "Mérida", country: "Venezuela", lat: 8.59, lng: -71.14 },
  { city: "Cidade do Panamá", country: "Panamá", lat: 8.98, lng: -79.52, aliases: ["Ciudad de Panamá", "Panama City"] },
  { city: "San José", country: "Costa Rica", lat: 9.93, lng: -84.09 },
  { city: "Cidade da Guatemala", country: "Guatemala", lat: 14.63, lng: -90.55, aliases: ["Ciudad de Guatemala", "Guatemala City"] },
  { city: "Tegucigalpa", country: "Honduras", lat: 14.08, lng: -87.21 },
  { city: "San Salvador", country: "El Salvador", lat: 13.69, lng: -89.22 },
  { city: "Manágua", country: "Nicarágua", lat: 12.11, lng: -86.24, aliases: ["Managua"] },
  { city: "Havana", country: "Cuba", lat: 23.11, lng: -82.37, aliases: ["La Habana"] },
  { city: "Santo Domingo", country: "República Dominicana", lat: 18.49, lng: -69.93 },
  { city: "Punta Cana", country: "República Dominicana", lat: 18.58, lng: -68.4 },
  { city: "San Juan", country: "Porto Rico", lat: 18.47, lng: -66.11 },
  { city: "Kingston", country: "Jamaica", lat: 17.97, lng: -76.79 },
  // América do Norte
  { city: "Nova York", country: "Estados Unidos", region: "NY", lat: 40.71, lng: -74.01, aliases: ["New York", "NYC"] },
  { city: "Los Angeles", country: "Estados Unidos", region: "CA", lat: 34.05, lng: -118.24 },
  { city: "Miami", country: "Estados Unidos", region: "FL", lat: 25.76, lng: -80.19 },
  { city: "Orlando", country: "Estados Unidos", region: "FL", lat: 28.54, lng: -81.38 },
  { city: "Houston", country: "Estados Unidos", region: "TX", lat: 29.76, lng: -95.37 },
  { city: "Chicago", country: "Estados Unidos", region: "IL", lat: 41.88, lng: -87.63 },
  { city: "São Francisco", country: "Estados Unidos", region: "CA", lat: 37.77, lng: -122.42, aliases: ["San Francisco"] },
  { city: "Boston", country: "Estados Unidos", region: "MA", lat: 42.36, lng: -71.06 },
  { city: "Atlanta", country: "Estados Unidos", region: "GA", lat: 33.75, lng: -84.39 },
  { city: "Dallas", country: "Estados Unidos", region: "TX", lat: 32.78, lng: -96.8 },
  { city: "Las Vegas", country: "Estados Unidos", region: "NV", lat: 36.17, lng: -115.14 },
  { city: "Washington", country: "Estados Unidos", region: "DC", lat: 38.9, lng: -77.04 },
  { city: "Toronto", country: "Canadá", lat: 43.65, lng: -79.38 },
  { city: "Vancouver", country: "Canadá", lat: 49.28, lng: -123.12 },
  { city: "Montreal", country: "Canadá", lat: 45.5, lng: -73.57, aliases: ["Montréal"] },
  // Europa
  { city: "Lisboa", country: "Portugal", lat: 38.72, lng: -9.14, aliases: ["Lisbon"] },
  { city: "Porto", country: "Portugal", lat: 41.16, lng: -8.63 },
  { city: "Madri", country: "Espanha", lat: 40.42, lng: -3.7, aliases: ["Madrid"] },
  { city: "Barcelona", country: "Espanha", lat: 41.39, lng: 2.17 },
  { city: "Londres", country: "Reino Unido", lat: 51.51, lng: -0.13, aliases: ["London"] },
  { city: "Paris", country: "França", lat: 48.86, lng: 2.35 },
  { city: "Berlim", country: "Alemanha", lat: 52.52, lng: 13.41, aliases: ["Berlin"] },
  { city: "Munique", country: "Alemanha", lat: 48.14, lng: 11.58, aliases: ["Munich", "München"] },
  { city: "Roma", country: "Itália", lat: 41.9, lng: 12.5, aliases: ["Rome"] },
  { city: "Milão", country: "Itália", lat: 45.46, lng: 9.19, aliases: ["Milan", "Milano"] },
  { city: "Amsterdã", country: "Holanda", lat: 52.37, lng: 4.9, aliases: ["Amsterdam"] },
  { city: "Dublin", country: "Irlanda", lat: 53.35, lng: -6.26 },
  { city: "Zurique", country: "Suíça", lat: 47.38, lng: 8.54, aliases: ["Zurich", "Zürich"] },
  { city: "Viena", country: "Áustria", lat: 48.21, lng: 16.37, aliases: ["Vienna", "Wien"] },
  { city: "Bruxelas", country: "Bélgica", lat: 50.85, lng: 4.35, aliases: ["Brussels", "Bruxelles"] },
  { city: "Estocolmo", country: "Suécia", lat: 59.33, lng: 18.07, aliases: ["Stockholm"] },
  { city: "Oslo", country: "Noruega", lat: 59.91, lng: 10.75 },
  { city: "Copenhague", country: "Dinamarca", lat: 55.68, lng: 12.57, aliases: ["Copenhagen"] },
  { city: "Varsóvia", country: "Polônia", lat: 52.23, lng: 21.01, aliases: ["Warsaw", "Warszawa"] },
  { city: "Praga", country: "República Tcheca", lat: 50.08, lng: 14.42, aliases: ["Prague", "Praha"] },
  { city: "Budapeste", country: "Hungria", lat: 47.5, lng: 19.04, aliases: ["Budapest"] },
  { city: "Atenas", country: "Grécia", lat: 37.98, lng: 23.73, aliases: ["Athens"] },
  { city: "Moscou", country: "Rússia", lat: 55.76, lng: 37.62, aliases: ["Moscow"] },
  { city: "Istambul", country: "Turquia", lat: 41.01, lng: 28.98, aliases: ["Istanbul"] },
  // Ásia, Oceania, África e Oriente Médio
  { city: "Tóquio", country: "Japão", lat: 35.68, lng: 139.69, aliases: ["Tokyo"] },
  { city: "Pequim", country: "China", lat: 39.9, lng: 116.4, aliases: ["Beijing"] },
  { city: "Xangai", country: "China", lat: 31.23, lng: 121.47, aliases: ["Shanghai"] },
  { city: "Seul", country: "Coreia do Sul", lat: 37.57, lng: 126.98, aliases: ["Seoul"] },
  { city: "Nova Délhi", country: "Índia", lat: 28.61, lng: 77.21, aliases: ["New Delhi", "Delhi"] },
  { city: "Mumbai", country: "Índia", lat: 19.08, lng: 72.88 },
  { city: "Bangkok", country: "Tailândia", lat: 13.76, lng: 100.5 },
  { city: "Jacarta", country: "Indonésia", lat: -6.21, lng: 106.85, aliases: ["Jakarta"] },
  { city: "Manila", country: "Filipinas", lat: 14.6, lng: 120.98 },
  { city: "Hanói", country: "Vietnã", lat: 21.03, lng: 105.85, aliases: ["Hanoi"] },
  { city: "Ho Chi Minh", country: "Vietnã", lat: 10.82, lng: 106.63 },
  { city: "Singapura", country: "Singapura", lat: 1.35, lng: 103.82, aliases: ["Singapore"] },
  { city: "Sydney", country: "Austrália", lat: -33.87, lng: 151.21 },
  { city: "Melbourne", country: "Austrália", lat: -37.81, lng: 144.96 },
  { city: "Auckland", country: "Nova Zelândia", lat: -36.85, lng: 174.76 },
  { city: "Wellington", country: "Nova Zelândia", lat: -41.29, lng: 174.78 },
  { city: "Dubai", country: "Emirados Árabes Unidos", lat: 25.2, lng: 55.27 },
  { city: "Tel Aviv", country: "Israel", lat: 32.09, lng: 34.78 },
  { city: "Jerusalém", country: "Israel", lat: 31.77, lng: 35.21, aliases: ["Jerusalem"] },
  { city: "Joanesburgo", country: "África do Sul", lat: -26.2, lng: 28.05, aliases: ["Johannesburg"] },
  { city: "Cidade do Cabo", country: "África do Sul", lat: -33.92, lng: 18.42, aliases: ["Cape Town"] },
  { city: "Luanda", country: "Angola", lat: -8.84, lng: 13.23 },
  { city: "Maputo", country: "Moçambique", lat: -25.97, lng: 32.57 },
  { city: "Cairo", country: "Egito", lat: 30.04, lng: 31.24 },
  { city: "Lagos", country: "Nigéria", lat: 6.52, lng: 3.37 },
  { city: "Nairóbi", country: "Quênia", lat: -1.29, lng: 36.82, aliases: ["Nairobi"] },
  { city: "Casablanca", country: "Marrocos", lat: 33.57, lng: -7.59 },
];

const normalizePlaceText = (value?: string | null): string =>
  (typeof value === "string" ? value : "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** País gravado (pt/en/es ou código) → nome canônico da tabela; null se não reconhecer. */
const COUNTRY_ALIASES: Record<string, string> = {
  brasil: "Brasil", brazil: "Brasil", br: "Brasil",
  mexico: "México", mx: "México",
  argentina: "Argentina", ar: "Argentina",
  chile: "Chile", cl: "Chile",
  colombia: "Colômbia", co: "Colômbia",
  peru: "Peru", pe: "Peru",
  uruguai: "Uruguai", uruguay: "Uruguai", uy: "Uruguai",
  paraguai: "Paraguai", paraguay: "Paraguai", py: "Paraguai",
  bolivia: "Bolívia", bo: "Bolívia",
  equador: "Equador", ecuador: "Equador", ec: "Equador",
  venezuela: "Venezuela", ve: "Venezuela",
  panama: "Panamá", pa: "Panamá",
  "costa rica": "Costa Rica", cr: "Costa Rica",
  guatemala: "Guatemala", gt: "Guatemala",
  honduras: "Honduras", hn: "Honduras",
  "el salvador": "El Salvador", sv: "El Salvador",
  nicaragua: "Nicarágua", ni: "Nicarágua",
  cuba: "Cuba", cu: "Cuba",
  "republica dominicana": "República Dominicana", "dominican republic": "República Dominicana", do: "República Dominicana",
  "porto rico": "Porto Rico", "puerto rico": "Porto Rico", pr: "Porto Rico",
  jamaica: "Jamaica", jm: "Jamaica",
  "estados unidos": "Estados Unidos", "united states": "Estados Unidos", eua: "Estados Unidos", usa: "Estados Unidos", us: "Estados Unidos",
  canada: "Canadá", ca: "Canadá",
  portugal: "Portugal", pt: "Portugal",
  espanha: "Espanha", espana: "Espanha", spain: "Espanha", es: "Espanha",
  "reino unido": "Reino Unido", "united kingdom": "Reino Unido", inglaterra: "Reino Unido", england: "Reino Unido", uk: "Reino Unido", gb: "Reino Unido",
  franca: "França", france: "França", fr: "França",
  alemanha: "Alemanha", germany: "Alemanha", deutschland: "Alemanha", de: "Alemanha",
  italia: "Itália", italy: "Itália", it: "Itália",
  holanda: "Holanda", netherlands: "Holanda", "paises baixos": "Holanda", nl: "Holanda",
  irlanda: "Irlanda", ireland: "Irlanda", ie: "Irlanda",
  suica: "Suíça", switzerland: "Suíça", ch: "Suíça",
  austria: "Áustria", at: "Áustria",
  belgica: "Bélgica", belgium: "Bélgica", be: "Bélgica",
  suecia: "Suécia", sweden: "Suécia", se: "Suécia",
  noruega: "Noruega", norway: "Noruega", no: "Noruega",
  dinamarca: "Dinamarca", denmark: "Dinamarca", dk: "Dinamarca",
  polonia: "Polônia", poland: "Polônia", pl: "Polônia",
  "republica tcheca": "República Tcheca", tchequia: "República Tcheca", "czech republic": "República Tcheca", cz: "República Tcheca",
  hungria: "Hungria", hungary: "Hungria", hu: "Hungria",
  grecia: "Grécia", greece: "Grécia", gr: "Grécia",
  russia: "Rússia", ru: "Rússia",
  turquia: "Turquia", turkey: "Turquia", tr: "Turquia",
  japao: "Japão", japan: "Japão", jp: "Japão",
  china: "China", cn: "China",
  "coreia do sul": "Coreia do Sul", "south korea": "Coreia do Sul", coreia: "Coreia do Sul", kr: "Coreia do Sul",
  india: "Índia", in: "Índia",
  tailandia: "Tailândia", thailand: "Tailândia", th: "Tailândia",
  indonesia: "Indonésia", id: "Indonésia",
  filipinas: "Filipinas", philippines: "Filipinas", ph: "Filipinas",
  vietna: "Vietnã", vietnam: "Vietnã", vn: "Vietnã",
  singapura: "Singapura", singapore: "Singapura", sg: "Singapura",
  australia: "Austrália", au: "Austrália",
  "nova zelandia": "Nova Zelândia", "new zealand": "Nova Zelândia", nz: "Nova Zelândia",
  "emirados arabes unidos": "Emirados Árabes Unidos", "emirados arabes": "Emirados Árabes Unidos", ae: "Emirados Árabes Unidos",
  israel: "Israel", il: "Israel",
  "africa do sul": "África do Sul", "south africa": "África do Sul", za: "África do Sul",
  angola: "Angola", ao: "Angola",
  mocambique: "Moçambique", mozambique: "Moçambique", mz: "Moçambique",
  egito: "Egito", egypt: "Egito", eg: "Egito",
  nigeria: "Nigéria", ng: "Nigéria",
  quenia: "Quênia", kenya: "Quênia", ke: "Quênia",
  marrocos: "Marrocos", morocco: "Marrocos", ma: "Marrocos",
};

export function normalizeCountry(country?: string | null): string | null {
  const text = normalizePlaceText(country);
  return text ? COUNTRY_ALIASES[text] ?? null : null;
}

function matchesCity(place: WorldPlace, cityText: string): boolean {
  return normalizePlaceText(place.city) === cityText
    || (place.aliases ?? []).some((alias) => normalizePlaceText(alias) === cityText);
}

/**
 * Localiza a cidade na tabela mundial. Regras honestas, sem chute:
 * - país gravado e reconhecido: a cidade precisa ser daquele país;
 * - país gravado e NÃO reconhecido: sem localização (não contradiz o registro);
 * - UF brasileira conhecida (campo state ou sufixo "Cidade - SP"): cidade do
 *   Brasil naquela UF;
 * - sem país/UF: só aceita nome único na tabela (ambíguo = sem localização);
 * - aceita sufixo de região ("Miami, FL") e de país ("Lisboa, Portugal").
 */
export function locateWorldCity(
  city?: string | null,
  state?: string | null,
  country?: string | null,
): WorldPlace | null {
  let cityText = normalizePlaceText(city);
  if (!cityText) return null;

  const recordedCountry = normalizePlaceText(country);
  let knownCountry = normalizeCountry(country);
  if (recordedCountry && !knownCountry) return null;

  let uf = normalizeUf(state);

  // Sufixo de país no próprio campo cidade ("Lisboa Portugal"), só quando o
  // nome inteiro não é uma cidade da tabela ("Cidade do México" é cidade).
  if (!knownCountry && !WORLD_PLACES.some((place) => matchesCity(place, cityText))) {
    const suffixes = Object.keys(COUNTRY_ALIASES)
      .filter((alias) => alias.length > 2)
      .sort((a, b) => b.length - a.length);
    for (const alias of suffixes) {
      if (cityText.endsWith(` ${alias}`) && cityText.length > alias.length + 1) {
        knownCountry = COUNTRY_ALIASES[alias];
        cityText = cityText.slice(0, -(alias.length + 1)).trim();
        break;
      }
    }
  }

  // Sufixo de 2 letras ("São Paulo SP", "Miami FL") quando o nome inteiro
  // não é uma cidade da tabela.
  let regionSuffix: string | null = null;
  if (!WORLD_PLACES.some((place) => matchesCity(place, cityText))) {
    const suffix = cityText.match(/^(.*?)\s([a-z]{2})$/);
    if (suffix) {
      regionSuffix = suffix[2].toUpperCase();
      cityText = suffix[1].trim();
      if (!uf) uf = normalizeUf(suffix[2]);
    }
  }

  let matches = WORLD_PLACES.filter((place) => matchesCity(place, cityText));
  if (knownCountry) matches = matches.filter((place) => place.country === knownCountry);
  if (uf) {
    matches = matches.filter((place) => place.country === "Brasil" && place.region === uf);
  } else if (regionSuffix && !knownCountry) {
    // Sufixo que não é UF (ex.: FL): se a cidade tem região conhecida,
    // ela precisa bater; sem região conhecida, exige nome único.
    matches = matches.filter(
      (place) => !place.region || place.region === regionSuffix,
    );
  }
  return matches.length === 1 ? matches[0] : null;
}

// Projeção equiretangular simples do mundo inteiro.
export const WORLD_MAP_VIEWBOX = "0 0 720 360";
/** Enquadramento de tela: corta o vazio polar, sem mudar a projeção. */
export const WORLD_MAP_FRAME = "20 8 690 290";
export const WORLD_MAP_WIDTH = 720;
export const WORLD_MAP_HEIGHT = 360;

export function projectWorld(lat: number, lng: number): { x: number; y: number } {
  const clampedLat = Math.max(-90, Math.min(90, lat));
  const clampedLng = Math.max(-180, Math.min(180, lng));
  return {
    x: Math.round(((clampedLng + 180) / 360) * WORLD_MAP_WIDTH * 10) / 10,
    y: Math.round(((90 - clampedLat) / 180) * WORLD_MAP_HEIGHT * 10) / 10,
  };
}

/**
 * Contornos continentais simplificados em [lng, lat], desenhados à mão sobre
 * os extremos reais dos continentes. Ilustrativo para situar os pontos —
 * não é fronteira oficial.
 */
const WORLD_OUTLINES_LNG_LAT: [number, number][][] = [
  // América do Norte + América Central
  [[-168, 66], [-162, 58], [-152, 60], [-145, 60], [-140, 70], [-128, 70],
   [-115, 68], [-105, 68], [-95, 69], [-88, 66], [-82, 64], [-78, 58],
   [-70, 58], [-65, 52], [-60, 47], [-65, 44], [-70, 42], [-74, 40],
   [-76, 35], [-81, 31], [-81, 25], [-84, 30], [-89, 29], [-94, 29],
   [-97, 26], [-97, 22], [-94, 18], [-90, 21], [-88, 16], [-83, 9],
   [-78, 8], [-83, 15], [-87, 13], [-92, 15], [-97, 16], [-102, 18],
   [-105, 20], [-110, 24], [-114, 29], [-117, 33], [-122, 37], [-124, 42],
   [-124, 47], [-130, 54], [-140, 60], [-155, 58], [-165, 60]],
  // Groenlândia
  [[-45, 60], [-40, 63], [-32, 68], [-22, 70], [-20, 76], [-30, 82],
   [-50, 80], [-58, 76], [-55, 70], [-53, 64]],
  // América do Sul
  [[-78, 7], [-75, 10], [-72, 12], [-64, 10], [-60, 8], [-52, 5], [-50, 0],
   [-44, -3], [-35, -8], [-39, -13], [-39, -17], [-40, -21], [-42, -23],
   [-48, -26], [-49, -29], [-52, -33], [-54, -35], [-58, -39], [-62, -41],
   [-65, -45], [-67, -50], [-68, -54], [-71, -54], [-74, -50], [-74, -44],
   [-72, -37], [-71, -30], [-70, -20], [-70, -18], [-75, -15], [-77, -12],
   [-80, -5], [-80, 1], [-77, 4]],
  // África
  [[-6, 35], [0, 36], [10, 37], [11, 34], [20, 32], [30, 31], [32, 31],
   [35, 28], [38, 22], [40, 15], [43, 12], [48, 11], [51, 12], [48, 5],
   [42, -2], [40, -10], [39, -18], [36, -22], [33, -26], [28, -33],
   [20, -35], [17, -32], [15, -27], [12, -18], [13, -12], [9, -1], [9, 4],
   [2, 6], [-3, 5], [-8, 5], [-13, 8], [-17, 15], [-17, 21], [-15, 25],
   [-10, 29]],
  // Madagascar
  [[44, -16], [49, -14], [50, -18], [47, -24], [45, -25], [44, -20]],
  // Eurásia (Europa + Ásia num contorno só)
  [[-9, 37], [-9, 43], [-2, 44], [-1, 46], [-5, 48], [0, 50], [3, 52],
   [7, 54], [8, 57], [10, 59], [5, 60], [6, 63], [11, 66], [15, 69],
   [21, 70], [28, 71], [35, 65], [45, 68], [60, 69], [75, 72], [90, 75],
   [105, 77], [120, 73], [140, 72], [160, 70], [178, 66], [170, 60],
   [162, 60], [158, 52], [142, 54], [141, 46], [135, 44], [130, 42],
   [127, 40], [126, 38], [122, 38], [120, 34], [122, 31], [118, 25],
   [110, 20], [108, 15], [107, 9], [104, 8], [103, 2], [100, 6], [98, 10],
   [94, 17], [92, 22], [88, 22], [85, 19], [80, 15], [77, 8], [72, 20],
   [66, 25], [61, 25], [57, 27], [52, 26], [50, 29], [48, 30], [50, 24],
   [55, 24], [59, 22], [55, 17], [45, 12], [43, 12], [39, 20], [35, 28],
   [34, 31], [36, 36], [30, 36], [27, 37], [23, 37], [22, 40], [19, 42],
   [14, 45], [14, 42], [16, 40], [18, 40], [16, 38], [15, 40], [10, 44],
   [7, 44], [3, 43], [3, 42], [0, 39], [-2, 37], [-6, 36]],
  // Reino Unido e Irlanda
  [[-5, 50], [-3, 53], [-5, 55], [-3, 58], [-1, 57], [0, 53], [1, 51], [-2, 50]],
  [[-10, 52], [-6, 52], [-6, 55], [-8, 55], [-10, 54]],
  // Islândia
  [[-22, 64], [-15, 64], [-14, 66], [-20, 66], [-22, 65]],
  // Japão
  [[130, 31], [133, 34], [137, 35], [140, 36], [141, 40], [142, 44],
   [140, 45], [139, 39], [135, 34], [131, 33]],
  // Filipinas
  [[120, 18], [122, 16], [121, 13], [122, 10], [120, 13]],
  // Indonésia / Nova Guiné (ilhas principais, simplificado)
  [[95, 5], [100, 0], [104, -3], [106, -6], [102, -4], [97, 2]],
  [[106, -6], [114, -7], [114, -9], [106, -8]],
  [[109, 1], [113, 4], [117, 6], [119, 1], [116, -3], [110, -3]],
  [[131, -1], [138, -2], [146, -6], [150, -9], [147, -9], [140, -8], [133, -4]],
  // Austrália
  [[114, -22], [113, -26], [115, -34], [118, -35], [124, -33], [130, -32],
   [135, -35], [138, -36], [140, -38], [145, -38], [150, -37], [153, -30],
   [153, -25], [151, -20], [149, -18], [146, -15], [142, -11], [142, -14],
   [141, -18], [136, -15], [136, -12], [132, -11], [130, -13], [126, -14],
   [122, -17], [118, -20]],
  // Nova Zelândia
  [[173, -35], [176, -38], [178, -38], [175, -41], [174, -41], [173, -39]],
  [[167, -46], [170, -44], [173, -42], [174, -42], [171, -42], [168, -44]],
  // Cuba
  [[-85, 23], [-80, 23], [-75, 20], [-74, 20], [-80, 22], [-85, 22]],
];

export const WORLD_OUTLINE_PATHS: string[] = WORLD_OUTLINES_LNG_LAT.map(
  (outline) =>
    outline
      .map(([lng, lat], index) => {
        const { x, y } = projectWorld(lat, lng);
        return `${index === 0 ? "M" : "L"}${x},${y}`;
      })
      .join(" ") + " Z",
);

// ------------------------------------------------------------- agrupamento
export interface MapEntry {
  id: string;
  name: string;
  city?: string | null;
  state?: string | null;
  country?: string | null;
}

export interface WorldPoint {
  key: string;
  city: string;
  country: string;
  region?: string;
  total: number;
  lat: number;
  lng: number;
  x: number;
  y: number;
}

export interface CountryGroup {
  country: string;
  total: number;
  cities: { city: string; region?: string; total: number }[];
}

export interface UnlocatedEntry {
  id: string;
  name: string;
  /** Cidade/UF/país como estão gravados (ou "cidade não informada"). */
  placeLabel: string;
}

export interface WorldMapSummary {
  points: WorldPoint[];
  byCountry: CountryGroup[];
  unlocated: UnlocatedEntry[];
  locatedTotal: number;
  total: number;
}

/** Agrupa registros por cidade exata conhecida; o resto fica sem localização. */
export function summarizeWorldMap(entries: MapEntry[]): WorldMapSummary {
  const byPlace = new Map<string, WorldPoint>();
  const unlocated: UnlocatedEntry[] = [];
  let locatedTotal = 0;
  for (const entry of entries) {
    const place = locateWorldCity(entry.city, entry.state, entry.country);
    if (!place) {
      const recorded = [entry.city, entry.state, entry.country]
        .map((v) => (typeof v === "string" ? v.trim() : ""))
        .filter(Boolean).join(" / ");
      unlocated.push({
        id: entry.id,
        name: entry.name,
        placeLabel: recorded || "cidade não informada",
      });
      continue;
    }
    locatedTotal += 1;
    const key = `${place.country}|${place.city}|${place.region ?? ""}`;
    const existing = byPlace.get(key);
    if (existing) existing.total += 1;
    else {
      const { x, y } = projectWorld(place.lat, place.lng);
      byPlace.set(key, {
        key, city: place.city, country: place.country, region: place.region,
        total: 1, lat: place.lat, lng: place.lng, x, y,
      });
    }
  }
  const points = [...byPlace.values()].sort(
    (a, b) => b.total - a.total || a.city.localeCompare(b.city, "pt-BR"),
  );
  const countries = new Map<string, CountryGroup>();
  for (const point of points) {
    let group = countries.get(point.country);
    if (!group) {
      group = { country: point.country, total: 0, cities: [] };
      countries.set(point.country, group);
    }
    group.total += point.total;
    group.cities.push({ city: point.city, region: point.region, total: point.total });
  }
  return {
    points,
    byCountry: [...countries.values()].sort(
      (a, b) => b.total - a.total || a.country.localeCompare(b.country, "pt-BR"),
    ),
    unlocated,
    locatedTotal,
    total: entries.length,
  };
}

// ------------------------------------------------------------------ vendas
export interface SaleLeadLike {
  id: string;
  companyName: string;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  status: string;
}

export interface SaleContractLike {
  id: string;
  leadId?: string | null;
  clientId?: string | null;
  city?: string | null;
  status: string;
}

export interface SaleClientLike {
  id: string;
  companyName: string;
  city?: string | null;
  state?: string | null;
  country?: string | null;
}

/**
 * Vendas por cidade: leads fechados + contratos gerados/fechados, sem
 * contar duas vezes a mesma venda (contrato de lead já fechado é a mesma
 * venda). Cidade do contrato, senão do cliente, senão do lead.
 * Rascunho e cancelado não são venda.
 */
export function buildSaleEntries(
  leads: SaleLeadLike[],
  contracts: SaleContractLike[],
  clients: SaleClientLike[],
): MapEntry[] {
  const leadById = new Map(leads.map((lead) => [lead.id, lead]));
  const clientById = new Map(clients.map((client) => [client.id, client]));
  const entries: MapEntry[] = [];
  const closedLeadIds = new Set<string>();

  for (const lead of leads) {
    if (lead.status !== "fechado") continue;
    closedLeadIds.add(lead.id);
    entries.push({
      id: `lead:${lead.id}`, name: lead.companyName,
      city: lead.city, state: lead.state, country: lead.country,
    });
  }

  for (const contract of contracts) {
    if (contract.status !== "gerado" && contract.status !== "fechado") continue;
    if (contract.leadId && closedLeadIds.has(contract.leadId)) continue;
    const lead = contract.leadId ? leadById.get(contract.leadId) : undefined;
    const client = contract.clientId ? clientById.get(contract.clientId) : undefined;
    entries.push({
      id: `contract:${contract.id}`,
      name: client?.companyName ?? lead?.companyName ?? "Contrato",
      city: contract.city?.trim() || client?.city || lead?.city,
      state: client?.state ?? lead?.state,
      country: client?.country ?? lead?.country,
    });
  }
  return entries;
}
