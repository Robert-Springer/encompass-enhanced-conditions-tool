import { COLUMNS, LIST_FIELDS, norm } from './columns.js';
import { listsFromCustomDefinitions } from './settings.js';

const ALNUM = /^[A-Za-z0-9]*$/; // doc: internalId/externalId "Alphanumeric, no special characters"
const isBlank = (v) => v === undefined || v === null || String(v).trim() === '';

function parseBool(v) {
  if (typeof v === 'boolean') return v;
  const s = norm(v);
  if (['true', 'yes', 'y', '1'].includes(s)) return true;
  if (['false', 'no', 'n', '0'].includes(s)) return false;
  return undefined;
}

/**
 * Validate a sheet row and convert to contract types. Returns { patch, errors, warnings }.
 * `patch` holds only non-blank sheet columns (blank = leave existing value alone on Overwrite).
 * List values are canonicalised to the instance's casing.
 */
export function validateRow(values, settings, { existing } = {}) {
  const errors = [], warnings = [], patch = {};
  if (isBlank(values.title)) errors.push('title is required');
  if (isBlank(values.conditionType)) errors.push('conditionType is required');
  const type = settings.byTitle.get(norm(values.conditionType));
  if (!isBlank(values.conditionType) && !type) errors.push(`conditionType "${values.conditionType}" is not a condition type on this instance`);
  if (type && type.active === false) warnings.push(`condition type "${type.title}" is inactive`);

  // When the template customises its type definition, its own customDefinitions govern the lists (contract: customizeTypeDefinition/customDefinitions).
  const custom = existing?.customizeTypeDefinition ? listsFromCustomDefinitions(existing.customDefinitions) : null;
  const lists = custom || type?.lists;

  for (const c of COLUMNS) {
    const v = values[c];
    if (isBlank(v)) continue;
    if (c === 'conditionType') { if (type) patch[c] = type.title; continue; }
    if (c in LIST_FIELDS) {
      const allowed = lists?.[c] || [];
      const hit = allowed.find((a) => norm(a) === norm(v));
      if (!lists) continue;
      if (!hit) errors.push(`${c} "${v}" is not an option for type "${type?.title}"${custom ? ' (template custom definitions)' : ''}`);
      else patch[c] = hit;
      continue;
    }
    if (c === 'daysToReceive') {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0) errors.push(`daysToReceive "${v}" must be a non-negative integer`); else patch[c] = n;
      continue;
    }
    if (c === 'active') {
      const b = parseBool(v);
      if (b === undefined) errors.push(`active "${v}" must be TRUE/FALSE`); else patch[c] = b;
      continue;
    }
    if (c === 'startDate' || c === 'endDate') {
      const d = new Date(v);
      if (Number.isNaN(d.getTime())) errors.push(`${c} "${v}" is not a valid date`); else patch[c] = d.toISOString();
      continue;
    }
    if (c === 'internalDescription' || c === 'externalDescription') { patch[c] = String(v); continue; } // free text kept verbatim
    const sv = String(v).trim();
    if ((c === 'internalId' || c === 'externalId') && !ALNUM.test(sv)) errors.push(`${c} "${sv}" must be alphanumeric (no special characters)`);
    patch[c] = sv;
  }
  if (patch.startDate && patch.endDate && patch.endDate < patch.startDate) errors.push('endDate is before startDate');
  return { patch, errors, warnings, type };
}
