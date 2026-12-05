# Design Bible Standards

## Precedence

1. David's explicit decisions. The most recent decision governs.
2. [AGENTS.md](../../AGENTS.md).
3. The standards below. Each fact has one owner. Other documents link to it.

Report conflicting rules to David. [Research](../research/README.md) provides evidence and rationale.

## Lanes

- **Build lane, `rebuild`.** Follow the [rebuild brief](../development/rebuild.md) and [Git Workflow](../development/git-workflow.md). Follow the [browser and screenshot rules](DESIGN_STANDARDS.md#browser-and-screenshot-sign-off).
- **Release lane, `main`.** Deliver a selected change on its own branch from `main`, through a pull request, `bun run verify`, the merge council and David's merge instruction. The same [browser and screenshot rules](DESIGN_STANDARDS.md#browser-and-screenshot-sign-off) apply.
- **Quarry, `experimente`.** Read it to port a selected piece into the rebuild.

### What to read

Read the principles for the area and the standard for the work.

| Work                                                 | Read                                                                                     |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Visible design                                       | [Principles register](../../src/routes/design-principles.ts) and the relevant bible page |
| Layers, modules and dependencies                     | [Architecture](ARCHITECTURE.md)                                                          |
| Library capabilities by responsibility               | [Library Typology](LIBRARY_TYPOLOGY.md)                                                  |
| Code, public APIs and refactors                      | [Coding Standards](CODING_STANDARDS.md)                                                  |
| Test design                                          | [Tests](CODING_STANDARDS.md#tests)                                                       |
| Names and domain terms                               | [Naming Conventions](NAMING_CONVENTIONS.md), [Glossary](GLOSSARY.md)                     |
| Units, geometry, determinism and measurement         | [Procedural Principles](PROCEDURAL_PRINCIPLES.md)                                        |
| Visual design, accessibility and screenshot evidence | [Design Standards](DESIGN_STANDARDS.md)                                                  |
| Page content, sources and evidence                   | [Documentation Standards](DOCUMENTATION_STANDARDS.md)                                    |
| Checks, shipping and capture                         | [Scripts](../../scripts/README.md)                                                       |

## External Tools, AI & License Guardrails

- Before adopting a tool or model, verify that the terms for the exact version and intended use allow EU and commercial use. Check code, model weights, and generated outputs under their applicable terms. Record license and redistribution conditions alongside the existing [source and dependency requirements](DOCUMENTATION_STANDARDS.md#sources-and-licenses).
- Record how generative AI contributed to shipped content. Check each release platform's current rules and complete the applicable disclosures, including pre-generated or live-generated content where requested. See the [Steamworks Content Survey](https://partner.steamgames.com/doc/gettingstarted/contentsurvey#5) and [itch.io AI disclosure guidelines](https://itch.io/docs/creators/quality-guidelines#ai-disclosure).
- Keep ML runtime binaries and model weights out of the library bundle. Use ML tools during authoring and review their outputs before adoption.
- Before adopting an external backend, check its maintenance status, supported versions, and compatibility with the project's toolchain.

## Roles and Review

Package review applies on both lanes.

- The implementer and reviewer are different agents.
- On the release lane, critical changes to CI, workflows, build configuration or secrets require specialist review.
- Two independent reviews are mandatory for the merge council. David authorizes the merge.
- Sign-off requires a completed review. Critical or ambiguous decisions go to David.
- For browser sign-off, follow the [Design Standards](DESIGN_STANDARDS.md#browser-and-screenshot-sign-off).
- Record findings and responses separately from sign-off. Report only real issues.

## Verification Commands

[Scripts](../../scripts/README.md) lists the checks. [Architecture](ARCHITECTURE.md#rules) maps each rule to its check. A rule enters the standard with a check and a probe that triggers it. Report only executed checks.

## Local Skills

Private skills under `.agents/skills/` and `.claude/skills/` stay untracked. Run `bun run check:skills` to check the Git index.
