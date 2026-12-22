// @vitest-environment jsdom
// The graphical editor driven through its real toolbar, inside the real MermaidChart in design
// mode, with the real Mermaid parser and renderer: click a node, press a toolbar button, read the
// definition the editor wrote. The Designer itself is the one stand-in: a store whose
// view.page.parent.isPreviewing is false is "design mode", and the `deep-selected` class that the
// Designer puts on the component root after a double-click is set by hand. The inventory rows for
// these actions stay uncovered until a real Designer runs them.
import * as React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DOWNLOAD, DEFAULT_ZOOM } from './options';
import { MermaidChart, MermaidChartProps } from './MermaidChart';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

(SVGElement.prototype as unknown as { getBBox: () => object }).getBBox = () => ({ x: 0, y: 0, width: 60, height: 20 });
class NoResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = NoResizeObserver;

(globalThis as { SVGPathElement?: unknown }).SVGPathElement ??= class SVGPathElementStub {};

const START = 'flowchart TB\n    A[Start]\n    B[Finish]\n    A --> B';

// Each test mounts the real Mermaid and runs several renders in jsdom, which is slow.
vi.setConfig({ testTimeout: 30000 });

let host: HTMLDivElement;
let root: Root;
let current: string;
let writes: string[];

function props(definition: string, editEnabled = true): MermaidChartProps {
  return {
    definition, theme: 'default', securityLevel: 'strict', fitMode: 'contain', padding: 8,
    zoom: { ...DEFAULT_ZOOM }, zoomLevel: 1, download: { ...DEFAULT_DOWNLOAD }, showError: true,
    edit: { enabled: editEnabled }, style: {},
  };
}

// Holds the definition the way a Perspective binding would: the editor writes, the chart re-renders.
function Harness({ initial, isPreviewing, editEnabled }: { initial: string; isPreviewing: boolean | undefined; editEnabled: boolean }): React.ReactElement {
  const [definition, setDefinition] = React.useState(initial);
  current = definition;
  const store = React.useMemo(() => ({
    view: { page: { parent: { isPreviewing } } },
    props: { write: (path: string, value: unknown) => { if (path === 'definition') { writes.push(value as string); setDefinition(value as string); } } },
  }), [isPreviewing]);
  return <MermaidChart props={props(definition, editEnabled)} emit={(s?: { classes?: string[] }) => ({ className: (s?.classes ?? []).join(' ') })} store={store} />;
}

// design: the Designer's design mode (isPreviewing false); session: a Perspective session (it is undefined)
async function mount(initial = START, mode: 'design' | 'session' = 'design', editEnabled = true): Promise<void> {
  await act(async () => { root.render(<Harness initial={initial} isPreviewing={mode === 'design' ? false : undefined} editEnabled={editEnabled} />); });
  await vi.waitFor(() => expect(host.querySelector('.mermaid-chart-render-target svg')).not.toBeNull(), { timeout: 8000, interval: 50 });
}

async function deepSelect(): Promise<void> {
  await act(async () => { host.querySelector('.mermaid-chart-component')!.classList.add('deep-selected'); });
}

const toolbar = (): Element | null => host.querySelector('.mermaid-chart-edit-toolbar');
const button = (name: string): HTMLButtonElement => {
  const b = Array.from(toolbar()!.querySelectorAll('button')).find((x) => (x.getAttribute('aria-label') ?? x.textContent ?? '').trim().startsWith(name));
  if (!b) throw new Error(`no toolbar button "${name}"`);
  return b as HTMLButtonElement;
};
const press = async (name: string): Promise<void> => {
  await act(async () => { button(name).click(); });
};
const menuItem = (name: string): HTMLButtonElement =>
  Array.from(host.querySelectorAll('[role="menuitemradio"]')).find((x) => x.textContent === name) as HTMLButtonElement;
const nodeEl = (label: string): Element => {
  const el = Array.from(host.querySelectorAll('g.node')).find((n) => n.textContent?.includes(label));
  if (!el) throw new Error(`no node "${label}"`);
  return el;
};
const clickNode = async (label: string, shiftKey = false): Promise<void> => {
  await act(async () => { nodeEl(label).dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey })); });
};
// An edit parses and re-renders asynchronously: wait for the write and for the new diagram.
const wrote = async (count: number): Promise<string> => {
  await vi.waitFor(async () => { await act(async () => {}); expect(writes.length).toBe(count); }, { timeout: 8000, interval: 50 });
  await vi.waitFor(async () => { await act(async () => {}); expect(host.querySelector('.mermaid-chart-render-target svg')).not.toBeNull(); }, { timeout: 8000, interval: 50 });
  return writes[count - 1];
};
const settled = async (): Promise<void> => {
  await vi.waitFor(async () => { await act(async () => {}); expect(button('Undo')).toBeTruthy(); }, { timeout: 8000, interval: 50 });
  // the editor parses the definition before it knows its nodes
  await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
};

beforeEach(() => {
  writes = [];
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe('FlowEditor toolbar', () => {
  it('shows only in design mode, with edit.enabled, once deep-selected', async () => {
    await mount(START, 'design', true);
    expect(toolbar()).toBeNull();
    await deepSelect();
    expect(toolbar()).not.toBeNull();
    await act(async () => root.unmount());
    root = createRoot(host);
    await mount(START, 'design', false);
    await deepSelect();
    expect(toolbar()).toBeNull();
    await act(async () => root.unmount());
    root = createRoot(host);
    await mount(START, 'session', true);
    await deepSelect();
    expect(toolbar()).toBeNull();
  });

  it('Add node without a selection adds an unlinked node; with a node selected it links from it', async () => {
    await mount();
    await deepSelect();
    await settled();
    await press('Add node');
    const unlinked = await wrote(1);
    expect(unlinked).toMatch(/New node/);
    expect(unlinked).toMatch(/A --> B/);
    await clickNode('Start');
    await press('Add node');
    const linked = await wrote(2);
    expect(linked.match(/New node/g)?.length).toBe(2);
    expect(linked).toMatch(/A --> \w+/);
    const added = linked.split('\n').filter((l) => /^\s*A --> /.test(l));
    expect(added.length).toBe(2);
  });

  it('Connect adds an edge from the selected node to the next node clicked', async () => {
    await mount('flowchart TB\n    A[Start]\n    B[Finish]');
    await deepSelect();
    await settled();
    await clickNode('Start');
    await press('Connect');
    await clickNode('Finish');
    expect(await wrote(1)).toMatch(/A --> B/);
  });

  it('Rename writes the typed label on Enter and nothing on Escape', async () => {
    await mount();
    await deepSelect();
    await settled();
    await clickNode('Start');
    await press('Rename');
    expect((host.querySelector('input') as HTMLInputElement).value).toBe('Start');
    const type = async (value: string, key: string): Promise<void> => {
      const input = host.querySelector('input') as HTMLInputElement;
      await act(async () => {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        set.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => { input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); });
    };
    await type('Ignored', 'Escape');
    expect(host.querySelector('input')).toBeNull();
    expect(writes).toHaveLength(0);
    await press('Rename');
    await type('Pump station', 'Enter');
    const out = await wrote(1);
    expect(out).toMatch(/A\["?Pump station"?\]/);
    expect(out).not.toMatch(/Start/);
  });

  it('Shape changes the selected node from square to the picked shape', async () => {
    await mount();
    await deepSelect();
    await settled();
    await clickNode('Start');
    await press('Shape');
    expect(menuItem('square').getAttribute('aria-checked')).toBe('true');
    await act(async () => { menuItem('circle').click(); });
    expect(await wrote(1)).toMatch(/A\(\(\s*"?Start"?\s*\)\)/);
  });

  it('Edge label labels the selected edge', async () => {
    await mount();
    await deepSelect();
    await settled();
    expect(button('Edge label').disabled).toBe(true);
    await clickNode('Start');
    await act(async () => { nodeEl('Finish').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true })); });
    expect(button('Edge label').disabled).toBe(false);
    await press('Edge label');
    const input = host.querySelector('input') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'flows to');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(await wrote(1)).toMatch(/A -->\|"?flows to"?\| B/);
  });

  it('Delete removes the selected node and its edges', async () => {
    await mount();
    await deepSelect();
    await settled();
    expect(button('Delete').disabled).toBe(true);
    await clickNode('Finish');
    await press('Delete');
    const out = await wrote(1);
    expect(out).not.toMatch(/Finish/);
    expect(out).not.toMatch(/-->/);
    expect(out).toMatch(/Start/);
  });

  it('Direction rewrites the flowchart direction', async () => {
    await mount();
    await deepSelect();
    await settled();
    await press('Direction');
    expect(menuItem('Top to bottom').getAttribute('aria-checked')).toBe('true');
    await act(async () => { menuItem('Left to right').click(); });
    expect(await wrote(1)).toMatch(/^flowchart LR/);
  });

  it('Undo restores the text before the last edit and Redo reapplies it', async () => {
    await mount();
    await deepSelect();
    await settled();
    expect(button('Undo').disabled).toBe(true);
    await press('Direction');
    await act(async () => { menuItem('Right to left').click(); });
    const edited = await wrote(1);
    expect(edited).toMatch(/^flowchart RL/);
    await vi.waitFor(() => expect(button('Undo').disabled).toBe(false));
    await press('Undo');
    const undone = await wrote(2);
    expect(undone).toMatch(/^flowchart TB/);
    expect(button('Redo').disabled).toBe(false);
    await press('Redo');
    expect(await wrote(3)).toBe(edited);
  });

  it('asks before the first edit rewrites a definition with comments, and Cancel leaves it alone', async () => {
    await mount('flowchart TB\n    %% keep me\n    A[Start] --> B[Finish]');
    await deepSelect();
    await settled();
    await press('Direction');
    await act(async () => { menuItem('Left to right').click(); });
    await vi.waitFor(() => expect(toolbar()!.textContent).toMatch(/Editing rewrites this definition/));
    expect(writes).toHaveLength(0);
    await press('Cancel');
    expect(writes).toHaveLength(0);
    await press('Direction');
    await act(async () => { menuItem('Left to right').click(); });
    await vi.waitFor(() => expect(toolbar()!.textContent).toMatch(/Continue/));
    await press('Continue');
    const out = await wrote(1);
    expect(out).toMatch(/^flowchart LR/);
    expect(out).not.toMatch(/keep me/);
  });

  it('says so for a diagram type it cannot edit', async () => {
    await mount('sequenceDiagram\n    Alice->>Bob: Hi');
    await deepSelect();
    expect(toolbar()!.textContent).toMatch(/Graphical editing supports flowcharts/);
    expect(current).toMatch(/sequenceDiagram/);
  });
});
