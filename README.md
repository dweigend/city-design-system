# City Design System

Visual design bible for a city-builder game, built as a SvelteKit application that translates the procedural logic of its sister library [city-library](https://github.com/dweigend/city-library) into visual design, 3D geometry, and interface.

> ❗ **AI slop meter: 85%** `█████████████████░░░` — a tongue-in-cheek estimate: most of this project and parts of the library are still AI-generated, and yes, the code shows it!
> 🧪 I’m currently experimenting with individual features; cleanup and a proper structure are next on the list.

## Guiding Vision

We are designing a sustainable, self-sufficient city of the future with closed material cycles — drawn somewhere between art, architectural drafting, and built utopia rather than as a conventional city builder.
In the tradition of Bauhaus, Memphis, Brutalism, Archigram, Superstudio, and contemporary timber architecture, existing stock is not demolished, but converted, vertically extended, and densified.
The city needs no streets: all paths run along elevated walkways above the alleys and belong to pedestrians.
Rainwater feeds the sponge city, and every component keeps moving through the cycle with its own passport and history.

## Contents and Structure

The design bible moves from the whole to the detail and is organized into two sections with nine chapters (`src/routes/`):

### Bible (binding rules for visual grammar and engine)

- **City** (`/`) – Guiding vision, building on existing stock, elevated walkways, sponge city, and component passports
- **Forms** (`/formen`) – Structural systems, folded plates, stacking, deformation, and towers
- **Grid** (`/raster`) – Universal base measure from checkerboard to organically grown old town
- **Growth** (`/wachstum`) – Organic city genesis: paths first, then blocks and parcels
- **Color** (`/farben`) – Functional color coding for five flows against quiet existing stock
- **Material** (`/material`) – Material families, surface recipes, and structural stages
- **Interface** (`/interface`) – Isometric icons, control panels, HUD, and building views

### Workshop (derivation, simulation, and image archive)

- **Lab** (`/labor`) – Full world simulation, procedural principles, and workbench studies
- **Asset catalog** (`/labor/assets`) – Contact sheets for sandbox objects and materials
- **Sandbox studies** – City simulation (`/sandbox`), acceptance studies (`/sandbox/abnahme`), and house study (`/sandbox/haus`)
- **Archive** (`/archiv`) – Cataloged image collection of designs, raw material, and references
- **Legacy redirects** – `/bibliothek`, `/design`, `/designs`, `/fokus`, `/icons`, `/modellierung`, and `/prinzipien` are only redirects to the corresponding chapter pages

### Catalog (`src/lib/catalog/`)

All modules live strictly separated under `src/lib/catalog/`:

- `data/` – Tokens, grid measure (`1 U = 4 px = 1 m`), catalog data, guiding vision, chapters, and precomputed states
- `logic/` – Headless algorithms (`ansicht`, `bibel`, `farbe`, `formen`, `haus-tragwerk`, `leitstil`, `material`, `modellierung`, `parametrik`, `parzelle`, `stadt`, `statik`, `traeger`)
- `scene/` – 3D projection, cameras, hatching, and stages with three.js (`leitstil`, `stadt`, structural systems, world)
- `ui/` – Interactive building blocks based on Bits UI (`Button`, `Checkbox`, `Icon`, `Metric`, `Scale`, `Selection`, `Switch`, `Tabs`, `Tag`, `Tile`, `TileGrid`, `Tooltip`, `Vertiefung`)
- `bibel/`, `design/`, `foundations/`, `theme/` – Page frame, chapter navigation, typography, graph paper, and theme control
- `stadt/`, `formen/`, `raster/`, `modellierung/`, `color/`, `material/`, `interface/`, `labor/`, `library/`, `werkbank/` – Domain chapters and interactive lab modules

## Getting Started and Checks

Requires [Bun](https://bun.sh).

```sh
bun install
bun run dev                # Development server (http://localhost:5173)
```

Run `bun run check` while building and `heavy-slot --mem 4G -- bun run verify` before every merge. Capture visible changes with `bun run shot`; see [Scripts](scripts/README.md) and the [design reference](docs/DESIGN.md).

Run `bun run perf:baseline` inside the shared server’s 4 GiB exclusive slot to compare the town and largest-city pipeline and the Radeon WebGPU preview against the committed reference. See [Performance baseline](scripts/README.md#performance-baseline) for the command and measurement scope.

## Architecture

Layers run downward from routes through scene, world and domain to core; core, domain and world stay headless. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [AGENTS.md](AGENTS.md).

## Branches and Local Working Files

- `main` is the only long-lived branch. Changes arrive through short-lived branches and pull requests.
- Research notes, process images, local originals, and image-generation variants live in a separate private lab repository, not in this repository. Only accepted results move here.

## Images and Copyright

Under `static/img/`, the repository contains exclusively original works (`own-*`), original raw material (`raw-*`), and original design adaptations following documented principles (`adapt-*`, `uiref-*`). Files are named `<origin>-<nnn>-<view>-<subject>.webp`. Copyrighted third-party material and external reference originals remain local and are not part of the repository.

## License

Code (source, scripts, configuration): MIT – see [LICENSE](LICENSE). Texts, images, 3D scenes, and other content: [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Third-party sources (e.g., geodata) retain their own licenses; see respective notices.

## Built with

- **Stack:** SvelteKit, Svelte 5, TypeScript, Bits UI, three.js, Bun
- **Author:** David Weigend
- **AI Assistance:** Developed with support from Claude, GPT, and Gemini in conception, implementation, 3D geometry, and reviews.
