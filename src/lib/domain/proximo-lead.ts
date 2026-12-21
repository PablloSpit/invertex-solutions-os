/**
 * Próximo Lead — prospecção presencial a partir da localização atual.
 * Busca SOMENTE no Google Maps dentro de um raio de 1 a 14 km da posição
 * do aparelho (geolocation com permissão), monta a rota estratégica
 * ordenando as paradas e gera o script de abordagem de cada
 * estabelecimento a partir do Perfil Google registrado na busca.
 * Produto foco: plaquinha NFC de avaliação; perfil precário/desatualizado
 * recebe oferta de NFC + Otimização Google. Nada é inventado: observação
 * só entra no script quando o dado foi registrado pela busca.
 */

export interface GeoPoint { lat: number; lng: number }

/** Destino final da rota (ex.: Casa): a última parada é a mais perto dele. */
/** Ícones dos destaques de destino (escolhidos ao salvar). */
export const DESTINATION_ICONS = [
  "casa", "trabalho", "familia", "academia", "mercado", "escola", "igreja", "outro",
] as const;
export type DestinationIcon = (typeof DESTINATION_ICONS)[number];

export const DESTINATION_ICON_LABELS: Record<DestinationIcon, string> = {
  casa: "Casa",
  trabalho: "Trabalho",
  familia: "Família",
  academia: "Academia",
  mercado: "Mercado",
  escola: "Escola",
  igreja: "Igreja",
  outro: "Outro",
};

export function normalizeDestinationIcon(value: unknown): DestinationIcon {
  return DESTINATION_ICONS.includes(value as DestinationIcon)
    ? (value as DestinationIcon)
    : "outro";
}

/** Sugere o ícone pelo nome escrito (Casa, Trabalho, Casa da avó…). */
export function suggestDestinationIcon(label: string): DestinationIcon {
  const text = label.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/trabalho|empresa|escritorio|loja/.test(text)) return "trabalho";
  if (/avo|mae|pai|familia|tia|tio|irma/.test(text)) return "familia";
  if (/academia|treino/.test(text)) return "academia";
  if (/mercado|supermercado|feira/.test(text)) return "mercado";
  if (/escola|faculdade|curso/.test(text)) return "escola";
  if (/igreja|culto|missa/.test(text)) return "igreja";
  if (/casa|lar|apartamento/.test(text)) return "casa";
  return "outro";
}

export interface FinalDestination {
  label: string;
  address: string;
  coords: GeoPoint | null;
  icon?: DestinationIcon;
}

/** Destino salvo como destaque clicável (Casa, Trabalho, Casa da avó…). */
export interface SavedDestination extends FinalDestination {
  id: string;
}

export interface ProximoLeadInput {
  niche: string;
  /** Raio da busca em km: 1 a 14. */
  radiusKm: number;
  quantity: number;
  origin: GeoPoint | null;
  /** Destino final opcional: rota termina na parada mais perto dele. */
  destination?: FinalDestination | null;
}

export function validCoords(point: GeoPoint | null | undefined): point is GeoPoint {
  return !!point && Number.isFinite(point.lat) && Number.isFinite(point.lng) &&
    Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180;
}

/** Destino final válido: endereço escrito ou coordenadas capturadas. */
export function validateFinalDestination(destination: FinalDestination | null | undefined): string | null {
  if (!destination) return null;
  if (!destination.address.trim() && !validCoords(destination.coords)) {
    return "Informe o endereço do destino final ou use sua localização atual como destino.";
  }
  if (destination.coords && !validCoords(destination.coords)) {
    return "Coordenadas do destino final inválidas. Localize o endereço de novo.";
  }
  return null;
}

/** Destaque salvo precisa de nome (Casa, Trabalho…) e endereço/coordenadas. */
export function validateSavedDestination(destination: FinalDestination): string | null {
  if (!destination.label.trim()) return "Dê um nome ao destino salvo (ex.: Casa, Trabalho, Casa da avó).";
  return validateFinalDestination(destination);
}

/** Lê o destino final gravado nos filtros da tarefa, se houver. */
export function destinationFromFilters(
  filters: Record<string, unknown> | null | undefined,
): FinalDestination | null {
  const raw = filters?.destino_final;
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  const lat = typeof item.lat === "number" ? item.lat : null;
  const lng = typeof item.lng === "number" ? item.lng : null;
  const destination: FinalDestination = {
    label: typeof item.label === "string" && item.label.trim() ? item.label : "Destino final",
    icon: normalizeDestinationIcon(item.icon),
    address: typeof item.address === "string" ? item.address : "",
    coords: lat != null && lng != null && validCoords({ lat, lng }) ? { lat, lng } : null,
  };
  return validateFinalDestination(destination) ? null : destination;
}

/** Primeiro resultado do geocodificador (Nominatim) em coordenadas, se válido. */
export function parseGeocodeResult(payload: unknown): GeoPoint | null {
  if (!Array.isArray(payload) || payload.length === 0) return null;
  const first = payload[0] as Record<string, unknown>;
  const lat = Number(first?.lat);
  const lng = Number(first?.lon);
  return validCoords({ lat, lng }) ? { lat, lng } : null;
}

export const PROXIMO_RADIUS_MIN_KM = 1;
export const PROXIMO_RADIUS_MAX_KM = 14;

export function validateProximoLead(input: ProximoLeadInput): string | null {
  if (!input.niche.trim()) return "Informe o nicho do Próximo Lead.";
  if (!Number.isFinite(input.radiusKm) ||
      input.radiusKm < PROXIMO_RADIUS_MIN_KM || input.radiusKm > PROXIMO_RADIUS_MAX_KM) {
    return "Raio deve ficar entre 1 e 14 km.";
  }
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 30) {
    return "Quantidade deve ser de 1 a 30 estabelecimentos por busca.";
  }
  if (!validCoords(input.origin)) {
    return "Ative a localização atual para buscar perto de você.";
  }
  return validateFinalDestination(input.destination);
}

/** Filtros gravados na tarefa da fila (search_tasks.filters). */
export function buildProximoLeadTaskFilters(input: ProximoLeadInput): Record<string, unknown> {
  return {
    proximo_lead: true,
    objetivo:
      "Prospecção presencial: estabelecimentos do Google Maps dentro do raio da localização " +
      "atual, para visita com plaquinha NFC de avaliação (foco) e Otimização Google quando o perfil estiver precário.",
    fonte_unica: "google_maps",
    latitude: input.origin?.lat ?? null,
    longitude: input.origin?.lng ?? null,
    raio_km: input.radiusKm,
    produto_foco: "placa_nfc_avaliacao",
    perfil_precario_ofertar: ["placa_nfc_avaliacao", "otimizacao_google"],
    registrar_coordenadas: true,
    registrar_endereco: true,
    registrar_avaliacoes_e_nota: true,
    registrar_fotos_e_problemas: true,
    marcar_origem_proximo_lead: true,
    destino_final: input.destination
      ? {
          label: input.destination.label.trim() || "Destino final",
          icon: normalizeDestinationIcon(input.destination.icon),
          address: input.destination.address.trim(),
          lat: input.destination.coords?.lat ?? null,
          lng: input.destination.coords?.lng ?? null,
        }
      : null,
    atividade_max_dias: null,
    contato_obrigatorio: false,
    anti_repeticao: true,
    excluir_ja_existentes: true,
    consultar_chaves_antes_de_devolver: true,
    aprovacao_manual: true,
    regra:
      `Google Maps: ${input.niche.trim()} num raio de ${input.radiusKm} km da localização ` +
      `(${input.origin?.lat}, ${input.origin?.lng}). Só estabelecimento dentro do raio, com ` +
      "coordenadas em otherLinks (lat, lng), endereço, avaliações, nota, fotos e problemas " +
      "do Perfil Google quando existirem de verdade. Foco plaquinha NFC de avaliação; " +
      "perfil precário/desatualizado também é alvo de Otimização Google.",
  };
}

/** Distância em km entre dois pontos (haversine). */
export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Coordenadas registradas pela busca em otherLinks (lat/lng), se houver. */
export function leadCoords(lead: {
  otherLinks?: Record<string, unknown> | null;
}): GeoPoint | null {
  const lat = lead.otherLinks?.lat ?? lead.otherLinks?.latitude;
  const lng = lead.otherLinks?.lng ?? lead.otherLinks?.longitude;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

export interface RouteStop<T> {
  lead: T;
  coords: GeoPoint | null;
  /** Distância da parada anterior (ou da origem) em km; null sem coordenadas. */
  legKm: number | null;
  /** Distância acumulada da rota até esta parada em km. */
  totalKm: number | null;
  /** Distância desta parada até o destino final em km; null sem destino/coordenadas. */
  toDestinationKm: number | null;
  /** Última parada com coordenadas: a mais perto do destino final. */
  isLastNearDestination: boolean;
}

/**
 * Rota estratégica: vizinho mais próximo a partir da localização atual —
 * cada próxima parada é a mais perto da anterior, sem voltar caminho.
 * Lead sem coordenadas vai para o fim, sem distância inventada.
 */
export function planRoute<T extends { otherLinks?: Record<string, unknown> | null }>(
  origin: GeoPoint,
  leads: T[],
  destination?: FinalDestination | null,
): RouteStop<T>[] {
  const withCoords = leads
    .map((lead) => ({ lead, coords: leadCoords(lead) }))
    .filter((item): item is { lead: T; coords: GeoPoint } => item.coords != null);
  const withoutCoords = leads.filter((lead) => leadCoords(lead) == null);
  const stops: RouteStop<T>[] = [];
  let current = origin;
  let total = 0;
  const remaining = [...withCoords];
  // Com destino final, a parada mais perto dele fica reservada para o fim:
  // terminou as visitas, é dali que volta para casa/trabalho.
  let reservedLast: { lead: T; coords: GeoPoint } | null = null;
  if (validCoords(destination?.coords) && remaining.length > 1) {
    let bestIndex = 0;
    let bestKm = Infinity;
    remaining.forEach((item, index) => {
      const km = distanceKm(item.coords, destination.coords as GeoPoint);
      if (km < bestKm) { bestKm = km; bestIndex = index; }
    });
    [reservedLast] = remaining.splice(bestIndex, 1);
  }
  while (remaining.length > 0) {
    let bestIndex = 0;
    let bestKm = Infinity;
    remaining.forEach((item, index) => {
      const km = distanceKm(current, item.coords);
      if (km < bestKm) { bestKm = km; bestIndex = index; }
    });
    const [next] = remaining.splice(bestIndex, 1);
    total += bestKm;
    stops.push({
      lead: next.lead, coords: next.coords, legKm: bestKm, totalKm: total,
      toDestinationKm: validCoords(destination?.coords)
        ? distanceKm(next.coords, destination.coords) : null,
      isLastNearDestination: false,
    });
    current = next.coords;
  }
  if (reservedLast) {
    const legKm = distanceKm(current, reservedLast.coords);
    total += legKm;
    stops.push({
      lead: reservedLast.lead, coords: reservedLast.coords, legKm, totalKm: total,
      toDestinationKm: distanceKm(reservedLast.coords, destination?.coords as GeoPoint),
      isLastNearDestination: true,
    });
  } else if (validCoords(destination?.coords) && stops.length > 0) {
    stops[stops.length - 1].isLastNearDestination = true;
  }
  for (const lead of withoutCoords) {
    stops.push({
      lead, coords: null, legKm: null, totalKm: null,
      toDestinationKm: null, isLastNearDestination: false,
    });
  }
  return stops;
}

/**
 * Rota completa no Google Maps (origem + paradas na ordem). Com destino
 * final, ele vira o ponto de chegada (coordenadas ou endereço escrito) e
 * todas as paradas entram como pontos de passagem.
 */
export function googleMapsRouteUrl(
  origin: GeoPoint,
  stops: GeoPoint[],
  destination?: FinalDestination | null,
): string {
  const params = new URLSearchParams({
    api: "1",
    origin: `${origin.lat},${origin.lng}`,
    travelmode: "driving",
  });
  const finalPoint = validCoords(destination?.coords)
    ? `${destination.coords.lat},${destination.coords.lng}`
    : destination?.address.trim() || null;
  if (finalPoint) {
    params.set("destination", finalPoint);
    const waypoints = stops.slice(0, 9);
    if (waypoints.length > 0) {
      params.set("waypoints", waypoints.map((p) => `${p.lat},${p.lng}`).join("|"));
    }
  } else if (stops.length > 0) {
    params.set("destination", `${stops[stops.length - 1].lat},${stops[stops.length - 1].lng}`);
    const waypoints = stops.slice(0, -1).slice(0, 9);
    if (waypoints.length > 0) {
      params.set("waypoints", waypoints.map((p) => `${p.lat},${p.lng}`).join("|"));
    }
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/** Navegação até uma parada no Waze. */
export function wazeUrl(point: GeoPoint): string {
  return `https://waze.com/ul?ll=${point.lat}%2C${point.lng}&navigate=yes`;
}

export interface ProfileSnapshot {
  reviews: number | null;
  rating: number | null;
  photos: number | null;
  incomplete: boolean;
  outdatedPhotos: boolean;
  problems: string[];
}

/** Snapshot do Perfil Google registrado pela busca (só dado real). */
export function profileSnapshot(lead: {
  otherLinks?: Record<string, unknown> | null;
}): ProfileSnapshot {
  const links = lead.otherLinks ?? {};
  const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
  return {
    reviews: num(links.avaliacoes),
    rating: num(links.nota),
    photos: num(links.fotos),
    incomplete: links.perfil_incompleto === true,
    outdatedPhotos: links.fotos_desatualizadas === true,
    problems: Array.isArray(links.problemas)
      ? links.problemas.filter((p): p is string => typeof p === "string" && p.trim().length > 0)
      : [],
  };
}

/**
 * Perfil precário/desatualizado pelos dados registrados: incompleto, fotos
 * desatualizadas, problemas apontados, pouquíssimas fotos ou nota baixa.
 * Sem dado registrado, não afirma precariedade.
 */
export function isPrecariousProfile(snapshot: ProfileSnapshot): boolean {
  return snapshot.incomplete || snapshot.outdatedPhotos || snapshot.problems.length > 0 ||
    (snapshot.photos != null && snapshot.photos <= 3) ||
    (snapshot.rating != null && snapshot.rating < 4);
}

export type IdealProduct = "nfc" | "nfc_otimizacao";

export function idealProduct(snapshot: ProfileSnapshot): IdealProduct {
  return isPrecariousProfile(snapshot) ? "nfc_otimizacao" : "nfc";
}

export const IDEAL_PRODUCT_LABELS: Record<IdealProduct, string> = {
  nfc: "Plaquinha NFC de avaliação",
  nfc_otimizacao: "Plaquinha NFC + Otimização Google",
};

/**
 * Script de abordagem presencial por estabelecimento, montado só com o
 * que foi registrado do Perfil Google. Assinatura só com o nome de quem
 * visita — nenhum nome de empresa.
 */
export function buildApproachScript(input: {
  companyName: string;
  niche?: string | null;
  snapshot: ProfileSnapshot;
  senderName: string;
}): string {
  const { companyName, snapshot, senderName } = input;
  const product = idealProduct(snapshot);
  const observations: string[] = [];
  if (snapshot.reviews != null) {
    observations.push(snapshot.reviews === 0
      ? "vocês ainda não têm avaliações no Google"
      : `vocês têm só ${snapshot.reviews} ${snapshot.reviews === 1 ? "avaliação" : "avaliações"} no Google`);
  }
  if (snapshot.rating != null && snapshot.rating < 4) {
    observations.push(`a nota de vocês está em ${snapshot.rating.toLocaleString("pt-BR")}`);
  }
  if (snapshot.photos != null && snapshot.photos <= 3) {
    observations.push(snapshot.photos === 0
      ? "o perfil está sem foto do estabelecimento"
      : `o perfil tem só ${snapshot.photos} ${snapshot.photos === 1 ? "foto" : "fotos"}`);
  }
  if (snapshot.outdatedPhotos) observations.push("as fotos do perfil estão desatualizadas");
  if (snapshot.incomplete) observations.push("o perfil está incompleto");
  for (const problem of snapshot.problems.slice(0, 2)) observations.push(problem);
  const opening = observations.length > 0
    ? `Vi no Google que ${observations.join(" e ")}.`
    : "Vi o perfil de vocês no Google e passei aqui rapidinho.";
  const offer = product === "nfc_otimizacao"
    ? "Eu trabalho com duas coisas que resolvem isso: a plaquinha NFC de avaliação — o cliente encosta o celular no balcão e avalia na hora, sem procurar nada — e a otimização do Perfil Google, para deixar fotos, informações e apresentação do jeito certo para quem procura vocês."
    : "Eu trabalho com a plaquinha NFC de avaliação: ela fica no balcão, o cliente encosta o celular e cai direto na avaliação do Google, sem procurar nada. É o jeito mais rápido de aumentar as avaliações de vocês.";
  return [
    `Abordagem — ${companyName}`,
    `Abertura: "Boa tarde, tudo bem? Eu sou o ${senderName}. ${opening}"`,
    `Oferta (${IDEAL_PRODUCT_LABELS[product]}): "${offer}"`,
    "Demonstração: encostar o celular na plaquinha e mostrar a tela de avaliação abrindo na hora.",
    "Objeção 'já peço avaliação': \"Pedir funciona, mas o cliente esquece no caminho. Com a plaquinha ele avalia aqui, na hora, em segundos.\"",
    "Fechamento: \"Consigo deixar a plaquinha instalada hoje e vocês já começam a colher avaliação de quem passar. Posso mostrar como fica aqui no balcão?\"",
  ].join("\n");
}

export function formatKm(km: number | null): string {
  if (km == null) return "sem coordenadas";
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`;
}

/** Projeta pontos geográficos num viewBox do mapa esquemático da rota. */
export function projectRoutePoints(
  points: GeoPoint[], width = 640, height = 420, padding = 44,
): { x: number; y: number }[] {
  const valid = points.filter(validCoords);
  if (valid.length === 0) return [];
  const lats = valid.map((p) => p.lat); const lngs = valid.map((p) => p.lng);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const spanLat = Math.max(maxLat - minLat, 0.004);
  const spanLng = Math.max(maxLng - minLng, 0.004);
  const scale = Math.min((width - padding * 2) / spanLng, (height - padding * 2) / spanLat);
  const offsetX = (width - spanLng * scale) / 2;
  const offsetY = (height - spanLat * scale) / 2;
  return points.map((p) => ({
    x: offsetX + (p.lng - minLng) * scale,
    y: height - (offsetY + (p.lat - minLat) * scale),
  }));
}

/** Próxima parada não visitada; -1 quando a rota terminou. */
export function nextStopIndex(total: number, visited: ReadonlySet<number> | number[]): number {
  const done = visited instanceof Set ? visited : new Set(visited);
  for (let i = 0; i < total; i++) if (!done.has(i)) return i;
  return -1;
}

/** Progresso da rota para a barra e o botão Próxima parada. */
export function routeProgress(total: number, visitedCount: number) {
  const done = Math.min(Math.max(visitedCount, 0), total);
  return { done, remaining: total - done, percent: total ? Math.round((done / total) * 100) : 0, finished: total > 0 && done >= total };
}
