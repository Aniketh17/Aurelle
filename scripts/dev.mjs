// Runs the API Worker (wrangler dev, :8787) and the web app (vite, :5173) together.
// Vite proxies /api/* to the Worker, so open http://localhost:5173.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, existsSync } from 'node:fs';

// wrangler needs the static-assets directory to exist even though Vite serves the UI in dev.
if (!existsSync('apps/web/dist')) mkdirSync('apps/web/dist', { recursive: true });

const procs = [
  ['api', ['run', 'dev', '-w', '@aurelle/api']],
  ['web', ['run', 'dev', '-w', '@aurelle/web']],
].map(([name, args]) => {
  const child = spawn('npm', args, { stdio: ['ignore', 'pipe', 'pipe'], shell: true });
  const prefix = (line) => `[${name}] ${line}`;
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => {
      for (const line of chunk.split(/\r?\n/)) if (line.trim()) console.log(prefix(line));
    });
  }
  child.on('exit', (code) => {
    console.log(prefix(`exited with code ${code}`));
    shutdown(code ?? 1);
  });
  return child;
});

let stopping = false;
function shutdown(code) {
  if (stopping) return;
  stopping = true;
  for (const p of procs) {
    // With shell:true, kill() only stops the shell on Windows; take down the whole tree
    // so wrangler/workerd/vite never linger and serve stale code on the next run.
    if (process.platform === 'win32' && p.pid) spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' });
    else p.kill();
  }
  process.exit(code);
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
