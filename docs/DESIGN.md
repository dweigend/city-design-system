# Design

All CSS lives in `src/app.css`. Components use its classes and tokens; Svelte files carry no styles.

## Tokens

- **Surface:** `--paper`, `--paper-2`, `--paper-3`, `--line`
- **Text:** `--ink`, `--ink-2`, `--ink-3`, `--on-cat`, `--on-accent`
- **Categories:** `--cat-living`, `--cat-health`, `--cat-mobility`, `--cat-business`, `--cat-nature`
- **Model:** `--model-*`, `--scheme-body-*`
- **Palette:** `--{rose,coral,amber,lemon,leaf,sky,cobalt,neutral}-{50…950}` in OKLCH
- **Spacing:** `--u: 4px`; `--space-1` … `--space-6`, `--space-12`, `--space-20`
- **Type:** `--font-sans` (Geist), `--font-mono` (Geist Mono); `--text-xs` 11, `-s` 13, `-m` 16, `-l` 24, `-xl` 40, `-xxl` 64 px
- **Controls:** `--ctl-s` 20, `--ctl-c` 28, `--ctl-m` 40, `--ctl-touch` 44, `--hit-fine` 24 px
- **Lines and motion:** `--hair` 1px, `--stroke` 2px, `--ease`, `--fast` 120ms

Use semantic tokens (`--paper`, `--ink`, `--cat-*`) in components; palette steps only define them. Theme and scheme switch through `[data-theme]` and `[data-scheme]` on the root.

## Typography

- `h1` uppercase at `--text-xxl`, `h2` at `--text-l`, `h3` at `--text-m`, all weight 600.
- `.lead` for intro text, `.small` and `.caption` for secondary text, `.label` and `.data` in mono for labels and values.
- Paragraphs cap at 68ch.

## Layout

- `.page`: centered, max 1440px, `--space-12` padding; each `section` starts with a hairline rule.
- `.stack` (vertical grid), `.cluster` (wrapping row), `.grid` (auto-fit columns, min 8rem), `.grid-aside` (2:1).
- `.stage-interactive` and `.stage-still` frame 3D canvases.

## Accessibility

- Visible `:focus-visible` outline on every interactive element.
- `prefers-reduced-motion` disables animation and transition.
- Touch targets at least `--ctl-touch`; fine pointers at least `--hit-fine`.
- Use controls from `src/lib/ui`, which wrap Bits UI with keyboard and ARIA support. Provide a `.skip-link` and a text alternative for every canvas.
- Text meets WCAG AA contrast in light and dark themes.

## Screenshots

Start a preview, then capture:

```sh
heavy-slot -- bun run dev --host 127.0.0.1 --port 5285 --strictPort
heavy-slot --mem 4G -- bun run shot --port 5285 --size desktop /
```

Add `--software` without a GPU (SwiftShader). Pass routes to capture specific pages; omit `--size` for phone and desktop. Output goes to `_lokal/rebuild-shots/`.
