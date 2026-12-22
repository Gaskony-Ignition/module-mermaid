// Suite perspective-e2e: a Docker gateway with the unsigned module and the fixture and demo
// projects, then tests/perspective.test.js in a real browser against it. The gateway is removed
// when the run ends, pass or fail. Needs `./gradlew assemble` first (build/*.unsigned.modl).
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { withGateway, tmp, REPO } = require('./rig');
const fixture = require('./fixture');

(async () => {
  const projects = [fixture.build(tmp()), path.join(REPO, 'demo', 'MermaidChart_Demo')];
  let failed = false;
  await withGateway({
    projects,
    fn: async (url) => {
      const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...(process.env.TEST_PATTERN ? ['--test-name-pattern', process.env.TEST_PATTERN] : []), path.join(__dirname, 'perspective.test.js')], {
        stdio: 'inherit',
        env: { ...process.env, GATEWAY_URL: url, EDITION: 'standard' },
      });
      if (r.status !== 0) failed = true;
    },
  });
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
