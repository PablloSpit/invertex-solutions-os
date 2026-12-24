import {
  canModule, type PermissionModule, type RolePermissionRow,
} from "./permissions.ts";
import type { AppRole } from "./types.ts";

/**
 * Busca global (Especificação Mestra §3/§6): registros reais existentes,
 * agrupados por entidade, respeitando a permissão de visualizar do papel.
 * A consulta ao banco é da rota /api/search/global (RLS do usuário);
 * aqui fica a lógica pura: termo, entidades permitidas, agrupamento.
 */

export type SearchEntity =
  | "lead" | "cliente" | "contrato" | "projeto" | "comercio" | "otimizacao"
  | "conhecimento";

export const SEARCH_ENTITY_LABELS: Record<SearchEntity, string> = {
  lead: "Leads",
  cliente: "Clientes",
  contrato: "Contratos",
  projeto: "Projetos",
  comercio: "Comércios Fideliza",
  otimizacao: "Otimização Google",
  conhecimento: "Base de conhecimento",
};

/** Módulo de permissão que libera cada entidade na busca. */
export const SEARCH_ENTITY_MODULE: Record<SearchEntity, PermissionModule> = {
  lead: "leads",
  cliente: "clientes",
  contrato: "contratos",
  projeto: "projetos",
  comercio: "fideliza",
  otimizacao: "otimizacao_google",
  conhecimento: "conhecimento",
};

export interface SearchResultItem {
  entity: SearchEntity;
  id: string;
  title: string;
  detail: string;
  href: string;
}

export interface SearchGroup {
  entity: SearchEntity;
  label: string;
  items: SearchResultItem[];
}

export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 80;
export const SEARCH_LIMIT_PER_ENTITY = 6;

/** Termo seguro para ilike: sem curingas nem sintaxe do PostgREST. */
export function sanitizeSearchTerm(raw: string): string {
  return raw.replace(/[%_,()\\*]/g, " ").replace(/\s+/g, " ").trim()
    .slice(0, SEARCH_MAX_LENGTH);
}

export function isSearchableTerm(term: string): boolean {
  return term.length >= SEARCH_MIN_LENGTH;
}

/** Entidades que o papel pode ver (admin_master vê todas). */
export function allowedSearchEntities(
  role: AppRole,
  overrides?: RolePermissionRow[],
): SearchEntity[] {
  return (Object.keys(SEARCH_ENTITY_MODULE) as SearchEntity[])
    .filter((entity) => canModule(role, SEARCH_ENTITY_MODULE[entity], "view", overrides));
}

/** Agrupa na ordem fixa das entidades, sem duplicar id e com limite. */
export function groupSearchResults(items: SearchResultItem[]): SearchGroup[] {
  const order = Object.keys(SEARCH_ENTITY_LABELS) as SearchEntity[];
  const groups: SearchGroup[] = [];
  for (const entity of order) {
    const seen = new Set<string>();
    const entityItems = items.filter((item) => {
      if (item.entity !== entity || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    }).slice(0, SEARCH_LIMIT_PER_ENTITY);
    if (entityItems.length) {
      groups.push({ entity, label: SEARCH_ENTITY_LABELS[entity], items: entityItems });
    }
  }
  return groups;
}

export function countSearchResults(groups: SearchGroup[]): number {
  return groups.reduce((sum, group) => sum + group.items.length, 0);
}
