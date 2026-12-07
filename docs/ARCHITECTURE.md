# Architecture

## Layers

```text
src/routes/<page>/   Page text and page-local widgets
src/lib/ui/          Shared controls (Bits UI, Lucide)
src/lib/facade/      Public composition API over scene, world and core
src/lib/scene/       Projection, material assignment, stage
src/lib/world/       Composition of domain modules
src/lib/domain/      One capability per module
src/lib/core/        Geometry, random, parameters, object primitives
src/config/          Numeric tunables per capability
src/app.css          All styles
```

## Automated checks

- **Dependency Cruiser (`bun run check:boundaries`).** Checks layer direction, public `index.ts` entries between library modules, and file and module cycles. It blocks library imports from routes, headless imports of rendering and UI dependencies, and three.js outside scene. Config imports stay inside `src/config/` and exclude Svelte components. CSS imports target `src/app.css`.
- **ESLint.** Checks flat library folders and explicit exports. It restricts browser globals in headless layers and config, color literals in headless geometry, Bits UI and Lucide imports and raw form controls outside UI, and renderer and camera constructors and frame-loop calls outside stage. It also checks Svelte style blocks, attributes and directives.

## Conventions

- Routes own page content and UI owns shared controls. A domain module imports at most three peers. Wider composition belongs in world.
- Numeric tunables live in their owning `src/config/` slice with units and rationale. Study thresholds live in `scripts/config/`. Keep config data headless.
- Geometry names slots, scene assigns materials, and stage owns rendering. Follow the contracts below when adding geometry or changing procedural behavior.

## Module shape

- One flat folder per module. `index.ts` is the only entry; it opens with `/** Module: … */` and documents every export. `bun run modules:catalogue` reads them.
- Add a fixed-input `example.ts` when the module supports one. The catalogue also recognizes the page demos below. An optional `CONTRACT.md` records invariants, stable IDs and ordering.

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
