import { existsSync, readFileSync } from 'node:fs';

const server = readFileSync('server.ts', 'utf8');
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));

const ok =
  existsSync('src/server/saasDb.ts') &&
  pkg.dependencies?.pg &&
  ['await initSaasDb(', 'readSaasDb<', 'writeSaasDb(store)'].every((s) => server.includes(s));

if (!ok) {
  console.error('BUILD STOPPED: the PostgreSQL connection code is missing.');
  process.exit(1);
}

console.log('PostgreSQL connection check passed');
