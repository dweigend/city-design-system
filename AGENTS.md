# City Design System

Design bible and 3D sandbox for a city-builder game. SvelteKit, TypeScript, Bun, three.js (WebGPU + TSL), Bits UI. Use English for repository text and names.

## Lanes

- `rebuild` is the build lane. Fast-forward pushes are standing-authorized.
- `main` is the release lane. Changes require David's explicit instruction, a pull request and `bun run verify`. Publishing requires David's authorization.
- `experimente` is read-only. Port selected code and keep the branch out of merges.
- Use the existing checkout. Use separate worktrees only for simultaneous writers with overlapping scope. Check branch and status and preserve other agents' work, including uncommitted changes. Stage named paths.

## Design and code

- Consult the relevant reference when a design choice is open. Record changed decisions in `src/routes/design-principles.ts` and cite their IDs.
- The [standards index](docs/standards/README.md) points to the rules for each area. The [rebuild brief](docs/development/rebuild.md) lists the packages.
- Follow the [architecture](docs/standards/ARCHITECTURE.md). Import modules through their documented entries. Keep core, domain and world headless. Geometry names slots, scene assigns materials and only the stage owns rendering. Routes own page content, `src/app.css` owns CSS and `src/lib/ui` owns shared controls.
- Preserve behavior, identity, ordering and RNG continuation when refactoring.

## Tests

- Follow `/home/david/.agents/skills/test-audit/SKILL.md`. Build the change, then run relevant existing tests, typecheck and build. Try up to 3 checks that could disprove the result. Add 0–3 tests only for plausible regressions the suite would miss. `Tests kept: none` is valid.
- Optional test-budget report: `/home/david/.agents/tools/test-budget/test-budget.sh rebuild`.
- Check affected browser flows in a real browser. Include screenshots only for visible changes, in the package or milestone report at the end. See [Design Standards](docs/standards/DESIGN_STANDARDS.md#browser-and-screenshot-sign-off).
- Report executed checks. On the shared build server run tests, builds and browsers through `heavy-slot`.

## Protect

- Keep private skills, secrets, third-party reference images and lab material out of Git. Do not link to the private lab or add AI attribution to commits or pull requests.
- Get David's explicit instruction before a force-push or deleting another agent's work. Follow the [Git workflow](docs/development/git-workflow.md) for delivery.
