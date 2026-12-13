#!/usr/bin/env node
// CLI for standalone dev mode. Usage: node src/cli/main.js <export|settings|plan|import> [options]
import fs from 'node:fs';
import path from 'node:path';
import { getPasswordGrantToken, devInstanceId } from '../auth/passwordGrant.js';
import {
  fetchTransport, readOnly, createApi, loadSettings, exportTemplates, buildWorkbook, parseWorkbook,
  buildPlan, executePlan, logToCsv, buildLogWorkbook, COLUMNS,
} from '../core/index.js';

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i === -1 ? def : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const EXPORTS = path.join(ROOT, 'exports'); // git-ignored

async function liveApi({ allowWrites = false } = {}) {
  let cached;
  const getToken = async () => (cached ??= (await getPasswordGrantToken()).accessToken); // memory only
  const t = fetchTransport({ getToken });
  return createApi(allowWrites ? t : readOnly(t));
}

async function main() {
  if (cmd === 'export') {
    const api = await liveApi();
    const templates = await exportTemplates(api, { onProgress: (i, n) => process.stderr.write(`\rread ${i}/${n}`) });
    process.stderr.write('\n');
    fs.mkdirSync(EXPORTS, { recursive: true });
    const out = opt('out', path.join(EXPORTS, `enhanced-condition-templates-${devInstanceId()}-${new Date().toLocaleDateString('en-CA')}.xlsx`));
    fs.writeFileSync(out, Buffer.from(buildWorkbook(templates, { meta: { instanceId: devInstanceId(), exportedAt: new Date().toISOString(), count: templates.length, matchKey: 'title + conditionType (trimmed, case-insensitive)' } })));
    const populated = Object.fromEntries(COLUMNS.map((c) => [c, templates.filter((t) => t[c] !== undefined && t[c] !== null && t[c] !== '').length]));
    console.log(JSON.stringify({ file: out, count: templates.length, populatedPerColumn: populated }, null, 2));
  } else if (cmd === 'settings') {
    const s = await loadSettings(await liveApi());
    console.log(JSON.stringify(s.types.map((t) => ({ title: t.title, active: t.active, counts: Object.fromEntries(Object.entries(t.lists).map(([k, v]) => [k, v.length])) })), null, 2));
  } else if (cmd === 'plan' || cmd === 'import') {
    const file = opt('in'); if (!file || file === true) throw new Error('--in <file.xlsx> required');
    const mode = cmd === 'plan' ? 'plan' : opt('mode', 'dry-run');
    if (mode === 'live') {
      if (opt('approved') !== true || process.env.ENCOMPASS_ALLOW_WRITES !== '1') throw new Error('Live mode needs --approved and ENCOMPASS_ALLOW_WRITES=1 (only after explicit approval).');
    }
    const api = await liveApi({ allowWrites: mode === 'live' });
    const rows = parseWorkbook(fs.readFileSync(file));
    const [settings, existing] = await Promise.all([loadSettings(api), api.listTemplates()]);
    const plan = await buildPlan({ rows, existing, settings, api });
    console.log(JSON.stringify(plan.summary));
    for (const i of plan.items) console.log(`row ${i.rowNumber}\t${i.kind}\t${i.title} [${i.conditionType}]\t${i.errors.join('; ')}${i.changes ? `\tchanges: ${i.changes.map((c) => c.field).join(',') || 'none'}` : ''}`);
    if (mode === 'plan') return;
    const all = opt('overwrite-all') === true ? 'Overwrite' : 'Skip';
    const decisions = new Map(plan.items.filter((i) => i.kind === 'Match').map((i) => [i.rowNumber, all]));
    for (const r of String(opt('overwrite-rows', '')).split(',').filter(Boolean)) decisions.set(Number(r), 'Overwrite');
    const log = await executePlan(plan, { api, decisions, mode, allowWrites: mode === 'live' });
    fs.mkdirSync(EXPORTS, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.writeFileSync(path.join(EXPORTS, `import-log-${stamp}.csv`), logToCsv(log));
    fs.writeFileSync(path.join(EXPORTS, `import-log-${stamp}.xlsx`), Buffer.from(buildLogWorkbook(log)));
    console.table(log);
    if (opt('show-bodies') === true) for (const e of log) if (e.request) console.log(`row ${e.row}:`, JSON.stringify(e.request, null, 2));
  } else {
    console.log('Commands: export [--out f] | settings | plan --in f | import --in f [--mode dry-run] [--overwrite-all] [--overwrite-rows 2,5] [--show-bodies]');
  }
}
main().catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
