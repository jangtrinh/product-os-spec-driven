import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {projectFixture, command, recordApproval} from '../../../fixtures/runner/project-fixture.mjs';
import {parseReview, reviewEligible} from '../review-results.mjs';
import {writeGate} from '../gate-files.mjs';

const finding = {id: 'F-01', criterion: 'source', severity: 'Minor', file: 'spec/prd.txt', line: 1, impact: 'Presentation gap', fix: 'Align wording', owner: 'dev', disposition: 'open', reason: 'Still open'};
const criteria = [{id: 'source', mandatory: true, score: 2, evidence: 'Source compared with output'}];
function fixture(t, max = 1, changes = {}) {
  const p = projectFixture(t, ['prd'], {reviewer: {verdict: 'NEEDS_CHANGES', criteria, findings: [finding], ...changes}});
  p.config.review.max_rounds = max; p.save(); return p;
}
for (const max of [1, 3]) test(`open Minor reaches human gate through ${max === 1 ? 'cap' : 'no-edit repair'}`, t => {
  const p = fixture(t, max); const result = p.run();
  assert.equal(result.code, 2, result.out);
  assert.ok(fs.existsSync(path.join(p.root, 'review/gates/prd.md')), result.out);
  const gate = p.gate('prd'); assert.match(gate.raw, /^GATE: PENDING/);
  assert.match(gate.raw, /F-01.*spec\/prd.txt:1.*Presentation gap/);
  assert.match(gate.raw, /PO.*accepted-minor.*reason.*follow.up.*changes.requested/i);
  assert.equal(reviewEligible(gate.data.review, {approvers: p.config.roles.po.approvers}), false);
  assert.equal(gate.data.review.findings[0].disposition, 'open');
  const again = p.run(); assert.equal(again.code, 2); assert.match(again.out, /Waiting:/);
});
test('human gate accepts per-finding PO decision without rewriting reviewer receipt', async t => {
  const p = fixture(t); assert.equal(p.run().code, 2);
  assert.ok(fs.existsSync(path.join(p.root, 'review/gates/prd.md')));
  const {data} = p.gate('prd'); const receipt = path.join(p.root, `review/receipts/${data.model.receipts[0]}.json`);
  const before = fs.readFileSync(receipt);
  Object.assign(data.review.findings[0], {disposition: 'accepted-minor', accepted_by: 'po@example.test', reason: 'Presentation only', follow_up: 'Cleanup next release'});
  assert.equal(reviewEligible(data.review, {approvers: p.config.roles.po.approvers}), true);
  recordApproval(p.root, p.config, 'prd', data);
  writeGate(p.root, p.config, 'prd', 'APPROVED', data);
  const {poReviewForReceipt} = await import('../minor-decisions.mjs');
  const observed = JSON.parse(fs.readFileSync(receipt));
  assert.ok(poReviewForReceipt(observed, {value: 'APPROVED', data}, p.config.roles.po.approvers));
  const wrongScope = {value: 'APPROVED', data: {...data, model: {...data.model, scope: {...data.model.scope, ids: ['us']}}}};
  assert.equal(poReviewForReceipt(observed, wrongScope, p.config.roles.po.approvers), null);
  assert.equal(poReviewForReceipt(observed, {value: 'APPROVED', data}, ['other-po@example.test']), null);
  const result = p.run(); assert.equal(result.code, 0, result.out); assert.deepEqual(fs.readFileSync(receipt), before);
  data.review.findings[0].accepted_by = 'dev@example.test'; writeGate(p.root, p.config, 'prd', 'APPROVED', data);
  assert.equal(p.run().code, 3);
});
test('PO changes request re-enters writer with retained finding text', t => {
  const p = fixture(t, 3); const capture = path.join(p.root, 'writer-input.jsonl');
  p.config.agents.writer.command = command({capture}); p.save(); assert.equal(p.run().code, 2);
  assert.ok(fs.existsSync(path.join(p.root, 'review/gates/prd.md')));
  const {data} = p.gate('prd'); data.model.states.human = 'CHANGES_REQUESTED';
  data.change_requests.push({text: 'F-01 spec/prd.txt:1: align presentation', by: 'po@example.test', at: new Date().toISOString()});
  writeGate(p.root, p.config, 'prd', 'CHANGES_REQUESTED', data);
  const before = fs.readFileSync(capture, 'utf8').trim().split('\n').length;
  assert.equal(p.run().code, 2);
  const rows = fs.readFileSync(capture, 'utf8').trim().split('\n').map(JSON.parse);
  assert.ok(rows.length > before); assert.match(rows[before].input, /F-01 spec\/prd.txt:1: align presentation/);
});
for (const [name, changes] of [
  ['Major', {findings: [{...finding, severity: 'Major'}]}],
  ['mandatory score 1', {criteria: [{...criteria[0], score: 1}]}],
  ['FAIL', {verdict: 'FAIL', criteria: [{...criteria[0], score: 0}]}],
  ['BLOCKED', {verdict: 'BLOCKED'}], ['NOT_RUN', {verdict: 'NOT_RUN'}],
]) test(`${name} keeps the stop without a gate`, t => {
  const p = fixture(t, 1, changes); assert.equal(p.run().code, 2);
  assert.equal(fs.existsSync(path.join(p.root, 'review/gates/prd.md')), false);
});
test('non-independent Minor review cannot reach the Minor decision gate', t => {
  const p = fixture(t); p.config.agents.reviewer.command = 'manual'; p.save(); assert.equal(p.run().code, 2);
  p.write('review-answer.txt', `VERDICT: NEEDS_CHANGES\n\`\`\`review-data\n${JSON.stringify({criteria, findings: [finding]})}\n\`\`\`\n`);
  assert.equal(p.run(['--result', 'review-answer.txt']).code, 2);
  assert.equal(fs.existsSync(path.join(p.root, 'review/gates/prd.md')), false);
});
test('agent-supplied PO acceptance is retained only as an open finding', () => {
  const forged = {...finding, disposition: 'accepted-minor', accepted_by: 'po@example.test', follow_up: 'Later'};
  const result = parseReview(`VERDICT: NEEDS_CHANGES\n\`\`\`review-data\n${JSON.stringify({criteria, findings: [forged]})}\n\`\`\`\n`, true);
  assert.equal(reviewEligible(result, {approvers: ['po@example.test']}), false);
  assert.equal(result.findings[0].disposition, 'open'); assert.equal(Object.hasOwn(result.findings[0], 'accepted_by'), false);
});
const decide = (p, ...args) => {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../decide.mjs', import.meta.url)), '--project', p.root, '--stage', 'prd', '--as', 'po@example.test', ...args], {encoding: 'utf8'});
  return {code: result.status, out: result.stdout + result.stderr};
};
const accept = p => decide(p, '--approve', '--accept-minor', 'F-01', '--reason', 'Presentation only', '--follow-up', 'Cleanup next release');
const read = (p, file) => JSON.parse(fs.readFileSync(path.join(p.root, file), 'utf8'));
const receiptIds = p => fs.readdirSync(path.join(p.root, 'review/receipts')).map(file => file.replace(/\.json$/, '')).sort();
const dropGate = p => fs.rmSync(path.join(p.root, 'review/gates/prd.md'));
// Reviews the same bytes in new words every time, as a model does.
function rewording(p) {
  p.write('reviewer.mjs', `import fs from 'node:fs';fs.readFileSync(0);const log=${JSON.stringify(path.join(p.root, 'reviews.log'))};fs.appendFileSync(log,'x');const n=fs.readFileSync(log,'utf8').length;
console.log('VERDICT: NEEDS_CHANGES\\n\`\`\`review-data\\n'+JSON.stringify({criteria:[{id:'source',mandatory:true,score:2,evidence:'Reading '+n}],findings:[{...${JSON.stringify(finding)},impact:'Wording '+n}]})+'\\n\`\`\`');`);
  p.config.agents.reviewer.command = `${JSON.stringify(process.execPath)} ${JSON.stringify(path.join(p.root, 'reviewer.mjs'))}`; p.save();
}
const rebuilds = {
  'a deleted waiting gate': dropGate,
  'a change request that changed nothing': p => assert.equal(decide(p, '--request-changes', 'Align F-01').code, 0),
};
for (const [name, rebuild] of Object.entries(rebuilds)) for (const max of [1, 3]) for (const words of ['same', 'new']) test(`${name} rebuilds a gate the PO can approve (${max} rounds, ${words} words per review)`, t => {
  const p = fixture(t, max); if (words === 'new') rewording(p);
  assert.equal(p.run().code, 2); const [first] = p.gate('prd').data.model.receipts;
  const before = fs.readFileSync(path.join(p.root, `review/receipts/${first}.json`));
  rebuild(p); const rerun = p.run(); assert.equal(rerun.code, 2, rerun.out);
  const {data} = p.gate('prd'); assert.equal(data.review.findings[0].disposition, 'open');
  assert.notEqual(data.model.receipts[0], first); assert.deepEqual([...data.model.receipts].sort(), receiptIds(p));
  assert.equal(decide(p, '--approve').code, 3, 'the Minor still needs the PO');
  const result = accept(p); assert.equal(result.code, 0, result.out);
  const {decision} = p.gate('prd').data.model;
  const event = fs.readFileSync(path.join(p.root, 'review/audit.jsonl'), 'utf8').trim().split('\n').map(JSON.parse).find(row => row.id === decision);
  for (const id of receiptIds(p)) assert.ok(event.refs.includes(id), `the recorded decision names ${id}`);
  const next = p.run(); assert.equal(next.code, 0, next.out);
  assert.deepEqual(fs.readFileSync(path.join(p.root, `review/receipts/${first}.json`)), before);
});
for (const [name, change] of [
  ['another Minor', row => {row.review.findings[0].impact = 'Another gap';}],
  ['another criterion reading', row => {row.review.criteria[0].evidence = 'Another reading';}],
  ['a Major', row => {row.review.findings[0].severity = 'Major';}],
  ['a FAIL', row => {row.review.verdict = 'FAIL'; row.review.criteria[0].score = 0;}],
  ['a failed evaluation', row => {row.execution.result = 'FAIL'; row.execution.exit = 1;}],
  ['another candidate', row => {row.pins.head = 'other-head';}],
  ['a review by its own builder', row => {row.review.independent = false;}],
]) test(`accepting a Minor does not cover a current receipt that recorded ${name}`, t => {
  const p = fixture(t); assert.equal(p.run().code, 2);
  const row = read(p, `review/receipts/${p.gate('prd').data.model.receipts[0]}.json`); row.id = 'receipt-other'; change(row);
  p.write('review/receipts/receipt-other.json', row); dropGate(p); assert.equal(p.run().code, 2);
  assert.ok(!p.gate('prd').data.model.receipts.includes('receipt-other'));
  assert.equal(accept(p).code, 3); assert.match(p.gate('prd').raw, /^GATE: PENDING/);
});
