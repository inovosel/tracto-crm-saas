import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const runtimeFiles = [
  'accounts.mjs', 'build-info.mjs', 'db-backup.mjs', 'demo-data.mjs', 'eracuni.mjs', 'partner-review.mjs', 'partner-sync.mjs', 'eracuni-gateway.mjs', 'eracuni-order.mjs', 'google-sso.mjs',
  'package.json', 'package-lock.json', 'postgres-schema.mjs', 'server.mjs', 'seller-activity.mjs', 'storage.mjs',
];

function filePaths(root, directory) {
  return readdirSync(join(root,directory),{withFileTypes:true}).flatMap(entry=>{
    const file = directory+'/'+entry.name;
    if (entry.isDirectory()) return filePaths(root,file);
    return entry.isFile()?[file]:[];
  });
}

function validGitRevision(value) {
  return typeof value==='string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(value) ? value : null;
}

export function createBuildInfo(root, revision) {
  const hash = createHash('sha256');
  for (const file of [...runtimeFiles,...filePaths(root,'public')].sort()) {
    const checksum = createHash('sha256').update(readFileSync(join(root,file))).digest('hex');
    hash.update(JSON.stringify([file,checksum]));
  }
  return {buildId:hash.digest('hex'),gitRevision:validGitRevision(revision)};
}

export function readBuildInfo(file) {
  try {
    const {buildId,gitRevision} = JSON.parse(readFileSync(file,'utf8'));
    if (typeof buildId==='string' && /^[0-9a-f]{64}$/u.test(buildId)) {
      return {buildId,gitRevision:validGitRevision(gitRevision)};
    }
  } catch {
    // Running directly from the source tree does not require a build manifest.
  }
  return null;
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  console.log(JSON.stringify(createBuildInfo(process.cwd(),process.env.TRACTO_GIT_REVISION)));
}
