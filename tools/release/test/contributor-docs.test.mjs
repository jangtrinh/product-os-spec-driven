import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('the security policy supports the release line this kit ships', () => {
  const [major, minor] = JSON.parse(read('tools/package.json')).version.split('.');
  assert.match(read('SECURITY.md'), new RegExp(`current \`${major}\\.${minor}\\.x\` line`));
});
test('the contributor gates name every test suite and the modules they need', () => {
  const text = read('CONTRIBUTING.md');
  for (const entry of fs.readdirSync(path.join(root, 'tools'))) if (fs.existsSync(path.join(root, 'tools', entry, 'test'))) assert.ok(text.includes(`node --test tools/${entry}/test/`), entry);
  for (const name of ['SPEC_AJV_MODULE', 'PLAYWRIGHT_FROM']) assert.ok(text.includes(name), name);
});
