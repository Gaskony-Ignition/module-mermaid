// A throwaway Ignition 8.3 gateway in Docker with the unsigned module and the fixture projects
// installed. The container is always removed, including when the run fails.
//
// How 8.3 takes a third-party module (verified against inductiveautomation/ignition:8.3.10):
//   1. the .modl sits in user-lib/modules, owned by the ignition user;
//   2. data/modules.json has an entry { filename, onStartup: "enabled" };
//   3. an unsigned module also needs -Dignition.allowunsignedmodules=true (passed after `--`
//      in the container arguments) and, on the next start, the commissioning screen asks to
//      trust the unsigned certificate and accept the licence; this file clicks through it.
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..');
const IMAGE = process.env.IGNITION_IMAGE || 'inductiveautomation/ignition:8.3.10';
const HOME = '/usr/local/bin/ignition';

function sh(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 10 * 60 * 1000, ...opts });
  if (r.status !== 0 && !opts.allowFail) throw new Error(`${cmd} ${args.join(' ')} failed (${r.status}):\n${r.stdout}${r.stderr}`);
  return (r.stdout || '') + (r.stderr || '');
}
const docker = (...a) => sh('docker', a);

function findModl() {
  const dir = path.join(REPO, 'build');
  const found = fs.readdirSync(dir).filter((f) => /^MermaidChart-.*\.unsigned\.modl$/.test(f));
  if (found.length !== 1) throw new Error(`expected one MermaidChart-*.unsigned.modl in build/ (run ./gradlew assemble), found ${found.length}`);
  return path.join(dir, found[0]);
}

async function status(url) {
  try { return await (await fetch(`${url}/StatusPing`)).json(); } catch (_) { return {}; }
}
async function until(url, pred, what, seconds = 240) {
  for (let i = 0; i < seconds / 2; i++) {
    const s = await status(url);
    if (pred(s)) return s;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`gateway never reached: ${what}`);
}

async function commission(url) {
  const { chromium } = require('playwright');
  const b = await chromium.launch();
  try {
    const p = await b.newPage();
    await p.goto(`${url}/welcome`, { waitUntil: 'networkidle' });
    await p.getByText('Trust', { exact: true }).click();
    await p.getByRole('button', { name: 'Trust Unsigned Module' }).click();
    await p.getByText('Review', { exact: true }).click();
    await p.getByText('I accept the terms in the License Agreement.').click();
    await p.getByRole('button', { name: 'Accept License' }).click();
    await p.getByRole('button', { name: 'Finish Setup' }).click();
    await p.getByRole('button', { name: 'Start Gateway' }).click();
    await p.waitForTimeout(1500);
  } finally { await b.close(); }
}

// Brings a gateway up with the module and project folders, runs fn(url), removes the gateway.
async function withGateway({ name = 'mermaid-e2e', projects, fn }) {
  const port = process.env.GATEWAY_PORT || '8088';
  const url = `http://localhost:${port}`;
  const password = crypto.randomBytes(15).toString('base64url');
  // Development only: REUSE_GATEWAY=1 keeps one gateway between runs (projects are re-copied and the
  // gateway restarted); KEEP_GATEWAY=1 leaves it running. A CI run uses neither.
  const reuse = process.env.REUSE_GATEWAY && sh('docker', ['ps', '-q', '-f', `name=^${name}$`], { allowFail: true }).trim();
  if (reuse) {
    for (const p of projects) {
      sh('docker', ['exec', '-u', '0', name, 'rm', '-rf', `${HOME}/data/projects/${path.basename(p)}`]);
      docker('cp', p, `${name}:${HOME}/data/projects/${path.basename(p)}`);
    }
    docker('exec', '-u', '0', name, 'chown', '-R', 'ignition:ignition', `${HOME}/data/projects`);
    docker('restart', name);
    await until(url, (s) => s.state === 'RUNNING' && !s.details, 'RUNNING after restart');
    await new Promise((r) => setTimeout(r, 8000));
    return await fn(url);
  }
  sh('docker', ['rm', '-f', name], { allowFail: true });
  docker('run', '-d', '--name', name, '-p', `${port}:8088`, '-m', '3g',
    '-e', 'ACCEPT_IGNITION_EULA=Y', '-e', 'GATEWAY_ADMIN_USERNAME=admin', '-e', `GATEWAY_ADMIN_PASSWORD=${password}`,
    '-e', 'IGNITION_EDITION=standard', '-e', 'TZ=UTC',
    IMAGE, '-n', 'mermaid', '-m', '2048', '--', '-Dignition.allowunsignedmodules=true');
  try {
    await until(url, (s) => s.state === 'RUNNING', 'RUNNING after first start');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mermaid-e2e-'));
    docker('cp', findModl(), `${name}:${HOME}/user-lib/modules/MermaidChart-unsigned.modl`);
    docker('cp', `${name}:${HOME}/data/modules.json`, path.join(tmp, 'modules.json'));
    const mj = JSON.parse(fs.readFileSync(path.join(tmp, 'modules.json'), 'utf8'));
    mj['com.gaskony.mermaid'] = { filename: `${HOME}/user-lib/modules/MermaidChart-unsigned.modl`, onStartup: 'enabled' };
    fs.writeFileSync(path.join(tmp, 'modules.json'), JSON.stringify(mj, null, 2));
    docker('cp', path.join(tmp, 'modules.json'), `${name}:${HOME}/data/modules.json`);
    for (const p of projects) docker('cp', p, `${name}:${HOME}/data/projects/${path.basename(p)}`);
    docker('exec', '-u', '0', name, 'chown', '-R', 'ignition:ignition', `${HOME}/user-lib/modules`, `${HOME}/data/modules.json`, `${HOME}/data/projects`);
    docker('restart', name);
    await until(url, (s) => s.details === 'COMMISSIONING', 'commissioning screen for the unsigned module');
    await commission(url);
    await until(url, (s) => s.state === 'RUNNING' && !s.details, 'RUNNING with the module');
    for (let i = 0; i < 60; i++) { // the Perspective route answers once the project is loaded
      const r = await fetch(`${url}/res/gaskony-mermaid/`).catch(() => null);
      const pr = await fetch(`${url}/data/perspective/client/${path.basename(projects[0])}/`).catch(() => null);
      if (r && pr && pr.status !== 404) break;
      await new Promise((r2) => setTimeout(r2, 2000));
    }
    return await fn(url);
  } finally {
    if (!process.env.KEEP_GATEWAY) sh('docker', ['rm', '-f', name], { allowFail: true });
  }
}

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mermaid-fx-'));
module.exports = { withGateway, tmp, REPO };
