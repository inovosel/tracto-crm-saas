import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createBuildInfo, runtimeFiles, readBuildInfo } from '../build-info.mjs';

test('build identity changes with shipped code and ignores instance credentials', async t => {
  const directory = mkdtempSync(join(tmpdir(),'tracto-build-test-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  mkdirSync(join(directory,'public'));
  for (const file of runtimeFiles) writeFileSync(join(directory,file),file);
  writeFileSync(join(directory,'public/app.js'),'first');
  const first = await createBuildInfo(directory,'a'.repeat(40));
  assert.match(first.buildId,/^[0-9a-f]{64}$/);
  assert.equal(first.gitRevision,'a'.repeat(40));
  writeFileSync(join(directory,'.env'),'PRIVATE_TEST_VALUE');
  assert.equal((await createBuildInfo(directory,'invalid')).buildId,first.buildId);
  assert.equal((await createBuildInfo(directory,'invalid')).gitRevision,null);
  writeFileSync(join(directory,'public/app.js'),'second');
  assert.notEqual((await createBuildInfo(directory)).buildId,first.buildId);
  assert.equal(readBuildInfo(join(directory,'missing.json')),null);
  writeFileSync(join(directory,'build.json'),JSON.stringify({...first,privateValue:'fixture'}));
  assert.deepEqual(readBuildInfo(join(directory,'build.json')),first);
});
