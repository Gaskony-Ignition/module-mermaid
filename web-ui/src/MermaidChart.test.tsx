// @vitest-environment jsdom
// Renders the real component with the real Mermaid library and real DOMPurify; Mermaid is not mocked.
// happy-dom cannot host this: DOMPurify there drops the <svg> root, so every strict render comes
// back empty. jsdom has no SVG text measurement (getBBox), so a fixed box stands in for the browser's.
import * as React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DOWNLOAD, DEFAULT_ZOOM } from './options';
import { MermaidChart, MermaidChartProps } from './MermaidChart';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FLOW = 'flowchart LR\n  A[Start] --> B[End]';

function baseProps(over: Partial<MermaidChartProps> = {}): MermaidChartProps {
  return {
    definition: FLOW,
    theme: 'default',
    securityLevel: 'strict',
    fitMode: 'contain',
    padding: 8,
    zoom: { ...DEFAULT_ZOOM },
    zoomLevel: 1,
    download: { ...DEFAULT_DOWNLOAD },
    showError: true,
    edit: { enabled: false },
    style: {},
    ...over,
  };
}

(SVGElement.prototype as unknown as { getBBox: () => object }).getBBox = () => ({ x: 0, y: 0, width: 60, height: 20 });

// jsdom has no ResizeObserver and no layout, so it never reports a size change.
class NoResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = NoResizeObserver;

let host: HTMLDivElement;
let root: Root;
const writes: Array<[string, unknown]> = [];

async function mount(props: MermaidChartProps): Promise<void> {
  const store = {
    // isPreviewing undefined = a Perspective session, not design mode
    view: { page: { parent: {} } },
    props: { write: (path: string, value: unknown) => void writes.push([path, value]) },
  };
  await act(async () => {
    root.render(<MermaidChart props={props} emit={() => ({})} store={store} />);
  });
}

async function settle(until: () => boolean): Promise<void> {
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(until()).toBe(true);
  }, { timeout: 8000, interval: 50 });
}

const svg = (): Element | null => host.querySelector('.mermaid-chart-render-target svg');
const alertBox = (): Element | null => host.querySelector('[role="alert"]');

beforeEach(() => {
  writes.length = 0;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  delete (window as unknown as { fn?: unknown }).fn;
});

describe('MermaidChart with the real Mermaid', () => {
  it('renders a valid definition to an SVG', async () => {
    await mount(baseProps());
    await settle(() => svg() !== null);
    expect(svg()?.innerHTML).toContain('Start');
    expect(alertBox()).toBeNull();
  });

  it('shows the error in a role=alert box and clears the render area for an invalid definition', async () => {
    await mount(baseProps());
    await settle(() => svg() !== null);
    await mount(baseProps({ definition: 'flowchart LR\n  A --> -->' }));
    await settle(() => alertBox() !== null);
    expect(alertBox()?.textContent?.length).toBeGreaterThan(0);
    expect(host.querySelector('.mermaid-chart-render-target')?.innerHTML).toBe('');
  });

  it('shows nothing for an invalid definition when showError is false', async () => {
    await mount(baseProps({ definition: 'flowchart LR\n  A --> -->', showError: false }));
    await settle(() => host.querySelector('.mermaid-chart-render-target')?.innerHTML === '');
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    expect(alertBox()).toBeNull();
    expect(svg()).toBeNull();
  });

  it('reports an empty definition', async () => {
    await mount(baseProps({ definition: '   ' }));
    await settle(() => alertBox() !== null);
    expect(alertBox()?.textContent).toBe('Mermaid definition is empty.');
  });

  it('does not bind a click ... call handler under strict, and does under loose', async () => {
    const fn = vi.fn();
    (window as unknown as { fn?: unknown }).fn = fn;
    const def = `${FLOW}\n  click A call fn()`;
    const clickA = async (): Promise<void> => {
      const node = Array.from(host.querySelectorAll('g.node')).find((n) => n.textContent?.includes('Start'));
      expect(node).toBeTruthy();
      await act(async () => { node!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    };
    await mount(baseProps({ definition: def, securityLevel: 'strict' }));
    await settle(() => svg() !== null);
    await clickA();
    expect(fn).not.toHaveBeenCalled();
    // control: the same definition under loose does bind, so the check above can fail
    // strict still marks the node clickable, so wait for the re-render (new svg id) rather than the class
    const strictId = svg()?.id;
    await mount(baseProps({ definition: def, securityLevel: 'loose' }));
    await settle(() => svg() !== null && svg()?.id !== strictId);
    await clickA();
    expect(fn).toHaveBeenCalled();
  });

  it('renders an unknown securityLevel as strict (no handler bound)', async () => {
    const fn = vi.fn();
    (window as unknown as { fn?: unknown }).fn = fn;
    // getPropsReducer normalises the level; the component receives what the reducer returns
    const { MermaidChartMeta } = await import('./MermaidChart');
    const tree = {
      readString: (k: string, d?: string) => (k === 'securityLevel' ? 'bogus' : k === 'definition' ? `${FLOW}\n  click A call fn()` : d ?? ''),
      readNumber: (_k: string, d?: number) => d ?? 0,
      readBoolean: (_k: string, d?: boolean) => d ?? false,
      readStyle: () => ({ toEmitProps: () => ({}) }),
    };
    const reduced = new MermaidChartMeta().getPropsReducer(tree) as MermaidChartProps;
    expect(reduced.securityLevel).toBe('strict');
    await mount(reduced);
    await settle(() => svg() !== null);
    const node = Array.from(host.querySelectorAll('g.node')).find((n) => n.textContent?.includes('Start'));
    await act(async () => { node!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(fn).not.toHaveBeenCalled();
  });

  it('zoom buttons change the transform and write zoomLevel back', async () => {
    await mount(baseProps());
    await settle(() => svg() !== null);
    const transformEl = (): string => (host.querySelector('.mermaid-chart-render-target')?.parentElement as HTMLElement).style.transform;
    const label = (): string => host.querySelector('.mermaid-chart-zoom-label')?.textContent ?? '';
    const before = transformEl();
    const beforeLabel = label();
    const zoomIn = host.querySelector('button[aria-label="Zoom in"]') as HTMLButtonElement;
    await act(async () => { zoomIn.click(); });
    await settle(() => writes.some(([p]) => p === 'zoomLevel'));
    expect(transformEl()).not.toBe(before);
    expect(label()).not.toBe(beforeLabel);
    const last = writes.filter(([p]) => p === 'zoomLevel').pop()![1] as number;
    expect(last).toBeGreaterThan(0);
    expect(`${Math.round(last * 100)}%`).toBe(label());
  });
});
