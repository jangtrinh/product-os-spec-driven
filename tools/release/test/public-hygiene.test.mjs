import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const forbidden=['pc'+'p','v'+'sf','/Use'+'rs/','orca/'+'workspaces','~/'+'Products','Spec Driven '+'by Jang','Ask '+'P'+'CP','claude\\.ai/'+'(artifact|code)','plans/'+'reports','kong'+'ming'];
// Each exception names a file and the sha256 of one exact line, so the allowed text never appears in this file
// and edits elsewhere in the file do not move the entry.
const exception=(file,reason,sha256,phase)=>({file,reason,sha256,...(phase?{phase}:{})});
const lineHash=text=>createHash('sha256').update(text).digest('hex');
const allow=[
  exception('tools/run/test/fixtures/grok-structured-review.ndjson','encoded fixture false positive','a168bd10ab32e188c6215602eb78735ce62644718d358d5447089319246a45ec'),
];

test('tracked public kit content contains no retired product or machine-specific text',()=>{
  const used=new Set();
  const failures=[];
  const files=execFileSync('git',['ls-files'],{cwd:root,encoding:'utf8'}).trim().split('\n');
  for(const file of files){
    if(file.startsWith('reference/'))continue;
    const absolute=path.join(root,file);
    if(!fs.existsSync(absolute))continue;
    const bytes=fs.readFileSync(absolute);
    // Binary files (git's heuristic: a NUL byte in the first 8000 bytes) carry no readable text to check.
    if(bytes.subarray(0,8000).includes(0))continue;
    const lines=bytes.toString('utf8').split(/\r?\n/);
    for(const [index,line] of lines.entries())for(const term of forbidden){
      if(!new RegExp(term,'i').test(line))continue;
      const exception=allow.find(entry=>entry.file===file&&entry.sha256===lineHash(line));
      if(exception){used.add(exception);continue;}
      failures.push(`${file}:${index+1}: ${term}`);
    }
  }
  const stale=allow.filter(entry=>!used.has(entry));
  assert.deepEqual(stale,[],`stale hygiene exceptions:\n${stale.map(entry=>`${entry.file} ${entry.sha256}`).join('\n')}`);
  assert.deepEqual(failures,[],failures.join('\n'));
});
