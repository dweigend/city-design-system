# City Design System

Design bible and 3D sandbox for a city-builder game. SvelteKit, TypeScript, Bun, three.js (WebGPU + TSL), Bits UI. Use English for repository text, names and commit messages.

## Git

- `main` is the only long-lived branch. Work on short-lived branches off `main` and merge through a pull request.
- Use the existing checkout. Add a worktree only when two writers edit the repo at the same time.
- Check branch and status first, preserve other agents' work and stage named paths.
- Never force-push. No AI attribution in commits or pull requests.
- Keep secrets, private skills, third-party reference images and lab material out of Git. Never write local home-directory paths into repository files.

## Architecture

Details and checks: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

1. Imports point downward: routes → scene → world → domain → core; ui stays within ui.
2. Import a module only through its `index.ts`; dependencies stay acyclic.
3. Core, domain and world are headless and run in Bun.
4. Geometry names slots, scene assigns materials, only the stage renders.
5. Only scene imports three.js; only ui imports Bits UI and Lucide.
6. Routes own page content, `src/app.css` owns all CSS, `src/lib/ui` owns controls.
7. Tunable numbers live in `src/config/`; randomness is seeded and keyed.

Preserve behavior, identity, ordering and RNG continuation when refactoring.

## Design

- The design register is `src/routes/design-principles.ts`. Record every changed decision there and cite its ID in code and commits.
- UI reference: [docs/DESIGN.md](docs/DESIGN.md).

## Build and verify

- While building, run `bun run check`.
- At completion, run `heavy-slot --mem 4G -- bun run verify` (exit 0 required).
- Tests follow `test-audit` (owner-local tooling). Keep 0–3 tests for plausible regressions the suite would miss. `Tests kept: none` is valid.
- Gates follow `ORCHESTRATOR.md` (owner-local tooling). Run `council` (owner-local tooling) only at milestones, architecture inflection points, critical surfaces (CI, build config, verification scripts, secrets) or on owner request.
- Screenshots only at the end of a task with visible UI changes: 1–4 labeled `bun run shot` captures.
- Run builds, tests and browsers on the shared server through `heavy-slot` (owner-local tooling).
