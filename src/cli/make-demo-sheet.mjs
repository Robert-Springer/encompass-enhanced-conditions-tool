// Builds a demo import file from the latest export: 1 edited existing row, 1 synthetic Add, 1 invalid row.
import fs from 'node:fs';
import { parseWorkbook, buildWorkbook } from '../core/index.js';
const src = fs.readdirSync('exports').filter((f) => f.startsWith('enhanced-condition-templates-')).sort().pop();
const rows = parseWorkbook(fs.readFileSync(`exports/${src}`)).map((r) => r.values);
const ut = rows.find((r) => r.conditionType === 'Underwriting');
const demo = [
  { ...ut, daysToReceive: 7 },
  ...rows.filter((r) => r !== ut).slice(0, 3),
  { title: 'ZZ TEST - Synthetic Condition (delete me)', conditionType: 'underwriting ', internalId: 'ZZTEST001', internalDescription: 'Synthetic test template created by the Enhanced Conditions import tool. Safe to deactivate.', externalId: '', externalDescription: 'Synthetic test template. Not for borrower use.', category: ut.category, priorTo: ut.priorTo, daysToReceive: 1, source: '', recipient: '', active: 'FALSE', startDate: '', endDate: '' },
  { title: 'ZZ TEST - Bad row', conditionType: 'Underwriting', internalId: 'ZZ-BAD', category: 'Not A Real Category', priorTo: 'Never', daysToReceive: 'soon', active: 'maybe' },
];
fs.writeFileSync('exports/demo-import.xlsx', Buffer.from(buildWorkbook(demo)));
console.log('wrote exports/demo-import.xlsx', demo.length, 'rows');
