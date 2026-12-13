import test from 'node:test';
import assert from 'node:assert/strict';
import { mockTransport, createApi, loadSettings, exportTemplates, buildWorkbook, parseWorkbook, buildPlan, executePlan, readOnly, COLUMNS } from '../src/core/index.js';

// Synthetic fixtures only. No instance data.
const defs = (c, p, s, r) => ({ categoryDefinitions: c.map((name) => ({ name })), priorToDefinitions: p.map((name) => ({ name })), sourceDefinitions: s.map((name) => ({ name })), recipientDefinitions: r.map((name) => ({ name })), trackingDefinitions: [] });
const types = [
  { id: 'T1', title: 'Underwriting', active: true, definitions: defs(['Income', 'Assets'], ['Approval', 'Funding'], ['Underwriter', 'Investor'], ['Internal', 'Borrower']) },
  { id: 'T2', title: 'Preliminary', active: true, definitions: defs(['Credit'], ['Docs'], ['Processor'], ['Internal']) },
];
const templates = [
  { id: 'A', title: 'ZZ Test Income Doc', conditionType: 'Underwriting', active: true, internalId: 'ZZ1', category: 'Income', priorTo: 'Approval', source: 'Underwriter', printDefinitions: ['InternalPrint'], allowDuplicate: false, owner: { entityId: 'R1', entityType: 'Role' }, assignedTo: [{ entityId: 'D1', entityType: 'DocumentTemplate' }], createdDate: '2024-01-01T00:00:00Z', lastModifiedDate: '2024-01-02T00:00:00Z' },
  { id: 'B', title: 'ZZ Test Credit Doc', conditionType: 'Preliminary', active: false, category: 'Credit', priorTo: 'Docs' },
];
const setup = () => { const t = mockTransport({ templates, types }); return { t, api: createApi(t) }; };
const sheet = (rows) => parseWorkbook(buildWorkbook(rows));

test('export -> import round trip produces only Match rows with no changes', async () => {
  const { api } = setup();
  const exported = await exportTemplates(api);
  assert.equal(exported.length, 2); // includes inactive
  const plan = await buildPlan({ rows: sheet(exported), existing: await api.listTemplates(), settings: await loadSettings(api), api });
  assert.deepEqual(plan.summary, { rows: 2, add: 0, match: 2, error: 0, ignoredExisting: 0 });
  assert.ok(plan.items.every((i) => i.changes.length === 0));
});

test('match is trimmed + case-insensitive; Overwrite merges only sheet columns and keeps id + other fields', async () => {
  const { api, t } = setup();
  const rows = sheet([{ title: '  zz test income DOC ', conditionType: 'underwriting', category: 'assets', priorTo: 'Funding', daysToReceive: 5 }]);
  const plan = await buildPlan({ rows, existing: await api.listTemplates(), settings: await loadSettings(api), api });
  assert.equal(plan.items[0].kind, 'Match');
  const log = await executePlan(plan, { api, mode: 'mock', decisions: new Map([[2, 'Overwrite']]) });
  assert.equal(log[0].action, 'Update'); assert.equal(log[0].httpStatus, 204); assert.equal(log[0].message, 'OK id=A');
  const patch = t.calls.find((c) => c.method === 'PATCH');
  assert.equal(patch.query.action, 'Update');
  assert.ok(Array.isArray(patch.body) && patch.body.length === 1);
  const b = patch.body[0];
  assert.equal(b.id, 'A'); assert.equal(b.category, 'Assets'); assert.equal(b.priorTo, 'Funding'); assert.equal(b.daysToReceive, 5);
  assert.deepEqual(b.printDefinitions, ['InternalPrint']); assert.deepEqual(b.owner, templates[0].owner); assert.deepEqual(b.assignedTo, templates[0].assignedTo);
  assert.equal(b.source, 'Underwriter'); // blank cell keeps existing value
  assert.equal(b.lastModifiedDate, undefined); assert.equal(b.createdDate, undefined);
});

test('default decision is Skip; no write is sent', async () => {
  const { api, t } = setup();
  const plan = await buildPlan({ rows: sheet([{ title: 'ZZ Test Credit Doc', conditionType: 'Preliminary', category: 'Credit' }]), existing: await api.listTemplates(), settings: await loadSettings(api), api });
  const log = await executePlan(plan, { api, mode: 'mock' });
  assert.equal(log[0].action, 'Skip');
  assert.equal(t.calls.filter((c) => c.method !== 'GET').length, 0);
});

test('new row is Add; invalid list values and duplicates are rejected before any write; never Remove', async () => {
  const { api, t } = setup();
  const rows = sheet([
    { title: 'ZZ New Synthetic', conditionType: 'Underwriting', category: 'Income', priorTo: 'Approval', source: 'Investor', recipient: 'Borrower', active: 'TRUE', internalId: 'ZZ9', startDate: '2027-01-01T00:00:00Z' },
    { title: 'ZZ Bad', conditionType: 'Underwriting', category: 'Credit' }, // Credit not on Underwriting
    { title: 'ZZ Bad2', conditionType: 'NoSuchType' },
    { title: 'zz new synthetic', conditionType: 'UNDERWRITING' }, // duplicate of row 2
    { title: 'ZZ Bad3', conditionType: 'Preliminary', internalId: 'ZZ-1', daysToReceive: 'x' },
  ]);
  const plan = await buildPlan({ rows, existing: await api.listTemplates(), settings: await loadSettings(api), api });
  assert.deepEqual(plan.items.map((i) => i.kind), ['Add', 'Error', 'Error', 'Error', 'Error']);
  assert.match(plan.items[1].errors[0], /category "Credit"/);
  assert.match(plan.items[3].errors[0], /duplicate of sheet row 2/);
  assert.equal(plan.items[4].errors.length, 2);
  const log = await executePlan(plan, { api, mode: 'mock' });
  assert.deepEqual(log.map((l) => l.action), ['Add', 'Rejected', 'Rejected', 'Rejected', 'Rejected']);
  const writes = t.calls.filter((c) => c.method !== 'GET');
  assert.equal(writes.length, 1); assert.equal(writes[0].query.action, 'Add');
  assert.equal(writes[0].body[0].conditionType, 'Underwriting'); assert.equal(writes[0].body[0].active, true);
  assert.equal(t.store.size, 3); // nothing removed
});

test('dry-run sends no write; read-only transport blocks writes; live requires allowWrites', async () => {
  const { t } = setup();
  const api = createApi(readOnly(t));
  const plan = await buildPlan({ rows: sheet([{ title: 'ZZ X', conditionType: 'Preliminary' }, { title: 'ZZ Test Income Doc', conditionType: 'Underwriting', daysToReceive: 3 }]), existing: await api.listTemplates(), settings: await loadSettings(api), api });
  const log = await executePlan(plan, { api, mode: 'dry-run', decisions: new Map([[3, 'Overwrite']]) });
  assert.deepEqual(log.map((l) => l.action), ['Add', 'Update']);
  assert.ok(log.every((l) => /DRY RUN/.test(l.message)));
  assert.equal(t.calls.filter((c) => c.method !== 'GET').length, 0);
  await assert.rejects(api.manageTemplates('Add', [{}]), /read-only/);
  await assert.rejects(executePlan(plan, { api, mode: 'live' }), /disabled/);
  await assert.rejects(api.manageTemplates('Remove', [{}]), /not allowed/);
});

test('sheet header contract', () => {
  const rows = parseWorkbook(buildWorkbook([]));
  assert.equal(rows.length, 0);
  assert.deepEqual(COLUMNS, ['title', 'conditionType', 'internalId', 'internalDescription', 'externalId', 'externalDescription', 'category', 'priorTo', 'daysToReceive', 'source', 'recipient', 'active', 'startDate', 'endDate']);
});

test('CRLF / trailing whitespace in existing text is not treated as a change and is preserved on Overwrite', async () => {
  const t = mockTransport({ templates: [{ id: 'C', title: 'ZZ Crlf', conditionType: 'Preliminary', internalDescription: 'Line one\r\nLine two\r\n', category: 'Credit' }], types });
  const api = createApi(t);
  const exported = await exportTemplates(api);
  const rows = sheet(exported.map((x) => ({ ...x, internalDescription: 'Line one\nLine two', daysToReceive: 2 })));
  const plan = await buildPlan({ rows, existing: await api.listTemplates(), settings: await loadSettings(api), api });
  assert.deepEqual(plan.items[0].changes.map((c) => c.field), ['daysToReceive']);
  await executePlan(plan, { api, mode: 'mock', decisions: new Map([[2, 'Overwrite']]) });
  assert.equal(t.store.get('C').internalDescription, 'Line one\r\nLine two\r\n');
  assert.equal(t.store.get('C').daysToReceive, 2);
});

test('Add: 204 with id-less Location resolves the new id by title + conditionType', async () => {
  const { api } = setup();
  const plan = await buildPlan({ rows: sheet([{ title: 'ZZ Brand New', conditionType: 'Preliminary', category: 'Credit' }]), existing: await api.listTemplates(), settings: await loadSettings(api), api });
  const log = await executePlan(plan, { api, mode: 'mock' });
  assert.equal(log[0].httpStatus, 204);
  assert.match(log[0].message, /^OK id=mock-\d+$/);
});

test('idFromLocation only returns a GUID when present', async () => {
  const { idFromLocation } = await import('../src/core/executor.js');
  assert.equal(idFromLocation('/v3/settings/loan/conditions/templates'), null);
  assert.equal(idFromLocation('/v3/settings/loan/conditions/templates/00000000-0000-4000-8000-000000000001'), '00000000-0000-4000-8000-000000000001');
});
