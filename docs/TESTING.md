# Mermaid Chart Module - Testing

How the module is tested and which actions have a test. Build and install steps are in
[README.md](../README.md).

## Running the tests

Unit suite only: Vitest in `web-ui/src`. `flowModel.test.ts` round-trips flowcharts through the
real Mermaid parser (happy-dom). `MermaidChart.test.tsx` renders the real `MermaidChart`
component with the real Mermaid and DOMPurify under jsdom; the only stand-ins are a fixed
`getBBox` box (jsdom has no SVG text measurement) and a `ResizeObserver` that never fires.
happy-dom cannot host that file: DOMPurify there drops the `<svg>` root, so every strict render
comes back empty. There is no Java test source in the module.

```bash
cd web-ui && npm test       # frontend only
./gradlew check             # runs the same suite as the web-ui frontendTest task
./gradlew build             # runs check, so it also runs the suite, then packages the .modl
```

`./gradlew build` needs the signing keystore from `gradle.properties` (see
`gradle.properties.template`); without it the build still writes `MermaidChart-<version>.unsigned.modl`
but `verifyModulePackaging` fails because it looks for the signed file name. The test count is
whatever `npm test` prints; it is not recorded here so it cannot go stale.

## Action inventory

Every action a user can take or property they can set, enumerated from `common/src/main/resources/mermaid.props.json`
(20 settable properties, counting each nested one once),
`web-ui/src/MermaidChart.tsx`, `web-ui/src/FlowEditor.tsx`, `designer/` and `demo/`. A row counts as
covered only when a test does the action on the real surface (a real gateway rendering the
component in a real browser, or the real Designer) and checks the real result. Vitest unit and
component tests do not count, so they appear only as the `(unit: ...)` pointer on an uncovered
row. There is no real-surface suite yet, so every row is uncovered.

| Action | Surface | Test | Suite |
|---|---|---|---|
| Set `definition` | Perspective session | uncovered (unit: web-ui/src/MermaidChart.test.tsx) |  |
| Set `theme` | Perspective session | uncovered (unit: web-ui/src/options.test.ts) |  |
| Set `securityLevel` (unknown value renders as strict; `click ... call` not bound under strict) | Perspective session | uncovered (unit: web-ui/src/MermaidChart.test.tsx, web-ui/src/options.test.ts) |  |
| Set `showError` | Perspective session | uncovered (unit: web-ui/src/MermaidChart.test.tsx) |  |
| Set `fitMode` | Perspective session | uncovered (unit: web-ui/src/options.test.ts) |  |
| Set `padding` | Perspective session | uncovered (unit: web-ui/src/options.test.ts) |  |
| Set `zoom.enabled` | Perspective session | uncovered |  |
| Set `zoom.showControls` | Perspective session | uncovered |  |
| Set `zoom.wheel` | Perspective session | uncovered |  |
| Set `zoom.wheelModifier` | Perspective session | uncovered (unit: web-ui/src/options.test.ts) |  |
| Set `zoom.initial` | Perspective session | uncovered (unit: web-ui/src/options.test.ts) |  |
| Set `zoom.min` | Perspective session | uncovered (unit: web-ui/src/options.test.ts) |  |
| Set `zoom.max` | Perspective session | uncovered (unit: web-ui/src/options.test.ts) |  |
| Set `zoom.step` | Perspective session | uncovered |  |
| Set `zoomLevel` (a script write changes the zoom; a user zoom writes it back) | Perspective session | uncovered (unit: web-ui/src/MermaidChart.test.tsx) |  |
| Set `download.enabled` | Perspective session | uncovered |  |
| Set `download.showControls` | Perspective session | uncovered |  |
| Set `download.svg` | Perspective session | uncovered |  |
| Set `edit.enabled` | Designer | uncovered |  |
| Set `style` (Perspective style and classes) | Perspective session | uncovered |  |
| Zoom out button (-) | Perspective session | uncovered |  |
| Fit button | Perspective session | uncovered (unit: web-ui/src/options.test.ts) |  |
| Zoom in button (+) | Perspective session | uncovered (unit: web-ui/src/MermaidChart.test.tsx) |  |
| Wheel zoom (Ctrl or Cmd held unless `zoom.wheelModifier` is false) | Perspective session | uncovered |  |
| Pan by dragging | Perspective session | uncovered |  |
| Download menu opens and closes | Perspective session | uncovered |  |
| Download > SVG saves the diagram as a file | Perspective session | uncovered |  |
| Editor toolbar: Add node | Designer | uncovered (unit: web-ui/src/flowModel.test.ts) |  |
| Editor toolbar: Connect | Designer | uncovered (unit: web-ui/src/flowModel.test.ts) |  |
| Editor toolbar: Rename | Designer | uncovered (unit: web-ui/src/flowModel.test.ts) |  |
| Editor toolbar: Shape | Designer | uncovered (unit: web-ui/src/flowModel.test.ts) |  |
| Editor toolbar: Edge label | Designer | uncovered (unit: web-ui/src/flowModel.test.ts) |  |
| Editor toolbar: Delete | Designer | uncovered (unit: web-ui/src/flowModel.test.ts) |  |
| Editor toolbar: Direction | Designer | uncovered (unit: web-ui/src/flowModel.test.ts) |  |
| Editor toolbar: Undo | Designer | uncovered (unit: web-ui/src/editorLogic.test.ts) |  |
| Editor toolbar: Redo | Designer | uncovered (unit: web-ui/src/editorLogic.test.ts) |  |
| Component in the Designer palette | Designer | uncovered |  |
| Design-mode gating (zoom, wheel and pan off so the component can be selected; editor only when deep-selected) | Designer | uncovered (unit: web-ui/src/editorLogic.test.ts) |  |
| Component renders and zooms in a session on Standard edition | Perspective session | uncovered |  |
| Component renders and zooms in a session on Maker edition | Perspective session | uncovered |  |
| Demo project view: Editor | Demo project | uncovered |  |
| Demo project view: Flowchart | Demo project | uncovered |  |
| Demo project view: StateDiagram | Demo project | uncovered |  |

## Suites

No suite is named by the inventory yet; a suite is added here when the first real-surface test exists.

| Suite | Command |
|---|---|
