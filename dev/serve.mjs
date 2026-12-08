// Runs this checkout's Vite dev server with a private, seeded test homeserver.
// Usage: node dev/serve.mjs
//
// Each checkout gets a fixed port in 11100-11999, derived from its path, and
// its own homeserver in a podman container with no network. Vite proxies
// Matrix paths to the homeserver's Unix socket, so the app and homeserver share
// one origin. Homeserver data lives in dev/state/; delete it to start over.
//
// Stops itself (and the homeserver) after 30 minutes without app requests.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { createServer } from 'vite';
import { PASSWORD, USERS, seed } from './seed.mjs';

const IMAGE = 'ghcr.io/matrix-construct/tuwunel:v2.1.0';
const PORT_BASE = 11100;
const PORT_COUNT = 900;
const IDLE_MS = 30 * 60 * 1000;
const HOMESERVER_PATHS = ['/_matrix', '/.well-known/matrix'];

const devDir = path.dirname(fileURLToPath(import.meta.url));
const root = realpathSync(path.dirname(devDir));
const stateDir = path.join(devDir, 'state');
const socketPath = path.join(stateDir, 'tuwunel.sock');
const seededMarker = path.join(stateDir, 'seeded');

// dev-container-gc treats the container as live while this process's cwd is root.
process.chdir(root);

const hash = createHash('sha256').update(root).digest().readUInt32BE(0);
const port = PORT_BASE + (hash % PORT_COUNT);
const container = `cinny-dev-${port}`;

const podman = (...args) => execFileSync('podman', args, { encoding: 'utf8' }).trim();

// Origin the browser used, which may be a forwarded port rather than localhost.
function requestOrigin(req) {
  const proto = req.headers['x-forwarded-proto'] ?? 'http';
  const host = req.headers['x-forwarded-host'] ?? req.headers.host;
  return `${proto.split(',')[0]}://${host.split(',')[0]}`;
}

const toBuffer = (chunk, encoding) =>
  typeof chunk === 'string' ? Buffer.from(chunk, encoding) : Buffer.from(chunk);

// Gzips the app's responses, which Vite's dev server sends uncompressed. Each
// response is buffered and compressed whole.
function gzipResponses(req, res, next) {
  const homeserverRequest = HOMESERVER_PATHS.some((p) => req.url.startsWith(p));
  if (homeserverRequest || !/\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
    next();
    return;
  }
  const chunks = [];
  const { end, writeHead } = res;
  res.writeHead = (statusCode, ...args) => {
    const headers = args.find((arg) => typeof arg === 'object');
    if (Array.isArray(headers)) {
      throw new Error(`Failed to gzip ${req.url}: unsupported writeHead headers array`);
    }
    res.statusCode = statusCode;
    for (const [name, value] of Object.entries(headers ?? {})) res.setHeader(name, value);
    return res;
  };
  res.write = (chunk, encoding, callback) => {
    chunks.push(toBuffer(chunk, typeof encoding === 'string' ? encoding : undefined));
    (typeof encoding === 'function' ? encoding : callback)?.();
    return true;
  };
  res.end = (chunk, encoding, callback) => {
    if (typeof chunk === 'function') [chunk, callback] = [undefined, chunk];
    if (typeof encoding === 'function') [encoding, callback] = [undefined, encoding];
    if (chunk) chunks.push(toBuffer(chunk, encoding));
    let body = Buffer.concat(chunks);
    const type = String(res.getHeader('Content-Type') ?? '');
    const compressible = /^text\/|javascript|json|wasm|svg/.test(type);
    if (
      res.statusCode === 200 &&
      compressible &&
      body.length > 1024 &&
      !res.getHeader('Content-Encoding')
    ) {
      body = gzipSync(body, { level: 1 });
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', body.length);
      res.setHeader('Vary', 'Accept-Encoding');
    }
    res.writeHead = writeHead;
    return end.call(res, body, callback);
  };
  next();
}

let lastActive = Date.now();
const devPlugin = {
  name: 'cinny-dev',
  configureServer(server) {
    server.middlewares.use(gzipResponses);
    server.middlewares.use((req, res, next) => {
      if (!req.url.startsWith('/_matrix/client/v3/sync')) lastActive = Date.now();
      if (req.url.split('?')[0] !== '/config.json') {
        next();
        return;
      }
      const config = JSON.parse(readFileSync(path.join(root, 'config.json'), 'utf8'));
      config.defaultHomeserver = 0;
      config.homeserverList = [requestOrigin(req)];
      config.allowCustomHomeservers = false;
      config.featuredCommunities = { openAsDefault: false, spaces: [], rooms: [], servers: [] };
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(config));
    });
  },
};

const server = await createServer({
  configFile: path.join(root, 'vite.config.js'),
  root,
  server: {
    port,
    strictPort: true,
    host: '127.0.0.1',
    // Transforms the app's module graph at startup so the first page load doesn't wait on it.
    warmup: { clientFiles: ['./src/index.tsx'] },
    proxy: Object.fromEntries(HOMESERVER_PATHS.map((p) => [p, { target: { socketPath } }])),
  },
  plugins: [devPlugin],
});
await server.listen();

let stopping = false;
async function stop(code) {
  if (stopping) return;
  stopping = true;
  try {
    podman('rm', '-f', '-t', '5', container);
  } catch (err) {
    console.error(`Failed to remove container ${container}: ${err.message}`);
  }
  await server.close();
  process.exit(code);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

try {
  mkdirSync(path.join(stateDir, 'db'), { recursive: true });
  // A container left by a crashed run would hold the socket.
  podman('rm', '-f', '--ignore', container);
  rmSync(socketPath, { force: true });
  podman(
    'run',
    '-d',
    '--name',
    container,
    '--network',
    'none',
    '--memory',
    '256m',
    '--label',
    `fleet.dev.worktree=${root}`,
    '--label',
    `fleet.dev.owner-pid=${process.pid}`,
    '-v',
    `${stateDir}:/data:Z`,
    '-v',
    `${path.join(devDir, 'tuwunel.toml')}:/etc/tuwunel.toml:ro,z`,
    '-v',
    `${path.join(devDir, 'resolv.conf')}:/etc/resolv.conf:ro,z`,
    IMAGE,
    '-c',
    '/etc/tuwunel.toml'
  );
  const deadline = Date.now() + 30 * 1000;
  while (!existsSync(socketPath)) {
    if (Date.now() > deadline) {
      throw new Error(
        `Failed to start homeserver: no socket at ${socketPath}. See: podman logs ${container}`
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  if (!existsSync(seededMarker)) {
    await seed(socketPath);
    writeFileSync(seededMarker, '');
  }
} catch (err) {
  console.error(err.message);
  await stop(1);
}

console.log(`Cinny dev: http://127.0.0.1:${port}/`);
console.log(`Users: ${USERS.join(', ')} (password: ${PASSWORD})`);

setInterval(() => {
  if (Date.now() - lastActive > IDLE_MS) {
    console.log('Idle for 30 minutes, stopping.');
    stop(0);
  }
}, 60 * 1000);
