import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const serverProc = spawn(npmCmd, ['run', 'dev'], {
  cwd: rootDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // Retry until ready
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  return false;
}

const ready = await waitForServer('http://127.0.0.1:3000/api/local-osu/auto-pull');
if (!ready) {
  console.error('Timed out waiting for Vite/Express dev server on http://127.0.0.1:3000');
  serverProc.kill();
  process.exit(1);
}

const electronProc = spawn(npxCmd, ['electron', '.'], {
  cwd: rootDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: {
    ...process.env,
    ELECTRON_DEV_URL: 'http://127.0.0.1:3000',
  },
});

electronProc.on('exit', (code) => {
  serverProc.kill();
  process.exit(code ?? 0);
});

process.on('SIGINT', () => {
  electronProc.kill();
  serverProc.kill();
  process.exit(0);
});
