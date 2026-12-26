// A story, qualified AC or REQ id written in prose must exist, once the spec has stories or requirements to compare with.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lintSpec} from '../index.mjs';
const FULL=fileURLToPath(new URL('../../../fixtures/v2/full/',import.meta.url));
const PRD='prd/PRD.md',INTAKE='intake/BRD.md';
function project(t,additions={},{without=[]}={}) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'prose-id-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.cpSync(FULL,root,{recursive:true});
  for(const folder of without) fs.rmSync(path.join(root,folder),{recursive:true});
  for(const [file,text] of Object.entries(additions)) fs.appendFileSync(path.join(root,file),`\n${text}\n`);
  return root;
}
const hits=(root,options)=>lintSpec(root,options).problems.errors.filter(e=>e.code==='S-PROSE-REF').map(e=>/^\S+/.exec(e.message)[0]);
test('the full fixture has no unknown id in prose',t=>assert.deepEqual(hits(project(t)),[]));
for(const id of ['US-9000','US-9000.AC-01','US-01.AC-99','NF-77','REQ-88']) test(`${id} in a sentence fails lint at its own line`,t=>{
  const root=project(t,{[PRD]:`The export follows ${id}, then stops.`});
  const line=fs.readFileSync(path.join(root,PRD),'utf8').split('\n').findIndex(text=>text.includes('The export follows'))+1;
  const result=lintSpec(root),found=result.problems.errors.filter(e=>e.code==='S-PROSE-REF');
  assert.equal(result.exitCode,1);assert.deepEqual(found.map(e=>[e.file,e.line,/^\S+/.exec(e.message)[0]]),[[PRD,line,id]]);
});
test('ranges, table cells and link labels are read; link targets and paths are not',t=>{
  const text='From US-70 to US-71.\n\n| Ref |\n|---|\n| US-72 |\n\n[US-73](../us/US-01.md) and [a story](../us/US-01.md) in tests/US-74/run.';
  assert.deepEqual(hits(project(t,{[PRD]:text})),['US-70','US-71','US-72','US-73']);
});
test('existing ids, their scenarios and finer source numbering pass',t=>{
  assert.deepEqual(hits(project(t,{[PRD]:'US-01, US-01.AC-01, US-01.AC-01.2, US-01.SCN-01-01 and REQ-01.'})),[]);
});
test('a slash between ids separates them, and finer numbering is compared by its criterion',t=>{
  assert.deepEqual(hits(project(t,{[PRD]:'US-01/US-80, REQ-01/REQ-81/US-01.AC-82 and US-01.AC-83.2.'})),['US-80','REQ-81','US-01.AC-82','US-01.AC-83']);
});
test('an id inside a web address is not a reference',t=>{
  assert.deepEqual(hits(project(t,{[PRD]:'See https://tracker.example.test/issue?id=REQ-90 and [notes](https://example.test/a_(b)/?id=US-91).'})),[]);
  assert.deepEqual(hits(project(t,{[PRD]:'[notes](https://example.test/a) cites US-92 (see below).'})),['US-92']);
  assert.deepEqual(hits(project(t,{[PRD]:'| A | B | C |\n|---|---|---|\n| [BRD](https://example.test/x) | US-93 | [PRD](./PRD.md) |'})),['US-93']);
});
test('code spans, fences and comments may hold an id from elsewhere',t=>{
  assert.deepEqual(hits(project(t,{[PRD]:'Dropped: `US-9000`.\n\n```text\nUS-9001\n```\n\n<!-- US-9002 -->'})),[]);
});
test('an id the intake keeps from its source may be cited anywhere',t=>{
  assert.deepEqual(hits(project(t,{[INTAKE]:'Source §9 numbers this US-012.',[PRD]:'See source US-012.AC-03 and US-012; not US-013.'})),['US-013']);
});
test('stories are compared only when one exists, requirements only when one is defined',t=>{
  const root=project(t,{[PRD]:'Planned as US-9000 for REQ-88.'},{without:['us']});
  assert.deepEqual(hits(root,{stage:'prd'}),['REQ-88']);
  assert.deepEqual(hits(project(t,{[INTAKE]:'',['us/US-01.md']:'Planned as US-9000 for REQ-88.'},{without:['prd']})),['US-9000']);
});
test('an acceptance table outside a story defines the qualified ids in its first column',t=>{
  const table='| ID | Given | When | Then |\n|---|---|---|---|\n| **US-01.AC-41** | an address | it is sent | it arrives |\n\nUS-01.AC-41 is kept here; US-01.AC-42 is not.';
  assert.deepEqual(hits(project(t,{[PRD]:table})),['US-01.AC-42']);
});
