import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {after,test} from 'node:test';
import {fileURLToPath} from 'node:url';

// Several controls rewrite a schema and restore it, so all of them run one after another in a copy.
// The copy has no git history: a check may read only what the kit ships.
const root=fileURLToPath(new URL('../../../',import.meta.url));
const copy=fs.mkdtempSync(path.join(os.tmpdir(),'spec-format-checks-'));
after(()=>fs.rmSync(copy,{recursive:true,force:true}));
for(const file of execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean)) {
  if(!fs.existsSync(path.join(root,file)))continue;
  fs.mkdirSync(path.dirname(path.join(copy,file)),{recursive:true});
  fs.copyFileSync(path.join(root,file),path.join(copy,file));
}
const scripts=['format/checks','format'].flatMap(dir=>fs.readdirSync(path.join(copy,dir))
  .filter(file=>file.endsWith('.cjs')&&(dir==='format/checks'||file.includes('controls'))).sort().map(file=>`${dir}/${file}`));
test('the format checks and their red controls are present',()=>assert.ok(scripts.length>=31,scripts.join('\n')));
for(const script of scripts)test(script,()=>{
  const result=spawnSync(process.execPath,[script],{cwd:copy,encoding:'utf8',maxBuffer:64*1024*1024});
  assert.equal(result.status,0,`${result.stdout.slice(-2000)}\n${result.stderr.slice(-4000)}`);
});
