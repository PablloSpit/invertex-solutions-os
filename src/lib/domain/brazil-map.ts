/**
 * Mapa do Brasil do Dashboard: contorno simplificado embutido (sem CDN,
 * sem biblioteca) e tabela local pequena de coordenadas de capitais e
 * cidades conhecidas. Lead cuja cidade não está na tabela NÃO ganha ponto
 * inventado: vai para a lista "sem localização no mapa".
 */

export interface BrazilPlace {
  city: string;
  uf: string;
  lat: number;
  lng: number;
}

/** Capitais (27) + cidades conhecidas onde a prospecção costuma cair. */
export const BRAZIL_PLACES: BrazilPlace[] = [
  // Capitais
  { city: "Rio Branco", uf: "AC", lat: -9.97, lng: -67.81 },
  { city: "Maceió", uf: "AL", lat: -9.67, lng: -35.74 },
  { city: "Macapá", uf: "AP", lat: 0.03, lng: -51.07 },
  { city: "Manaus", uf: "AM", lat: -3.12, lng: -60.02 },
  { city: "Salvador", uf: "BA", lat: -12.97, lng: -38.5 },
  { city: "Fortaleza", uf: "CE", lat: -3.73, lng: -38.52 },
  { city: "Brasília", uf: "DF", lat: -15.79, lng: -47.88 },
  { city: "Vitória", uf: "ES", lat: -20.32, lng: -40.34 },
  { city: "Goiânia", uf: "GO", lat: -16.69, lng: -49.26 },
  { city: "São Luís", uf: "MA", lat: -2.53, lng: -44.3 },
  { city: "Cuiabá", uf: "MT", lat: -15.6, lng: -56.1 },
  { city: "Campo Grande", uf: "MS", lat: -20.47, lng: -54.62 },
  { city: "Belo Horizonte", uf: "MG", lat: -19.92, lng: -43.94 },
  { city: "Belém", uf: "PA", lat: -1.46, lng: -48.49 },
  { city: "João Pessoa", uf: "PB", lat: -7.12, lng: -34.86 },
  { city: "Curitiba", uf: "PR", lat: -25.43, lng: -49.27 },
  { city: "Recife", uf: "PE", lat: -8.05, lng: -34.88 },
  { city: "Teresina", uf: "PI", lat: -5.09, lng: -42.8 },
  { city: "Rio de Janeiro", uf: "RJ", lat: -22.91, lng: -43.17 },
  { city: "Natal", uf: "RN", lat: -5.79, lng: -35.21 },
  { city: "Porto Alegre", uf: "RS", lat: -30.03, lng: -51.23 },
  { city: "Porto Velho", uf: "RO", lat: -8.76, lng: -63.9 },
  { city: "Boa Vista", uf: "RR", lat: 2.82, lng: -60.67 },
  { city: "Florianópolis", uf: "SC", lat: -27.6, lng: -48.55 },
  { city: "São Paulo", uf: "SP", lat: -23.55, lng: -46.63 },
  { city: "Aracaju", uf: "SE", lat: -10.95, lng: -37.07 },
  { city: "Palmas", uf: "TO", lat: -10.25, lng: -48.32 },
  // Cidades conhecidas fora das capitais
  { city: "São José dos Campos", uf: "SP", lat: -23.22, lng: -45.9 },
  { city: "Jacareí", uf: "SP", lat: -23.3, lng: -45.97 },
  { city: "Campinas", uf: "SP", lat: -22.91, lng: -47.06 },
  { city: "Santos", uf: "SP", lat: -23.96, lng: -46.33 },
  { city: "Guarulhos", uf: "SP", lat: -23.45, lng: -46.53 },
  { city: "Osasco", uf: "SP", lat: -23.53, lng: -46.79 },
  { city: "Santo André", uf: "SP", lat: -23.66, lng: -46.53 },
  { city: "São Bernardo do Campo", uf: "SP", lat: -23.69, lng: -46.55 },
  { city: "Sorocaba", uf: "SP", lat: -23.5, lng: -47.52 },
  { city: "Ribeirão Preto", uf: "SP", lat: -21.17, lng: -47.81 },
  { city: "São José do Rio Preto", uf: "SP", lat: -20.81, lng: -49.38 },
  { city: "Taubaté", uf: "SP", lat: -23.02, lng: -45.56 },
  { city: "Uberlândia", uf: "MG", lat: -18.91, lng: -48.26 },
  { city: "Juiz de Fora", uf: "MG", lat: -21.76, lng: -43.35 },
  { city: "Contagem", uf: "MG", lat: -19.93, lng: -44.05 },
  { city: "Niterói", uf: "RJ", lat: -22.88, lng: -43.1 },
  { city: "Duque de Caxias", uf: "RJ", lat: -22.79, lng: -43.31 },
  { city: "Nova Iguaçu", uf: "RJ", lat: -22.76, lng: -43.45 },
  { city: "Londrina", uf: "PR", lat: -23.3, lng: -51.16 },
  { city: "Maringá", uf: "PR", lat: -23.42, lng: -51.93 },
  { city: "Joinville", uf: "SC", lat: -26.3, lng: -48.85 },
  { city: "Blumenau", uf: "SC", lat: -26.92, lng: -49.07 },
  { city: "Caxias do Sul", uf: "RS", lat: -29.17, lng: -51.18 },
  { city: "Pelotas", uf: "RS", lat: -31.77, lng: -52.34 },
  { city: "Santa Maria", uf: "RS", lat: -29.68, lng: -53.81 },
  { city: "Feira de Santana", uf: "BA", lat: -12.27, lng: -38.97 },
  { city: "Vitória da Conquista", uf: "BA", lat: -14.86, lng: -40.84 },
  { city: "Campina Grande", uf: "PB", lat: -7.23, lng: -35.88 },
  { city: "Caruaru", uf: "PE", lat: -8.28, lng: -35.98 },
  { city: "Petrolina", uf: "PE", lat: -9.39, lng: -40.5 },
  { city: "Mossoró", uf: "RN", lat: -5.19, lng: -37.34 },
  { city: "Imperatriz", uf: "MA", lat: -5.53, lng: -47.49 },
  { city: "Anápolis", uf: "GO", lat: -16.33, lng: -48.95 },
  { city: "Aparecida de Goiânia", uf: "GO", lat: -16.82, lng: -49.25 },
  { city: "Dourados", uf: "MS", lat: -22.22, lng: -54.81 },
  { city: "Rondonópolis", uf: "MT", lat: -16.47, lng: -54.64 },
  { city: "Sinop", uf: "MT", lat: -11.86, lng: -55.51 },
  { city: "Ji-Paraná", uf: "RO", lat: -10.88, lng: -61.95 },
  { city: "Santarém", uf: "PA", lat: -2.44, lng: -54.71 },
  { city: "Marabá", uf: "PA", lat: -5.37, lng: -49.12 },
  { city: "Araguaína", uf: "TO", lat: -7.19, lng: -48.2 },
];

const UF_BY_STATE_NAME: Record<string, string> = {
  acre: "AC", alagoas: "AL", amapa: "AP", amazonas: "AM", bahia: "BA",
  ceara: "CE", "distrito federal": "DF", "espirito santo": "ES", goias: "GO",
  maranhao: "MA", "mato grosso": "MT", "mato grosso do sul": "MS",
  "minas gerais": "MG", para: "PA", paraiba: "PB", parana: "PR",
  pernambuco: "PE", piaui: "PI", "rio de janeiro": "RJ",
  "rio grande do norte": "RN", "rio grande do sul": "RS", rondonia: "RO",
  roraima: "RR", "santa catarina": "SC", "sao paulo": "SP", sergipe: "SE",
  tocantins: "TO",
};

const normalizePlaceText = (value?: string | null): string =>
  (value ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** UF a partir de sigla ("SP") ou nome do estado ("São Paulo"); null se não reconhecer. */
export function normalizeUf(state?: string | null): string | null {
  const text = normalizePlaceText(state);
  if (!text) return null;
  if (/^[a-z]{2}$/.test(text)) {
    const uf = text.toUpperCase();
    return Object.values(UF_BY_STATE_NAME).includes(uf) ? uf : null;
  }
  return UF_BY_STATE_NAME[text] ?? null;
}

/**
 * Localiza a cidade do lead na tabela local. Aceita cidade com sufixo de UF
 * ("São Paulo - SP", "Jacareí/SP"). Com UF conhecida, a cidade precisa ser
 * daquela UF; sem UF, só aceita nome único na tabela. Não achou = null
 * (sem localização no mapa), nunca chuta coordenada.
 */
export function locateCity(
  city?: string | null,
  state?: string | null,
): BrazilPlace | null {
  let cityText = normalizePlaceText(city);
  let uf = normalizeUf(state);
  if (!cityText) return null;
  const suffix = cityText.match(/^(.*?)\s([a-z]{2})$/);
  if (suffix && !uf) {
    const suffixUf = normalizeUf(suffix[2]);
    if (suffixUf) {
      uf = suffixUf;
      cityText = suffix[1].trim();
    }
  }
  const matches = BRAZIL_PLACES.filter(
    (place) => normalizePlaceText(place.city) === cityText,
  );
  if (uf) return matches.find((place) => place.uf === uf) ?? null;
  return matches.length === 1 ? matches[0] : null;
}

// Projeção simples (equiretangular) sobre a caixa do Brasil.
export const BRAZIL_MAP_VIEWBOX = "0 0 400 400";
const LNG_MIN = -74.2, LNG_MAX = -34.6, LAT_MAX = 5.6, LAT_MIN = -33.9;

export function projectBrazil(lat: number, lng: number): { x: number; y: number } {
  return {
    x: Math.round(((lng - LNG_MIN) / (LNG_MAX - LNG_MIN)) * 400 * 10) / 10,
    y: Math.round(((LAT_MAX - lat) / (LAT_MAX - LAT_MIN)) * 400 * 10) / 10,
  };
}

/**
 * Contorno simplificado do Brasil em [lng, lat], desenhado à mão sobre os
 * extremos reais (Oiapoque, foz do Amazonas, Natal, Chuí, Acre, Roraima).
 * É ilustrativo para situar os pontos — não é fronteira oficial.
 */
const BRAZIL_OUTLINE_LNG_LAT: [number, number][] = [
  [-51.8, 4.4], [-50.2, 0.4], [-48.5, -0.8], [-44.0, -2.6], [-41.8, -2.9],
  [-38.5, -3.7], [-35.0, -5.8], [-34.8, -7.1], [-35.7, -9.6], [-37.0, -11.0],
  [-38.5, -13.0], [-39.0, -15.0], [-39.3, -17.5], [-40.5, -20.3], [-41.9, -22.9],
  [-45.4, -23.8], [-46.3, -24.1], [-48.6, -26.0], [-48.7, -28.5], [-49.7, -29.3],
  [-52.2, -32.0], [-53.4, -33.7], [-55.5, -30.9], [-57.6, -30.2], [-57.0, -27.3],
  [-54.6, -25.5], [-54.3, -24.0], [-57.7, -19.0], [-58.2, -17.5], [-60.0, -16.0],
  [-62.0, -13.5], [-65.3, -10.9], [-70.0, -11.0], [-73.0, -9.8], [-74.0, -7.5],
  [-72.0, -4.2], [-70.0, -4.2], [-69.9, -1.2], [-67.0, 1.2], [-66.8, 2.3],
  [-63.4, 4.6], [-60.7, 5.3], [-59.8, 4.5], [-59.0, 2.2], [-57.0, 1.9],
  [-54.0, 2.3], [-52.0, 2.2],
];

export const BRAZIL_OUTLINE_PATH: string =
  BRAZIL_OUTLINE_LNG_LAT
    .map(([lng, lat], index) => {
      const { x, y } = projectBrazil(lat, lng);
      return `${index === 0 ? "M" : "L"}${x},${y}`;
    })
    .join(" ") + " Z";

export interface MapPoint {
  city: string;
  uf: string;
  total: number;
  x: number;
  y: number;
}

export interface UnlocatedLead {
  id: string;
  companyName: string;
  /** Cidade/UF como estão gravados (ou "cidade não informada"). */
  placeLabel: string;
}

/** Agrupa leads por cidade conhecida; o resto vai para a lista sem localização. */
export function summarizeLeadMap(
  leads: { id: string; companyName: string; city?: string; state?: string }[],
): { points: MapPoint[]; unlocated: UnlocatedLead[]; locatedTotal: number } {
  const byPlace = new Map<string, MapPoint>();
  const unlocated: UnlocatedLead[] = [];
  let locatedTotal = 0;
  for (const lead of leads) {
    const place = locateCity(lead.city, lead.state);
    if (!place) {
      const recorded = [lead.city?.trim(), lead.state?.trim()]
        .filter(Boolean).join(" / ");
      unlocated.push({
        id: lead.id,
        companyName: lead.companyName,
        placeLabel: recorded || "cidade não informada",
      });
      continue;
    }
    locatedTotal += 1;
    const key = `${place.city}|${place.uf}`;
    const existing = byPlace.get(key);
    if (existing) existing.total += 1;
    else {
      const { x, y } = projectBrazil(place.lat, place.lng);
      byPlace.set(key, { city: place.city, uf: place.uf, total: 1, x, y });
    }
  }
  return {
    points: [...byPlace.values()].sort((a, b) => b.total - a.total),
    unlocated,
    locatedTotal,
  };
}
