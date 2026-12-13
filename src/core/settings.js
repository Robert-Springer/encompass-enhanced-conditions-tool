import { LIST_FIELDS, norm } from './columns.js';

const names = (arr) => (arr || []).map((o) => o?.name).filter((n) => n !== undefined && n !== null);

/**
 * Build validation lists from the instance's own condition types.
 * List endpoint returns id/title/active only (doc + observed), so each type is fetched by id to read `definitions`
 * (definitions shape: manage-enhanced-condition-types request example).
 */
export async function loadSettings(api) {
  const list = await api.listTypes();
  const types = [];
  for (const t of list) {
    const full = await api.getType(t.id);
    const defs = full?.definitions || {};
    types.push({
      id: t.id, title: t.title, active: t.active,
      lists: Object.fromEntries(Object.entries(LIST_FIELDS).map(([f, k]) => [f, names(defs[k])])),
    });
  }
  return indexSettings(types);
}

export function indexSettings(types) {
  const byTitle = new Map(types.map((t) => [norm(t.title), t]));
  return { types, byTitle };
}

export function listsFromCustomDefinitions(customDefinitions) {
  if (!customDefinitions) return null;
  return Object.fromEntries(Object.entries(LIST_FIELDS).map(([f, k]) => [f, names(customDefinitions[k])]));
}
