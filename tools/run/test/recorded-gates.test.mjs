import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {projectFixture} from '../../../fixtures/runner/project-fixture.mjs';
import {canonical} from '../../lib/config/strict-json.mjs';
import {sha256} from '../../lib/config/path-selection.mjs';

const tool = name => fileURLToPath(new URL(`../${name}.mjs`, import.meta.url));
const node = (p, name, args) => {
  const result = spawnSync(process.execPath, [tool(name), '--project', p.root, ...args], {encoding: 'utf8'});
  return {code: result.status, out: result.stdout + result.stderr};
};
const decide = (p, stage = 'prd', args = ['--approve']) => node(p, 'decide', ['--stage', stage, '--as', 'po@example.test', ...args]);
const status = p => node(p, 'status', ['--json']);
const file = (p, relative) => path.join(p.root, relative);
const json = (p, relative) => JSON.parse(fs.readFileSync(file(p, relative), 'utf8'));
function snapshot(root) {
  return Object.fromEntries(fs.readdirSync(root, {recursive: true}).filter(name => fs.statSync(path.join(root, name)).isFile()).map(name => [name, fs.readFileSync(path.join(root, name), 'utf8')]));
}
function edit(p, stage, change) {
  const {data} = p.gate(stage); change(data);
  p.write(`review/gates/${stage}.md`, `GATE: ${data.model.states.human}\n\n\`\`\`gate-data\n${canonical(data)}\n\`\`\`\n`);
}
const approval = () => ({by: 'po@example.test', at: new Date().toISOString()});
function waiting(t, stages = ['prd', 'us']) { const p = projectFixture(t, stages); const first = p.run(); assert.equal(first.code, 2, first.out); return p; }
function approved(t) { const p = waiting(t); const result = decide(p); assert.equal(result.code, 0, result.out); return p; }
function refused(p, stage = 'prd') {
  const before = snapshot(p.root);
  for (const result of [p.run(), status(p)]) {
    assert.equal(result.code, 3, result.out); assert.match(result.out, new RegExp(`review/gates/${stage}\\.md`));
  }
  assert.deepEqual(snapshot(p.root), before, 'refusal must not write');
}

test('a gate approved through decide.mjs keeps its record and lets the next stage run', t => {
  const p = approved(t); const next = p.run();
  assert.equal(next.code, 2, next.out); assert.match(p.gate('us').raw, /^GATE: PENDING/); assert.equal(status(p).code, 0);
});
test('a gate settled for a disabled role keeps its settlement event', t => {
  const p = projectFixture(t, ['prd', 'us']); p.config.roles.po.enabled = false; p.save();
  const first = p.run(); assert.equal(first.code, 0, first.out); assert.equal(p.run().code, 0); assert.equal(status(p).code, 0);
});
test('an APPROVED gate file with no recorded decision stops the run and names the way back', t => {
  const p = waiting(t);
  edit(p, 'prd', data => { data.approval = approval(); data.model.decision = 'decision-unrecorded'; data.model.states.human = 'APPROVED'; });
  refused(p); assert.equal(fs.existsSync(file(p, 'review/gates/us.md')), false);
  assert.match(p.run().out, /decide\.mjs/);
});
test('a NOT_REQUIRED gate file the runner did not settle stops the run', t => {
  const p = waiting(t); edit(p, 'prd', data => { data.model.states.human = 'NOT_REQUIRED'; });
  refused(p); assert.equal(fs.existsSync(file(p, 'review/gates/us.md')), false);
});
test('a settled gate is refused when its receipts were removed', t => {
  const p = projectFixture(t, ['prd', 'us']); p.config.roles.po.enabled = false; p.save(); assert.equal(p.run().code, 0);
  edit(p, 'prd', data => { data.model.receipts = []; }); refused(p);
});
for (const [name, change] of [
  ['the decision record is missing', p => fs.rmSync(file(p, `review/decisions/${p.gate('prd').data.model.decision}.json`))],
  ['the decision record was altered', p => { const relative = `review/decisions/${p.gate('prd').data.model.decision}.json`; p.write(relative, {...json(p, relative), reason: 'Other reason'}); }],
  ['the audit log is missing', p => fs.rmSync(file(p, 'review/audit.jsonl'))],
  ['the approver differs', p => edit(p, 'prd', data => { data.approval.by = 'dev@example.test'; })],
  ['the approval time differs', p => edit(p, 'prd', data => { data.approval.at = '2026-01-01T00:00:00.000Z'; })],
  ['the candidate differs', p => edit(p, 'prd', data => { data.model.candidate.head = 'other-head'; })],
  ['its receipts were removed', p => edit(p, 'prd', data => { data.model.receipts = []; })],
  ['the decision record is not a record', p => p.write(`review/decisions/${p.gate('prd').data.model.decision}.json`, 'null\n')],
]) test(`an approved gate is refused when ${name}`, t => {
  const p = approved(t); change(p);
  const result = p.run(); assert.equal(result.code, 3, result.out); assert.match(result.out, /^review\/gates\/prd\.md/); assert.equal(fs.existsSync(file(p, 'review/gates/us.md')), false);
});
test('status does not call a stage settled when its spec no longer matches the reviewed evidence', t => {
  const p = approved(t); p.write('spec/prd.txt', 'Edited after approval\n');
  edit(p, 'prd', data => { data.outputs['spec/prd.txt'] = sha256(fs.readFileSync(file(p, 'spec/prd.txt'))); });
  assert.equal(p.run().code, 2);
  const result = status(p); assert.equal(result.code, 0, result.out); const value = JSON.parse(result.out);
  assert.equal(value.stages[0].settled, false); assert.equal(value.next_stage, 'prd');
});
test('status still shows a project whose evidence the runner cannot use', t => {
  const p = approved(t); p.write('review/receipts/broken.json', {id: 'broken'});
  const run = p.run(); assert.equal(run.code, 2, run.out); assert.match(run.out, /Q-RECEIPT/);
  const result = status(p); assert.equal(result.code, 0, result.out); assert.equal(JSON.parse(result.out).stages[0].settled, false);
  assert.match(node(p, 'status', []).out, /prd: APPROVED \(not settled\)/);
});
test('a decision recorded for one stage does not approve another', t => {
  const p = approved(t); assert.equal(p.run().code, 2);
  const {decision} = p.gate('prd').data.model; const {approval: at} = p.gate('prd').data;
  edit(p, 'us', data => { data.approval = at; data.model.decision = decision; data.model.states.human = 'APPROVED'; });
  refused(p, 'us');
});
test('a recorded request for changes does not approve the gate', t => {
  const p = waiting(t); const result = decide(p, 'prd', ['--request-changes', 'Clarify the source']); assert.equal(result.code, 0, result.out);
  const record = json(p, `review/decisions/${p.gate('prd').data.model.decision}.json`);
  edit(p, 'prd', data => { data.approval = {by: record.by, at: record.at}; data.model.states.human = 'APPROVED'; });
  refused(p);
});
test('an accepted Minor in an approved gate must come from the recorded decision', t => {
  const p = approved(t);
  edit(p, 'prd', data => { data.review.findings.push({id: 'F-09', criterion: data.review.criteria[0].id, severity: 'Minor', file: 'spec/prd.txt', line: 1, impact: 'Gap', fix: 'Align', owner: 'dev', disposition: 'accepted-minor', reason: 'Fine', accepted_by: 'po@example.test', follow_up: 'Later'}); });
  refused(p);
});
