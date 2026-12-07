# Architecture

## Layers

```text
src/routes/<page>/   Page text and page-local widgets
src/lib/ui/          Shared controls (Bits UI, Lucide)
src/lib/scene/       Projection, material assignment, stage
src/lib/world/       Composition of domain modules
src/lib/domain/      One capability per module
src/lib/core/        Geometry, random, parameters, object primitives
src/config/          Numeric tunables per capability
src/app.css          All styles
```

## Rules

`bun run check:boundaries` and ESLint enforce these.

1. **Downward imports.** Routes may import any layer. Scene imports world, domain and core; world imports domain and core; domain imports core; core stays within core. UI stays within UI.
2. **Public entries, no cycles.** Import another module only through its `index.ts`. Export names explicitly, keep module folders flat, keep file and module graphs acyclic.
3. **Headless core.** Core, domain and world run in Bun: no browser globals, Svelte, SvelteKit, Bits UI, Lucide or three.js.
4. **Narrow domains.** A domain module imports at most three peer modules. Wider composition belongs in world.
5. **Slots, materials, stage.** Geometry names slots. Scene assigns color and material at one boundary. Only `src/lib/scene/stage/` creates a renderer or camera or schedules frames. No color literals in headless layers.
6. **Ownership.** Routes own page content. Only scene imports three.js. Raw form elements and Bits UI/Lucide imports live in UI. CSS lives only in `src/app.css`: no style blocks, inline styles or style directives.
7. **Config.** Numeric tunables come from the owning slice in `src/config/`, with unit and rationale documented. Study thresholds live in `scripts/config/`.

## Module shape

- One flat folder per module. `index.ts` is the only entry; it opens with `/** Module: … */` and documents every export. `bun run modules:catalogue` reads them.
- Provide a fixed-input `example.ts`. An optional `CONTRACT.md` records invariants, stable IDs and ordering.

Modules under `src/lib/ui` are presentational and are demonstrated on the `/interface` page instead of carrying `example.ts`.

Modules under `src/lib/ui/file-picker` are presentational and are demonstrated on the `/sandbox` page instead of carrying `example.ts`.

Modules under `src/lib/ui/scale-legend` are presentational and are demonstrated on the `/city` page instead of carrying `example.ts`.

Modules under `src/lib/scene/stage-view` are presentational and are demonstrated on the `/sandbox` page instead of carrying `example.ts`.

## Procedural core

**Coordinate spaces.** World coordinates are meters: XY on the ground, Z up, rotations in radians about Z. Object parts are local to the object footprint; placement transforms them into world space. Screen space (CSS pixels) exists only in UI and the stage.

**Axis adapter.** The stage renders world coordinates as given and sets the camera up vector to +Z. Any conversion to Y-up three.js space goes through one scene adapter, `World (x, y, z) → three (x, z, -y)`, never inline.

**Randomness.** `core/random` provides `Random`, a Mulberry32 stream. `derive(key)` returns an independent child stream from the owner seed and a string key without drawing from the parent. `state` snapshots and restores a stream exactly. Derive per purpose instead of sharing one stream, so adding a draw never shifts unrelated results.

**Object contract.** A placeable object has an id, ordered slot names, parts, a local width and depth, and named anchors with unit normals. Each part names a declared slot. Geometry is a box rotated about Z, an extruded ground polygon, or an indexed triangle mesh.

**Render contract.** Headless layers return drawables with slot names. Scene maps slots to color tokens and finishes. The stage owns the canvas, WebGPU renderer, camera, frame loop and theme observer.
