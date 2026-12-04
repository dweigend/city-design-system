# Design Standards

The [design principles register](../../src/routes/design-principles.ts) owns the city’s visual design rules. [Architecture](ARCHITECTURE.md#rules) owns stylesheet placement and library boundaries.

## UI Stack and Precedence

| ID    | Rule                                                                                                                                                                                |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DS-01 | **Minimal.** Every visible element serves a reader task; everything else is omitted. Accessible names, necessary labels, actionable errors, and source attributions remain visible. |
| DS-02 | **Bits UI.** Build interactive controls with Svelte and Bits UI in the UI kit. Use one component library.                                                                           |
| DS-03 | **three.js.** Build 3D with three.js in scene.                                                                                                                                      |
| DS-04 | **KISS and YAGNI.** Add only used components. No speculative settings, abstractions, entries or scaffolding.                                                                        |
| DS-05 | Every shared component has one responsibility and a small, typed API. Consumers use that API to configure it.                                                                       |

## Stylesheet

[The Interface chapter](../../src/routes/interface/+page.svelte) shows the styles defined in [`src/app.css`](../../src/app.css).

| ID    | Rule                                                                                                                                                                                                                                                             |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DS-10 | Styles are shared across pages and controls. Compose element defaults and classes from `src/app.css`.                                                                                                                                                            |
| DS-11 | The same palette names apply in both themes. `[data-theme='dark']` sets the dark variant.                                                                                                                                                                        |
| DS-12 | The spacing scale is 4, 8, 12, 16, 24, 48 and 80 px. Controls have 20 and 40 px sizes, and the drawing bar is 8 px. Surfaces have square corners, hairlines measure 1 px, emphasis and focus strokes measure 2 px, and transitions use the shared 120 ms timing. |

### Typography

Geist is the sans family. Geist Mono is used for code, labels and values. Sizes below are at the default browser font size.

| Element or class | Size       | Use                                                                                      |
| ---------------- | ---------- | ---------------------------------------------------------------------------------------- |
| `h1`             | 40 / 64 px | Uppercase page title with automatic hyphenation. Use 40 px at 720 px and below.          |
| `h2`             | 24 px      | Section heading                                                                          |
| `h3`             | 16 px      | Subsection heading                                                                       |
| `p`              | 16 px      | Body paragraph                                                                           |
| `.lead`          | 24 px      | Intro paragraph in ink, 400 weight, 1.3 line height, −0.01 em tracking, up to 34 ch wide |
| `.small`         | 13 px      | Secondary text                                                                           |
| `.caption`       | 13 px      | Picture caption, also the default for `figcaption`                                       |
| `.label`         | 11 px      | Uppercase UI and axis labels                                                             |
| `.data`          | 11 px      | Monospaced numbers and values                                                            |

Paragraphs are up to 68 ch wide. Table column headers use the label style in secondary ink with a 1 px ink rule below. Row headers use 13 px and weight 600. Keyboard focus uses a 2 px ink outline with a 4 px offset in both themes.

### Layout

| Class         | Use                                                                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| `.page`       | Center a left-aligned page up to 1440 px wide, with 48 px side gutters and 16 px at 720 px and below. |
| `.stack`      | Space items vertically.                                                                               |
| `.cluster`    | Place items in a row and wrap as needed.                                                              |
| `.grid`       | Fit columns to the space available.                                                                   |
| `.grid-aside` | Pair a main view and its details in a two-to-one grid. Stack them at 720 px and below.                |
| `.frame`      | Hold a picture or canvas in a 16:9 area.                                                              |
| `.panel`      | Give content a paper surface with padding and a thin border.                                          |
| `.divider`    | Draw a thin horizontal rule, also the default for `hr`.                                               |

Direct page sections have 80 px of space above a 1 px ink rule and 24 px of padding below the rule.

The shared header is 64 px high, or 48 px at 720 px and below, with a 1 px ink rule. The brand and numbered, one-word chapter links use uppercase monospace on a single line. The current chapter is underlined, and below 1135 px the links open from the Chapters popover. Each chapter opens with a mark such as “Chapter 1” in `.label`, an uppercase `h1` and one `.lead` sentence.

### Palette

The palette includes the paper and ink ramp, five flow ramps, nature and ground tones, blueprint, signal and hazard, analysis tones, and text colors for flow and accent surfaces. Opacity tokens cover solid, glass, envelope and trace. The Interface chapter shows the five ramp steps from Surroundings to Core. Network is step 4 and carries the base tone. Closed color bands show the palette and opacities. The matrix marks each base tone with a 2 px ink line. Literal color values, including hex, OKLCH and RGB, belong only in `src/app.css`.

## Color and Material

| ID    | Rule                                                                                                                                                                               |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DS-20 | One mapping assigns the semantic color for each flow. Test that mapping. Changes require David’s approval.                                                                         |
| DS-22 | UI chrome and semantic colors are separated. An accent is never a flow color.                                                                                                      |
| DS-23 | **Second channel.** Every color-coded meaning additionally carries pattern, form, or text.                                                                                         |
| DS-30 | **Material descriptors.** Define a key, value ranges, color space and the meaning of alpha and finish. Keep renderer objects in scene.                                             |
| DS-31 | One boundary in scene translates tokens and material descriptors into renderer values.                                                                                             |
| DS-32 | The same material key yields defined parameters regardless of the scene. A color or material change does not regenerate structure ([PP-4](PROCEDURAL_PRINCIPLES.md#5-projection)). |
| DS-33 | Every 3D model provides all levels of representation. The system chooses the level, not the model.                                                                                 |

## Component API

| ID    | Rule                                                                                                                              |
| ----- | --------------------------------------------------------------------------------------------------------------------------------- |
| DS-45 | Configure a component’s visual variants through its props. Use shared stylesheet classes for the visual variants.                 |
| DS-50 | **Default first.** Omitting gives defined, usable behavior.                                                                       |
| DS-51 | **Flat first.** Pages and demos are flat compositions. No builder chains, no configuration layers, no deeply nested layout trees. |
| DS-52 | **One normal syntax.** Short props and typed actions. No custom UI DSL, no competing shorthands.                                  |
| DS-53 | Customization sits on the affected entry. Short projections inline; longer functions named and placed below the description.      |
| DS-54 | Components are thin and mutate domain state only through actions. Shared infrastructure owns rendering and cleanup.               |

## Accessibility

| ID    | Rule                                                                                                          |
| ----- | ------------------------------------------------------------------------------------------------------------- |
| DS-60 | Every control has an accessible name and is keyboard-reachable. The global focus ring remains visible.        |
| DS-61 | Check text contrast in both themes, including text on colored surfaces.                                       |
| DS-62 | Color-vision deficiency is checked. The second channel (DS-23) carries the meaning on its own.                |
| DS-63 | 3D views have a text alternative or caption. Their controls sit outside the canvas and are keyboard-operable. |
| DS-64 | Motion respects `prefers-reduced-motion`.                                                                     |

## Browser and Screenshot Sign-off

| ID    | Rule                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DS-70 | Test every package on every lane in a real browser. Exercise the affected routes, including routes that use a changed library module. Capture screenshots of the tested states. For UI changes, cover every affected state at desktop (at least 1366 × 768) and narrow (390 × 844) sizes in light and dark.                                                                                                   |
| DS-71 | An independent reviewer inspects the actual screenshots of each package. Include their file paths, tested flows, candidate SHA and any local diff in the package report. Record route, seed, camera, viewport, theme, browser and renderer as applicable. Record findings and responses separately from sign-off.                                                                                             |
| DS-72 | Fix findings and repeat the affected browser tests and screenshot review. A browser or reviewer blocker leaves sign-off open. Source review and unit tests cannot substitute for either check.                                                                                                                                                                                                                |
| DS-73 | Use the hardware GPU when available. Otherwise use Playwright Chromium with SwiftShader and the flags shared with [CI](../../scripts/browser/playwright.config.ts). Label each screenshot with its renderer. David's final picture approval uses hardware GPU shots beside the reference. Performance claims require hardware measurements ([PB-5](PROCEDURAL_PRINCIPLES.md#6-budgets-and-measurement-duty)). |

Run `heavy-slot -- bun run shot /route` for hardware or `heavy-slot -- bun run shot --software --port 5284 /route` for SwiftShader on a preview from your checkout. The command reports the renderer and screenshot paths. It waits for the first WebGPU frame and rejects a blank canvas. See [preview setup](../../scripts/README.md#capture-the-preview).

Comparison plates and holding variables constant: [DOC-43](DOCUMENTATION_STANDARDS.md#experiments-tables-plates).
