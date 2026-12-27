import { spawn } from 'node:child_process';
import { createMockUpstream } from './mock-upstream.mjs';

const mock = createMockUpstream();
const mockPort = await mock.start(4010);
const port = 4011;
const child = spawn(process.execPath, ['.output/server/index.mjs'], {
  env: {
    ...process.env,
    PORT: String(port),
    HOST: '127.0.0.1',
    NUXT_API_BASE: `http://127.0.0.1:${mockPort}`,
    API_BASE_URL: `http://127.0.0.1:${mockPort}`,
    VITE_API_BASE_URL: `http://127.0.0.1:${mockPort}`,
    NUXT_UPSTREAM_TIMEOUT_MS: '800',
    UPSTREAM_TIMEOUT_MS: '800',
    CACHE_TTL_APP_DETAIL: '2',
    CACHE_TTL_LIST: '2',
    CACHE_TTL_SEARCH: '2',
    CACHE_TTL_COLLECTION: '2',
  },
  stdio: ['ignore', 'inherit', 'inherit'],
});
console.log(`fixture app: http://127.0.0.1:${port} mock: http://127.0.0.1:${mockPort}`);
process.on('SIGINT', () => { child.kill(); mock.stop().finally(() => process.exit(0)); });
process.on('SIGTERM', () => { child.kill(); mock.stop().finally(() => process.exit(0)); });
