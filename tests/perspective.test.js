// Real-browser tests for the Mermaid Chart component: Playwright opens Perspective pages on a
// rig gateway that has the signed module and the fixture projects installed (run-perspective.js
// sets that up and passes GATEWAY_URL). Every check reads the rendered page: the SVG, the zoom
// label, the downloaded file, the pixels the diagram occupies.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { chromium } = (() => {
  for (const c of ['playwright', ...fs.readdirSync('/Home-Claude').filter((d) => /toolkit/.test(d))
    .map((d) => `/Home-Claude/${d}/plugins/ignition/skills/verify-view/tool/node_modules/playwright`)]) {
    try { return require(c); } catch (_) { /* next */ }
  }
  throw new Error('playwright not found');
})();

const GW = process.env.GATEWAY_URL;
const EDITION = process.env.EDITION || 'standard';
assert.ok(GW, 'GATEWAY_URL not set: run tests/run-perspective.js');

let browser;
test.before(async () => { browser = await chromium.launch({ headless: true }); });
test.after(async () => { await browser.close(); });

const CHART = '.mermaid-chart-component';
const SVG = `${CHART} svg`;
const LABEL = '.mermaid-chart-zoom-label';

// Opens a page. ready: 'svg' waits for a rendered and fitted diagram, 'error' for the error box,
// 'wait' for the component and then a fixed pause (to prove something does not appear).
async function open(page, { project = 'MermaidTest', ready = 'svg' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 640 }, acceptDownloads: true });
  const p = await ctx.newPage();
  await p.goto(`${GW}/data/perspective/client/${project}${page}`, { waitUntil: 'domcontentloaded' });
  if (ready === 'svg') {
    await p.waitForSelector(SVG, { timeout: 60000 });
    await settle(p);
  } else if (ready === 'error') {
    await p.waitForSelector('.mermaid-chart-error', { timeout: 60000 });
  } else {
    await p.waitForSelector(CHART, { timeout: 60000 });
    await p.waitForTimeout(4000);
  }
  return p;
}
const openCase = (name, opts) => open(`/c/${name}`, opts);

// The diagram is fitted once its transform stops changing.
async function settle(p) {
  let last = '';
  for (let i = 0; i < 60; i++) {
    const t = await p.evaluate(() => document.querySelector('.react-transform-component')?.style.transform ?? '');
    if (t && t === last) return;
    last = t;
    await p.waitForTimeout(200);
  }
  throw new Error('diagram transform never settled');
}
const label = async (p) => Number.parseInt(await p.locator(LABEL).innerText(), 10);
const svgBox = (p) => p.locator(SVG).first().boundingBox();
const viewportBox = (p) => p.locator('.mermaid-chart-viewport').boundingBox();
const btn = (p, name) => p.getByRole('button', { name, exact: true });
const svgText = (p) => p.locator(SVG).first().textContent();
const nodeFill = (p) => p.evaluate(() => getComputedStyle(document.querySelector('.mermaid-chart-component svg .node rect, .mermaid-chart-component svg .node polygon')).fill);
const labelIs = (p, n) => p.waitForFunction(([sel, v]) => Number.parseInt(document.querySelector(sel).innerText, 10) === v, [LABEL, n], { timeout: 10000 });
// Wheel over the diagram, with Ctrl held when asked.
async function wheel(p, deltaY, ctrl) {
  const b = await viewportBox(p);
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  if (ctrl) await p.keyboard.down('Control');
  await p.mouse.wheel(0, deltaY);
  if (ctrl) await p.keyboard.up('Control');
  await p.waitForTimeout(600);
}

if (EDITION === 'maker') {
  test('Component renders and zooms in a session on Maker edition', async () => {
    const p = await openCase('zoomPlain');
    assert.match(await svgText(p), /Start/);
    assert.strictEqual(await label(p), 100);
    await btn(p, 'Zoom in').click();
    await labelIs(p, 125);
  });
} else {
  defineStandardTests();
}

function defineStandardTests() {
  test('Component renders and zooms in a session on Standard edition', async () => {
    const p = await openCase('zoomPlain');
    assert.match(await svgText(p), /Start/);
    assert.strictEqual(await label(p), 100);
    await btn(p, 'Zoom in').click();
    await labelIs(p, 125);
  });

  test('Set definition: the SVG shows the definition, and a script write re-renders it', async () => {
    const p = await openCase('live');
    assert.match(await svgText(p), /Start/);
    await p.getByRole('button', { name: 'Set definition' }).click();
    await p.waitForFunction(() => /Changed/.test(document.querySelector('.mermaid-chart-component svg')?.textContent ?? ''));
    const t = await svgText(p);
    assert.match(t, /Again/);
    assert.doesNotMatch(t, /Start/);
  });

  test('Set theme: each theme paints the nodes differently, and a script write switches it', async () => {
    const d = await nodeFill(await openCase('themeDefault'));
    const k = await nodeFill(await openCase('themeDark'));
    const f = await nodeFill(await openCase('themeForest'));
    assert.notStrictEqual(d, k);
    assert.notStrictEqual(d, f);
    assert.notStrictEqual(k, f);
    const p = await openCase('live');
    assert.strictEqual(await nodeFill(p), d);
    await p.getByRole('button', { name: 'Set theme' }).click();
    await p.waitForFunction((b) => {
      const el = document.querySelector('.mermaid-chart-component svg .node rect, .mermaid-chart-component svg .node polygon');
      return el && getComputedStyle(el).fill !== b;
    }, d);
    assert.strictEqual(await nodeFill(p), k);
  });

  // Clicking the node runs window.__mermaidClicked only when Mermaid bound the click.
  async function clicksAfterNodeClick(name) {
    const p = await openCase(name);
    await p.evaluate(() => { window.__clicks = 0; window.__mermaidClicked = () => { window.__clicks += 1; }; });
    await p.locator(`${SVG} .node`).first().click();
    await p.waitForTimeout(500);
    return p.evaluate(() => window.__clicks);
  }
  test('Set securityLevel: strict and an unknown value bind no click; loose runs it', async () => {
    assert.strictEqual(await clicksAfterNodeClick('secStrict'), 0);
    assert.strictEqual(await clicksAfterNodeClick('secBogus'), 0);
    assert.strictEqual(await clicksAfterNodeClick('secLoose'), 1);
  });

  test('Set showError: a bad definition shows the error box only when showError is true', async () => {
    const shown = await openCase('errShow', { ready: 'error' });
    assert.ok((await shown.locator('.mermaid-chart-error').innerText()).length > 0);
    assert.strictEqual(await shown.locator(SVG).count(), 0);
    const hidden = await openCase('errHide', { ready: 'wait' });
    assert.strictEqual(await hidden.locator('.mermaid-chart-error').count(), 0);
    assert.strictEqual(await hidden.locator(SVG).count(), 0);
  });

  test('Set fitMode: none is 100 %, width fills the width, height and contain fit the height', async () => {
    assert.strictEqual(await label(await openCase('fitNone')), 100);
    const contain = await openCase('fitContain');
    const width = await openCase('fitWidth');
    const height = await openCase('fitHeight');
    const c = await label(contain);
    assert.ok(c < 100, `contain on a tall diagram scales down, got ${c}`);
    const vb = await viewportBox(width);
    const wb = await svgBox(width);
    assert.ok(Math.abs(wb.width - (vb.width - 16)) < 4, `width fit spans the viewport less padding: ${wb.width} of ${vb.width}`);
    assert.strictEqual(await label(height), c);
    // On a wide diagram the two part: contain fits the width, height is limited only by max zoom.
    const wide = await label(await openCase('fitContainWide'));
    const wideHeight = await label(await openCase('fitHeightWide'));
    assert.ok(wideHeight > wide, `height ${wideHeight} should exceed contain ${wide} on a wide diagram`);
  });

  test('Set padding: more padding leaves more room round the diagram', async () => {
    const room = async (name) => {
      const p = await openCase(name);
      const v = await viewportBox(p);
      const s = await svgBox(p);
      return v.height - s.height;
    };
    const small = await room('pad8');
    const big = await room('pad80');
    assert.ok(big >= 160 - 1, `80 px padding leaves at least 160 px free vertically, got ${big}`);
    assert.ok(big > small + 100, `free height ${big} vs ${small}`);
  });

  test('Set zoom.enabled: off removes the controls and ignores wheel and drag', async () => {
    const p = await openCase('zoomOff');
    assert.strictEqual(await p.locator(LABEL).count(), 0);
    const before = await svgBox(p);
    await wheel(p, -300, true);
    await p.mouse.move(before.x + 20, before.y + 20);
    await p.mouse.down();
    await p.mouse.move(before.x + 120, before.y + 70, { steps: 8 });
    await p.mouse.up();
    const after = await svgBox(p);
    assert.deepStrictEqual([after.x, after.y, after.width], [before.x, before.y, before.width]);
  });

  test('Set zoom.showControls: off hides the zoom buttons but the wheel still zooms', async () => {
    const p = await openCase('zoomNoControls');
    assert.strictEqual(await p.locator(LABEL).count(), 0);
    assert.strictEqual(await btn(p, 'Zoom in').count(), 0);
    const before = await svgBox(p);
    await wheel(p, -300, true);
    assert.ok((await svgBox(p)).width > before.width);
  });

  test('Set zoom.wheel: off ignores Ctrl + wheel, on zooms with it', async () => {
    const off = await openCase('zoomNoWheel');
    const b = await svgBox(off);
    await wheel(off, -300, true);
    assert.strictEqual((await svgBox(off)).width, b.width);
    const on = await openCase('zoomPlain');
    const a = await svgBox(on);
    await wheel(on, -300, true);
    assert.ok((await svgBox(on)).width > a.width);
  });

  test('Set zoom.wheelModifier: a plain wheel zooms only when the modifier is not required', async () => {
    const req = await openCase('zoomPlain');
    const a = await svgBox(req);
    await wheel(req, -300, false);
    assert.strictEqual((await svgBox(req)).width, a.width);
    const free = await openCase('zoomWheelFree');
    const f = await svgBox(free);
    await wheel(free, -300, false);
    assert.ok((await svgBox(free)).width > f.width);
  });

  test('Set zoom.initial: the diagram opens at the initial zoom', async () => {
    const p = await openCase('zoomInitial');
    assert.strictEqual(await label(p), 200);
    const b = await svgBox(p);
    assert.ok(Math.abs(b.width - 720) < 4, `360 px diagram at 200 % is 720 px, got ${b.width}`);
  });

  test('Set zoom.min: zoom out stops at the minimum and the button disables', async () => {
    const p = await openCase('zoomMin');
    await btn(p, 'Zoom out').click();
    await labelIs(p, 75);
    await p.waitForFunction(() => [...document.querySelectorAll('button')].find((b) => b.title === 'Zoom out').disabled);
    assert.strictEqual(await label(p), 75);
  });

  test('Set zoom.max: zoom in stops at the maximum and the button disables', async () => {
    const p = await openCase('zoomMax');
    await btn(p, 'Zoom in').click();
    await labelIs(p, 125);
    await btn(p, 'Zoom in').click();
    await labelIs(p, 150);
    await p.waitForFunction(() => [...document.querySelectorAll('button')].find((b) => b.title === 'Zoom in').disabled);
  });

  test('Set zoom.step: each click zooms by the step', async () => {
    const dflt = await openCase('zoomPlain');
    await btn(dflt, 'Zoom in').click();
    await labelIs(dflt, 125);
    const p = await openCase('zoomStep');
    await btn(p, 'Zoom in').click();
    await labelIs(p, 150);
  });

  test('Zoom in, Zoom out and Fit buttons change the scale of the SVG', async () => {
    const p = await openCase('zoomPlain');
    const base = (await svgBox(p)).width;
    await btn(p, 'Zoom in').click();
    await labelIs(p, 125);
    assert.ok(Math.abs((await svgBox(p)).width - base * 1.25) < 3);
    await btn(p, 'Zoom in').click();
    await labelIs(p, 150);
    await btn(p, 'Fit to view').click();
    await labelIs(p, 100);
    assert.ok(Math.abs((await svgBox(p)).width - base) < 3);
    await btn(p, 'Zoom out').click();
    await labelIs(p, 75);
    assert.ok(Math.abs((await svgBox(p)).width - base * 0.75) < 3);
  });

  test('Wheel zoom: Ctrl + wheel up zooms in and down zooms out; a plain wheel does nothing', async () => {
    const p = await openCase('zoomPlain');
    const base = (await svgBox(p)).width;
    await wheel(p, -300, false);
    assert.strictEqual((await svgBox(p)).width, base);
    await wheel(p, -300, true);
    const zoomed = (await svgBox(p)).width;
    assert.ok(zoomed > base);
    await wheel(p, 300, true);
    assert.ok((await svgBox(p)).width < zoomed);
  });

  test('Pan by dragging moves the diagram with the pointer', async () => {
    const p = await openCase('zoomPlain');
    const before = await svgBox(p);
    const sx = before.x + before.width / 2;
    const sy = before.y + before.height / 2;
    await p.mouse.move(sx, sy);
    await p.mouse.down();
    await p.mouse.move(sx + 90, sy + 40, { steps: 10 });
    await p.mouse.up();
    const after = await svgBox(p);
    assert.ok(Math.abs(after.x - before.x - 90) < 3, `moved ${after.x - before.x} px right`);
    assert.ok(Math.abs(after.y - before.y - 40) < 3, `moved ${after.y - before.y} px down`);
  });

  test('Set zoomLevel: a script write zooms the diagram, and a user zoom writes it back', async () => {
    const p = await openCase('live');
    const base = (await svgBox(p)).width;
    const zl = p.locator('[data-component="ia.display.label"]').first();
    assert.match(await zl.innerText(), /^1(\.0)?$/);
    await btn(p, 'Zoom in').click();
    await p.waitForFunction(() => document.querySelector('[data-component="ia.display.label"]').innerText.trim() === '1.25');
    await p.getByRole('button', { name: 'Set zoom' }).click();
    await labelIs(p, 200);
    assert.ok((await svgBox(p)).width > base * 1.5);
  });

  test('Download menu opens and closes', async () => {
    const p = await openCase('base');
    const menu = p.getByRole('menu');
    assert.strictEqual(await menu.count(), 0);
    await btn(p, 'Download diagram').click();
    await menu.waitFor();
    await btn(p, 'Download diagram').click();
    await menu.waitFor({ state: 'detached' });
    await btn(p, 'Download diagram').click();
    await menu.waitFor();
    await p.mouse.click(5, 5);
    await menu.waitFor({ state: 'detached' });
  });

  test('Download > SVG saves the diagram as a file', async () => {
    const p = await openCase('base');
    await btn(p, 'Download diagram').click();
    const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('menuitem', { name: 'SVG' }).click()]);
    assert.match(dl.suggestedFilename(), /^mermaid-diagram-\d+\.svg$/);
    const body = fs.readFileSync(await dl.path(), 'utf8');
    assert.match(body, /^<\?xml version="1.0"/);
    assert.match(body, /<svg[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(body, /Start/);
    assert.match(body, /Render chart/);
    assert.strictEqual(await p.getByRole('menu').count(), 0);
  });

  test('Set download.enabled / showControls / svg: each hides the Download control', async () => {
    const has = async (name) => (await openCase(name)).getByRole('button', { name: 'Download diagram' }).count();
    assert.strictEqual(await has('base'), 1);
    assert.strictEqual(await has('dlOff'), 0);
    assert.strictEqual(await has('dlNoControls'), 0);
    assert.strictEqual(await has('dlNoSvg'), 0);
  });

  test('Set style: inline style and classes reach the component root', async () => {
    const p = await openCase('styled');
    const root = p.locator(CHART);
    assert.strictEqual(await root.evaluate((e) => getComputedStyle(e).backgroundColor), 'rgb(255, 0, 0)');
    assert.strictEqual(await root.evaluate((e) => e.classList.contains('psc-mermaid-test-class')), true);
  });

  test('Set edit.enabled: a session shows no editor, only the diagram', async () => {
    const p = await openCase('editOn');
    assert.match(await svgText(p), /Start/);
    assert.strictEqual(await p.locator('.mermaid-chart-edit-toolbar').count(), 0);
  });

  const demoNav = async (p, button, path, text) => {
    await btn(p, button).click();
    await p.waitForURL(`**${path}`);
    await p.waitForFunction((t) => new RegExp(t).test(document.querySelector('.mermaid-chart-component svg')?.textContent ?? ''), text);
  };

  test('Demo project view: Flowchart', async () => {
    const p = await open('/', { project: 'MermaidChart_Demo' });
    assert.match(await svgText(p), /Raw water intake/);
    assert.match(await svgText(p), /Clear water storage/);
    assert.strictEqual(await p.getByText('Mermaid Chart Demo — Flowchart').count(), 1);
    assert.strictEqual(await btn(p, 'Zoom in').count(), 1);
    assert.strictEqual(await btn(p, 'Download diagram').count(), 1);
    await demoNav(p, 'State diagram', '/state', '.');
  });

  test('Demo project view: StateDiagram', async () => {
    const p = await open('/state', { project: 'MermaidChart_Demo' });
    assert.strictEqual(await p.getByText('Mermaid Chart Demo — State diagram').count(), 1);
    assert.ok((await svgText(p)).length > 10);
    await demoNav(p, 'Flowchart', '/', 'Raw water intake');
  });

  test('Demo project view: Editor', async () => {
    const p = await open('/editor', { project: 'MermaidChart_Demo' });
    assert.strictEqual(await p.getByText('Mermaid Chart Demo — Editor').count(), 1);
    assert.match(await svgText(p), /Decision/);
    assert.strictEqual(await p.locator('.mermaid-chart-edit-toolbar').count(), 0);
    await demoNav(p, 'State diagram', '/state', '.');
  });
}
