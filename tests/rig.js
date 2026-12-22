// A throwaway gateway on a test rig (tools/rig) with the signed module and the fixture
// projects installed. The gateway is always removed, including when the run fails.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const RIG = process.env.RIG_TOOL || '/home/nigel/Ignition-Work/tools/rig';
const REPO = path.resolve(__dirname, '..');

function rig(args, opts = {}) {
  const r = spawnSync(RIG, args, { encoding: 'utf8', timeout: 20 * 60 * 1000, ...opts });
  return { status: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

function findModl() {
  const dir = path.join(REPO, 'build');
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory() && e.name !== 'node_modules') stack.push(p);
      else if (/\.modl$/.test(e.name) && !/unsigned/.test(e.name)) return p;
    }
  }
  throw new Error('no signed .modl under build/: run ./gradlew build');
}

// Brings a gateway up with the module and projects, runs fn(url), removes the gateway.
async function withGateway({ name, edition = 'standard', projects, fn }) {
  const up = rig(['up', name, '--rig', process.env.RIG_NAME || 'win', '--edition', edition, '--wait', '300']);
  if (up.status !== 0) throw new Error(`rig up failed (${up.status}):\n${up.out}`);
  try {
    const url = (up.out.match(/\burl=(\S+)/) || [])[1];
    if (!url) throw new Error(`no gateway URL in rig up output:\n${up.out}`);
    const args = ['modl', name, findModl()];
    for (const p of projects) args.push('--project', p);
    const m = rig(args);
    if (m.status !== 0) throw new Error(`rig modl failed (${m.status}):\n${m.out}`);
    return await fn(url.replace(/\/$/, ''));
  } finally {
    rig(['down', name]);
  }
}

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mermaid-e2e-'));
module.exports = { withGateway, tmp, REPO, rig };
