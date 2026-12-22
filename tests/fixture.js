// Builds the MermaidTest Perspective project: one page per case under /c/<name>, each a view
// with one Mermaid Chart. The tests drive these pages in a real browser on a rig gateway.
const fs = require('node:fs');
const path = require('node:path');

const PERSP = 'com.inductiveautomation.perspective';
const FLOW = 'flowchart TD\n    A[Start] --> B{Decision}\n    B -->|Yes| C[Render chart]\n    B -->|No| D[Update definition]';
const SECOND = 'flowchart TD\n    Z[Changed] --> Y[Again]';

const script = (body) => ({ component: { onActionPerformed: { config: { script: `\t${body}\n` }, scope: 'G', type: 'script' } } });

// A fixed-size box so a fit mode of "none" lands on 100 % and sizes are comparable.
function view(chart, { custom = {}, propConfig, extra = [] } = {}) {
  const comp = {
    meta: { name: 'Chart' },
    position: { basis: '420px', grow: 0, shrink: 0 },
    props: chart,
    type: 'gaskony.display.mermaid',
  };
  if (propConfig) comp.propConfig = propConfig;
  return {
    custom,
    params: {},
    props: { defaultSize: { height: 640, width: 1366 } },
    root: {
      children: [comp, ...extra],
      meta: { name: 'root' },
      props: { direction: 'column', style: { height: '100%', overflow: 'hidden', width: '100%' } },
      type: 'ia.container.flex',
    },
  };
}

const bind = (path, bidirectional = false) => ({ binding: { config: { ...(bidirectional ? { bidirectional: true } : {}), path }, type: 'property' } });
const button = (name, text, body) => ({ events: script(body), meta: { name }, position: { basis: '30px', grow: 0, shrink: 0 }, props: { text }, type: 'ia.input.button' });

const WIDE = 'flowchart LR\n    A[Alpha] --> B[Bravo] --> C[Charlie] --> D[Delta] --> E[Echo] --> F[Foxtrot]';
const none = { fitMode: 'none' };
const cases = {
  base: { definition: FLOW },
  live: [
    { definition: FLOW, fitMode: 'none' },
    {
      custom: { def: FLOW, theme: 'default', zl: 1 },
      propConfig: { 'props.definition': bind('view.custom.def'), 'props.theme': bind('view.custom.theme'), 'props.zoomLevel': bind('view.custom.zl', true) },
      extra: [
        { meta: { name: 'Zl' }, position: { basis: '24px', grow: 0, shrink: 0 }, propConfig: { 'props.text': { binding: { config: { expression: 'toStr({view.custom.zl})' }, type: 'expr' } } }, props: { text: '' }, type: 'ia.display.label' },
        button('SetDef', 'Set definition', `self.view.custom.def = ${JSON.stringify(SECOND)}`),
        button('SetTheme', 'Set theme', "self.view.custom.theme = 'dark'"),
        button('SetZoom', 'Set zoom', 'self.view.custom.zl = 2'),
      ],
    },
  ],
  themeDefault: { definition: FLOW, theme: 'default' },
  themeDark: { definition: FLOW, theme: 'dark' },
  themeForest: { definition: FLOW, theme: 'forest' },
  secStrict: { definition: 'flowchart TD\n    A[Go] --> B[End]\n    click A call window.__mermaidClicked()', securityLevel: 'strict' },
  secLoose: { definition: 'flowchart TD\n    A[Go] --> B[End]\n    click A call window.__mermaidClicked()', securityLevel: 'loose' },
  secBogus: { definition: 'flowchart TD\n    A[Go] --> B[End]\n    click A call window.__mermaidClicked()', securityLevel: 'bogus' },
  errShow: { definition: 'flowchart TD\n    A[[ -->', showError: true },
  errHide: { definition: 'flowchart TD\n    A[[ -->', showError: false },
  fitContain: { definition: FLOW, fitMode: 'contain', padding: 8 },
  fitWidth: { definition: FLOW, fitMode: 'width', padding: 8 },
  fitHeight: { definition: FLOW, fitMode: 'height', padding: 8 },
  fitContainWide: { definition: WIDE, fitMode: 'contain', padding: 8 },
  fitHeightWide: { definition: WIDE, fitMode: 'height', padding: 8 },
  fitNone: { definition: FLOW, ...none },
  pad8: { definition: FLOW, fitMode: 'contain', padding: 8 },
  pad80: { definition: FLOW, fitMode: 'contain', padding: 80 },
  zoomPlain: { definition: FLOW, ...none },
  zoomOff: { definition: FLOW, ...none, zoom: { enabled: false } },
  zoomNoControls: { definition: FLOW, ...none, zoom: { showControls: false } },
  zoomNoWheel: { definition: FLOW, ...none, zoom: { wheel: false } },
  zoomWheelFree: { definition: FLOW, ...none, zoom: { wheelModifier: false } },
  zoomInitial: { definition: FLOW, ...none, zoom: { initial: 2 } },
  zoomMin: { definition: FLOW, ...none, zoom: { min: 0.75 } },
  zoomMax: { definition: FLOW, ...none, zoom: { max: 1.5 } },
  zoomStep: { definition: FLOW, ...none, zoom: { step: 0.5 } },
  dlOff: { definition: FLOW, download: { enabled: false } },
  dlNoControls: { definition: FLOW, download: { showControls: false } },
  dlNoSvg: { definition: FLOW, download: { svg: false } },
  styled: { definition: FLOW, style: { backgroundColor: 'rgb(255, 0, 0)', classes: 'mermaid-test-class' } },
  editOn: { definition: FLOW, edit: { enabled: true } },
};

function write(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n');
}
const resource = (files, ts) => ({
  scope: 'G', version: 1, restricted: false, overridable: true, files,
  attributes: { lastModification: { actor: 'test', timestamp: ts } },
});

// Writes <outDir>/MermaidTest and returns its path (the folder name is the project name).
function build(outDir) {
  const root = path.join(outDir, 'MermaidTest');
  const ts = '2026-12-22T00:00:00Z';
  write(path.join(root, 'project.json'), { title: 'Mermaid Test', description: 'Mermaid Chart test fixture', enabled: true, inheritable: false });
  const pages = {};
  for (const [name, spec] of Object.entries(cases)) {
    const [chart, opts] = Array.isArray(spec) ? spec : [spec, undefined];
    const dir = path.join(root, PERSP, 'views', 'Cases', name);
    write(path.join(dir, 'view.json'), view(chart, opts));
    write(path.join(dir, 'resource.json'), resource(['view.json'], ts));
    pages[`/c/${name}`] = { title: name, viewPath: `Cases/${name}` };
  }
  const pc = path.join(root, PERSP, 'page-config');
  write(path.join(pc, 'config.json'), { pages });
  write(path.join(pc, 'resource.json'), resource(['config.json'], ts));
  return root;
}

module.exports = { build, cases, FLOW, SECOND };
