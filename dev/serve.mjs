// Serves a bundled development build of this checkout with a private, seeded
// test homeserver. Usage: node dev/serve.mjs [stop]
//
// The build lives in dev/build/ and rebuilds on each source change; reload the
// page after Vite logs "built in". Bundling keeps page loads to a few dozen
// requests, which matters when the browser is far from this machine.
//
// Each checkout gets a fixed port in 11100-11999, derived from its path, and
// its own homeserver in a podman container with no network. Vite proxies
// Matrix paths to the homeserver's Unix socket, so the app and homeserver share
// one origin. Homeserver data lives in dev/state/; delete it to start over.
//
// The server runs detached, logging to dev/state/serve.log; this command
// returns once it is ready. `stop` stops it. It also stops itself (and the
// homeserver) after 30 minutes without app requests.
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build, preview } from 'vite';
import { PASSWORD, USERS, seed } from './seed.mjs';

const IMAGE = 'ghcr.io/matrix-construct/tuwunel:v2.1.0';
const PORT_BASE = 11100;
const PORT_COUNT = 900;
const IDLE_MS = 30 * 60 * 1000;

const devDir = path.dirname(fileURLToPath(import.meta.url));
const root = realpathSync(path.dirname(devDir));
const stateDir = path.join(devDir, 'state');
const socketPath = path.join(stateDir, 'tuwunel.sock');
const seededMarker = path.join(stateDir, 'seeded');
const outDir = path.join(devDir, 'build');
const logPath = path.join(stateDir, 'serve.log');

// dev-container-gc treats the container as live while this process's cwd is root.
process.chdir(root);

const hash = createHash('sha256').update(root).digest().readUInt32BE(0);
const port = PORT_BASE + (hash % PORT_COUNT);
const container = `cinny-dev-${port}`;

const podman = (...args) => execFileSync('podman', args, { encoding: 'utf8' }).trim();

// Starts the server as a detached child and returns an exit code once it is ready or has failed.
async function launchDetached() {
  mkdirSync(stateDir, { recursive: true });
  const log = openSync(logPath, 'w');
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url)], {
    detached: true,
    stdio: ['ignore', log, log, 'ipc'],
  });
  const ready = await new Promise((resolve) => {
    child.once('message', () => resolve(true));
    child.once('exit', () => resolve(false));
  });
  if (!ready) {
    process.stderr.write(readFileSync(logPath, 'utf8'));
    console.error(`Failed to start dev server. Log: ${logPath}`);
    return 1;
  }
  console.log(`Cinny dev: http://127.0.0.1:${port}/`);
  console.log(`Users: ${USERS.join(', ')} (password: ${PASSWORD})`);
  console.log(`Log: ${logPath}`);
  console.log('Stop: node dev/serve.mjs stop');
  return 0;
}

// Stops this checkout's server if one is running, found by its homeserver container's owner label.
async function stopRunningServer() {
  if (podman('ps', '-a', '-q', '--filter', `name=^${container}$`) === '') {
    console.log('No dev server is running.');
    return 0;
  }
  const pid = podman(
    'inspect',
    '--format',
    '{{index .Config.Labels "fleet.dev.owner-pid"}}',
    container
  );
  let owned;
  try {
    owned = realpathSync(`/proc/${pid}/cwd`) === root;
  } catch {
    owned = false;
  }
  if (!owned) {
    podman('rm', '-f', container);
    console.log(`Removed container ${container}, whose server (pid ${pid}) had already exited.`);
    return 0;
  }
  process.kill(Number(pid), 'SIGTERM');
  const deadline = Date.now() + 20 * 1000;
  while (existsSync(`/proc/${pid}`)) {
    if (Date.now() > deadline) {
      console.error(`Failed to stop dev server: pid ${pid} is still running after SIGTERM.`);
      return 1;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  console.log('Stopped dev server.');
  return 0;
}

if (process.argv[2] === 'stop') process.exit(await stopRunningServer());
// The detached server is started with an IPC channel to report readiness.
if (!process.send) process.exit(await launchDetached());

// Origin the browser used, which may be a forwarded port rather than localhost.
function requestOrigin(req) {
  const proto = req.headers['x-forwarded-proto'] ?? 'http';
  const host = req.headers['x-forwarded-host'] ?? req.headers.host;
  return `${proto.split(',')[0]}://${host.split(',')[0]}`;
}

// Gzipped WASM build assets, keyed by file path. Vite's preview server only
// compresses text formats, and the crypto WASM is the app's largest download.
const gzippedWasm = new Map();
function serveGzippedWasm(req, res, next) {
  const { pathname } = new URL(req.url, 'http://localhost');
  const file = path.join(outDir, pathname);
  const acceptsGzip = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
  const wasmAsset = pathname.startsWith('/assets/') && pathname.endsWith('.wasm');
  if (!wasmAsset || !acceptsGzip || !existsSync(file)) {
    next();
    return;
  }
  const { mtimeMs } = statSync(file);
  let entry = gzippedWasm.get(file);
  if (entry?.mtimeMs !== mtimeMs) {
    entry = { mtimeMs, body: gzipSync(readFileSync(file)) };
    gzippedWasm.set(file, entry);
  }
  res.setHeader('Content-Type', 'application/wasm');
  res.setHeader('Content-Encoding', 'gzip');
  res.setHeader('Vary', 'Accept-Encoding');
  // Asset names contain a content hash.
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.end(entry.body);
}

let lastActive = Date.now();
const devPlugin = {
  name: 'cinny-dev',
  configurePreviewServer(server) {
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
    server.middlewares.use(serveGzippedWasm);
  },
};

// Development mode keeps React's warnings in the bundle.
process.env.NODE_ENV = 'development';
const configFile = path.join(root, 'vite.config.js');
const watcher = await build({
  configFile,
  root,
  mode: 'development',
  build: { outDir, minify: false, watch: {} },
});
await new Promise((resolve, reject) => {
  watcher.on('event', (event) => {
    if (event.code === 'END') resolve();
    if (event.code === 'ERROR') reject(event.error);
  });
});

const server = await preview({
  configFile,
  root,
  build: { outDir },
  preview: {
    port,
    strictPort: true,
    host: '127.0.0.1',
    proxy: {
      '/_matrix': { target: { socketPath } },
      '/.well-known/matrix': { target: { socketPath } },
    },
  },
  plugins: [devPlugin],
});

let stopping = false;
async function stop(code) {
  if (stopping) return;
  stopping = true;
  try {
    podman('rm', '-f', '-t', '5', container);
  } catch (err) {
    console.error(`Failed to remove container ${container}: ${err.message}`);
  }
  await watcher.close();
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
// The launcher may have exited already, so a failed send is ignored.
process.send('ready', () => {});

setInterval(() => {
  if (Date.now() - lastActive > IDLE_MS) {
    console.log(
      'Stopped after 30 minutes idle. This is expected: only restart the server if you need it or the user requests it.'
    );
    stop(0);
  }
}, 60 * 1000);
