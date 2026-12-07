# House Engine

One universal, style-free house engine: one pure TypeScript pipeline over one `HouseDocument`, one shared vocabulary, no dataflow graph and no graph editor for houses. It replaces the two building systems of `/architecture`: house-court on `cell-space`, and the module/body dataflow graph with its labs. Epic #335; this page is delivered by HE1 (#336).

Status: target design. HE1 delivers the vocabulary and read shapes in [`world/house`](../../src/lib/world/house/index.ts) and the accepted examples in [`house-examples.test.ts`](../../src/lib/world/house/house-examples.test.ts). Nothing builds a house through this engine yet. Planned modules below are marked **planned**; they are not delivered functionality.

## Owner decisions

These decisions are binding. Do not reopen them in a package.

1. One universal, style-free engine. Typology (figure) and style (shape vocabulary) are templates; both are structure-agnostic.
2. A template switch is always possible. The same document gives the same house. Switching back without edits in between restores the previous house exactly; edits made meanwhile belong to the house.
3. Every house, including city stock, runs the same statics (bear and gravity). No fast path, no special rules.
4. Repository naming wins over #327 and #330: `delete` and `read`, never `remove` or `get`.
5. The load path `structure: 'stack' | 'frame'` is separate from a visible, deletable `frame` part. The local axes of a body are its `pose`. The `envelope` of #330 becomes a `shell` part.
6. Saved worlds take one version bump to `city-assets/5` and `sandbox/5` (`/4` is live), with a one-time conversion and no legacy generator.
7. No dataflow graph for houses and no graph editor. A house is a plain TypeScript pipeline over one document. Typologies are step lists in code.
8. One shared vocabulary. Roles and part kinds mean the same in every typology and style. Parts keep their role across a typology switch. No synonyms, no namespaces.
9. Decide, do not reconcile: conflicting issues are closed or amended.

## Pipeline

A house is a pure function of one `HouseDocument`. The typology returns the base parts, the user parts follow, and one fixed tail runs for every house.

```text
HouseDocument
  → typology(document)              base parts (code)
  → base parts + user parts         applied in order, stage by stage
       mass → pose → cut → shell → span      body stage
       frame                                 structure stage, inside bear
       dress                                 dress stage
  → bear → dress → loads → gravity → checks  fixed tail
  → HouseResult → projectHouse (scene) | readHouseObject (city stock)
```

## Vocabulary

This is the complete list. The [glossary](../standards/GLOSSARY.md#3-architecture-building--form-vocabulary) owns the translations.

| Term        | Meaning                                                                                                                                                     |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `house`     | One building on one site. It owns one `HouseDocument`.                                                                                                      |
| `site`      | Where the house stands: parcel cells or a free polygon (`at`, `rotate`, `footprint`, `align`).                                                              |
| `story`     | One level of the address space.                                                                                                                             |
| `body`      | One solid volume of the house.                                                                                                                              |
| `role`      | The name of a body, from one shared list: `base`, `core`, `wing`, `shaft`, `crown`, `annex`. Several bodies with one role are numbered: `wing-1`, `wing-2`. |
| `port`      | A named attachment of a body, written `<role>.<name>`, such as `wing-1.east`.                                                                               |
| `part`      | One entry in the house: kind, type, target and parameters. Typologies emit parts and users add parts. The same type follows the same rules.                 |
| `kind`      | What a part does. Exactly seven: `mass`, `pose`, `cut`, `shell`, `span`, `frame`, `dress`.                                                                  |
| `type`      | Which variant of its kind a part is. A type is always read together with its kind.                                                                          |
| `on`        | The target role or port of a part. Absent means the whole house.                                                                                            |
| `typology`  | The figure: a function returning base parts. `courtyard`, `row`, `tower`, `hall`.                                                                           |
| `style`     | The vocabulary of shapes: default body profiles, roofs, openings, rims and role slots. `neutral`, `memphis`, `archigram`, `organic`.                        |
| `structure` | The load path: `stack` or `frame`.                                                                                                                          |
| `slot`      | A named surface role. The scene assigns its material.                                                                                                       |

| Kind    | Types                                                                                       | Stage     | Absorbs today                                                                 |
| ------- | ------------------------------------------------------------------------------------------- | --------- | ----------------------------------------------------------------------------- |
| `mass`  | `box`, `round`, `chamfer`, `capsule`, `pod`, `ribbon`, `basement`                           | body      | fills, massing, setback and porous, body-free, body-ribbon, house-court fills |
| `pose`  | `turn` (yaw, pitch, roll, pivot, offset), `polar`, `twist`, `setback`, `cantilever`, `hang` | body      | body frame parameters, polar frame, body-cantilever and body-suspend          |
| `cut`   | `court`, `shaft`, `passage`, `arch`, `recess`, `loggia`, `sink`, `pierce`                   | body      | body-insert, body-hollow, pierce                                              |
| `shell` | `plate`, `perforated`, `band`, `tensile-sail`                                               | body      | body-shell, `domain/envelope`                                                 |
| `span`  | `deck`, `stair`, `ramp`, `tube` (inside one house; between houses: #331)                    | body      | body-span, external stair, module connection                                  |
| `frame` | `box`, `braced`, `diagrid`, `exoskeleton`, `mast`, `fanned-truss`                           | structure | city-volume lattice bars, house-court mast and frame                          |
| `dress` | `roof`, `opening`, `field`, `planting`, `asset`                                             | dress     | house-court roofs, openings, dress and faces, roof occupancy, assets          |

[`partKinds`](../../src/lib/world/house/contract.ts) holds this table as data, in application order. The types of each kind are derived from it.

### Rules

- **One roof owner.** The style gives the default roof. A `dress` part of type `roof` on the same role replaces it.
- **Order.** Inside a stage, parts apply in order: typology parts first, then user parts in the order they were added.
- **Roles survive a switch.** A typology switch keeps every user part and its target. A part whose target the new typology lacks is skipped, not deleted.
- **Skipping.** A part whose target is missing or which fails is skipped with a reason. A skipped part draws no random numbers. Its dependants are skipped transitively.
- **Nothing is deleted by the engine.** Only `part.delete()` removes a part from the document.

### Skip reasons

| Reason           | Meaning                                                                   |
| ---------------- | ------------------------------------------------------------------------- |
| `missing-target` | The role or port named by `on`, `from`, `to` or `through` does not exist. |
| `skipped-target` | The target exists in the document but its part was skipped.               |
| `no-fit`         | The part does not fit its target: reach or height bounds fail.            |
| `collision`      | The part would overlap a solid it may not enter.                          |

## Syntax

The public entry is the facade module `facade/catalog`, imported as `#lib/catalog` (planned, HE5; see [Handles and the GUI seam](#handles-and-the-gui-seam)). Verbs follow the [naming conventions](../standards/NAMING_CONVENTIONS.md#house-engine).

```ts
import { createScene } from '#lib/catalog';

const scene = createScene({ seed: 7 });
const house = scene.addHouse({ typology: 'courtyard', style: 'memphis' }); // zero-arg also valid
house.set({ width: 12, height: 10.5, complexity: 0.4, structure: 'stack' });

const wing = house.add('mass', { type: 'box', role: 'wing' });
const stair = house.add('span', { type: 'stair', from: 'wing-1.west', to: 'core.east' });
house.add('cut', { type: 'loggia', on: 'wing-1', story: 2 });
house.add('dress', { type: 'roof', on: 'core', shape: 'dome' });
house.add('frame', { type: 'mast' });
house.add('shell', { type: 'tensile-sail', on: 'core' });
house.add('pose', { type: 'turn', on: 'wing-1', yaw: 0.3 }); // the one way to turn a body
wing.set({ type: 'capsule' }); // a part handle edits its own options only

house.set({ style: 'archigram' }); // other shapes, same parts
house.set({ typology: 'tower' }); // parts keep their roles; misfits are skipped with a reason
house.set({ typology: 'courtyard', style: 'memphis' }); // same document → same house

stair.delete();
house.reroll(); // new variation, parts stay
const five = house.variants(5);
const { figures, checks, parts } = house.read(); // parts: applied | skipped with reason
const copy = createScene(scene.toJSON()); // identical state
```

A typology in code (HE4) returns part specs. `random` is the typology's keyed child stream of [`core/random`](../../src/lib/core/random/index.ts).

```ts
export const tower: Typology = ({ width, stories, random }) => [
	part('mass', { type: 'box', role: 'base', width, stories: 2 }),
	part('mass', { type: 'box', role: 'shaft', on: 'base', stories: stories - 3 }),
	part('pose', { type: 'twist', on: 'shaft', angle: random.number({ min: 0, max: 0.4 }) }),
	part('mass', { type: 'round', role: 'crown', on: 'shaft', stories: 1 }),
	part('mass', { type: 'box', role: 'core', through: ['base', 'shaft', 'crown'] })
];
```

## Document and determinism

```ts
type HouseDocument = Readonly<{
	version: 'house/1';
	id: string; // instance id; the asset family owns the format (#324, #325)
	seed: number; // stored; defaults to hash(sceneSeed, 'house', id)
	variation: number; // reroll()
	site: HouseSite;
	typology: TypologyId;
	style: StyleId;
	structure: 'stack' | 'frame';
	inputs: { width: number; height: number; complexity: number };
	slots: SlotOverrides;
	nextPart: number; // part ids are never reused
	parts: readonly Part[]; // user parts only; typology parts are derived on every build
}>;
```

- `buildHouse(document, context)` is pure. The context is the site address space, the neighbor faces and the engine revision. The cache key is the full argument list.
- Random streams derive from stable identity, never from call order: `['typology', typology, variation, role, purpose]` and `['dress', style, variation, bodyId, faceId, story, purpose]`. Each key becomes a [`derive`](../../src/lib/core/random/index.ts) child of the house seed ([PD-2 to PD-7](../standards/PROCEDURAL_PRINCIPLES.md#1-determinism)).
- Skipped parts draw nothing, so adding a part that cannot apply leaves every other draw unchanged.
- `reroll()` increments `variation`; every stream key changes and every part stays.
- A typology switch writes only `typology`. Switching back restores the earlier document and therefore the earlier house.

## Contract examples

[`house-examples.test.ts`](../../src/lib/world/house/house-examples.test.ts) holds the accepted examples in the target syntax as `test.todo` until HE4 and HE5. Run them early with `bun test --todo`. HE5 moves the file to the facade and turns each `test.todo` into `test`. Fix the implementation, never the examples.

1. A zero-argument house builds and applies all its typology parts.
2. Style A → B → A restores the identical house and document.
3. Typology A → B → A without edits restores the identical house and document.
4. Edits made in typology B equal a replay of the final document.
5. A copy taken with `toJSON` mid-sequence continues identically.
6. A part without its target is skipped with `missing-target`, its dependant with `skipped-target`, and neither draws random numbers.
7. Every typology builds on both structures in every style.
8. A loaded roof conserves force from roof to ground.
9. Each of the 27 test houses (`th-01` to `th-27`) builds as a fixture on a typology.

## Handles and the GUI seam

**Facade path (decided).** The facade is a sixth library layer above scene: `src/lib/facade/<module>/`. Routes may import it; no library layer does. It imports scene and world only. Its first module is `src/lib/facade/catalog/`, imported as `#lib/catalog` through the `imports` field of `package.json`, which HE5 adds together with the module. The layer prefix separates `facade/catalog` from `core/catalog`, as it separates `domain/material` from `scene/material`. HE1 extends the layer tooling: dependency-cruiser (`downward-only-facade`, module paths), ESLint library paths, the naming check (verb `create`) and the module catalogue, each with its probe. See [Architecture](../standards/ARCHITECTURE.md#facade-layer).

**Handles.** `createScene` returns a scene handle; `scene.addHouse` returns a house handle; `house.add` returns a part handle. Handle verbs are `add`, `set`, `read` and `delete`, plus `reroll`, `variants` and `toJSON`. Never `get` or `remove` (owner decision 4).

| Handle | Writes                                             | Reads              | `.gui` exposes                                      | GUI children     |
| ------ | -------------------------------------------------- | ------------------ | --------------------------------------------------- | ---------------- |
| scene  | `addHouse`                                         | `toJSON`           | scene settings                                      | its houses       |
| house  | `set` (document fields), `add`, `reroll`, `delete` | `read`, `variants` | document fields plus the actions `reroll`, `delete` | its part handles |
| part   | `set` (its own options), `delete`                  | —                  | its part options plus the action `delete`           | —                |

**GUI seam (reference only).** `core/gui` (owned by the parameter GUI package P2, #343) exports `GuiTarget` and `GuiContainer` with `children()`. `facade/catalog` implements `.gui` on the scene, house and part handles and makes the scene and house handles `GuiContainer`s. Parts are children of their house, never flattened into `house.gui`. GUI targets use `read()` and `delete()` only. HE1 implements none of this; the shapes the examples rely on are declared in [`house-examples.test.ts`](../../src/lib/world/house/house-examples.test.ts) and move to the facade in HE5.

## Modules after migration

| Layer  | Module                                                          | Status   | Role                                                                                                                                         | Replaces                                                   |
| ------ | --------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| domain | `cell-space`                                                    | kept     | 2D parcel subdivision, parcel story sizing                                                                                                   | + helpers from `house-site` and `massing`                  |
| domain | `address-space`                                                 | kept     | The only 3D grid                                                                                                                             | —                                                          |
| domain | `module-body`                                                   | kept     | Bodies, faces (`BodyFace` moves here), ports, cut kernels, shell including the tensile patch                                                 | + `envelope` patch                                         |
| domain | `house-dress`                                                   | planned  | Style rows, roofs, openings, fields, planting, dead loads; peers `module-body`, `material`                                                   | house-court styles, dress, faces, roofs                    |
| domain | `module-connection`, `structure`, `material`, `volume-passport` | kept     | —                                                                                                                                            | —                                                          |
| world  | `house`                                                         | contract | `HouseDocument`, part table, typologies, pipeline, `createHouse`, `buildHouse`, `readHouse`, `validateHouse`, `listTypologies`, `listStyles` | `architecture-graph`, `architecture-studies`, `house-site` |
| world  | `architecture-site`                                             | kept     | Site to address space, `polygon` plan kind, shared block space                                                                               | —                                                          |
| world  | `architecture-structure`                                        | kept     | Stack, frame (accepts altered bodies), frame parts, load resolution                                                                          | + one bar generator                                        |
| world  | `city-site`                                                     | kept     | Non-house leftovers of `house-site` (park mask, story elevation)                                                                             | —                                                          |
| scene  | `house-projection`                                              | kept     | One `projectHouse` for chapter, sandbox and city stock                                                                                       | `architecture-projection`, `structure-projection`          |
| facade | `catalog`                                                       | planned  | `createScene`, handles, `toJSON`, lazy `mount`                                                                                               | —                                                          |
| config | `house-dress`, `module-body`, `house`                           | planned  | Tunables                                                                                                                                     | `house-court`, `module-study`, `architecture-study`        |
| routes | `architecture`                                                  | kept     | One viewer and an inspector listing parts                                                                                                    | labs, study session, graph panel                           |

`contract` means HE1 delivered the vocabulary and read shapes only. HE4 delivers the pipeline in the same module.

**Deleted outright (HE6):** `domain/massing`, `domain/house-court`, `domain/envelope`, `world/architecture-graph`, `world/architecture-studies`, `world/architecture-connections`, `world/house-site`, `scene/architecture-projection`, the graph panel and study worker in routes, lab code and lab CSS, `config/house-court`, `config/module-study`, `config/architecture-study`. `core/dataflow` leaves the house path; its remaining consumers `domain/address-space` and `world/variant-acceptance` are checked before it goes. HE1 already deleted `domain/panel-rationalize` and `config/panel-rationalize`, which had no consumer.

Expected size: about 62.7k to 29k non-test lines. The library shrinks by about 40 %, routes by about 88 %. Geometry kernels, statics and material stay.

## Migration

Each milestone closes with a council.

| ID  | Issue | Milestone                                                                                                                                                                                |
| --- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HE1 | #336  | Contracts and rules: this page, the facade layer in [Architecture](../standards/ARCHITECTURE.md#facade-layer), vocabulary, `world/house` contract, examples, delete `panel-rationalize`. |
| HE2 | #337  | Domain: `BodyFace` into `module-body`, build `house-dress`, fold `envelope` into `shell`, rehome `house-site` and `massing` helpers.                                                     |
| HE3 | #338  | Structure and site: frame accepts altered bodies, one bar generator for `frame` parts, dead loads into gravity, `polygon` site, neighbor context, statics budget (#321).                 |
| HE4 | #339  | Engine: `world/house` with the four typologies (#295) and the 27 test houses as fixtures (#234, #233).                                                                                   |
| HE5 | #340  | Consumers: facade (#327, #330), one projection, `/5` conversion, city stock, sandbox, vertical city, story valley, `/architecture` viewer.                                               |
| HE6 | #341  | Delete everything listed as deleted outright.                                                                                                                                            |

## Retired terms

Do not use these names for houses in new code or documents. They disappear with their modules in HE6.

| Retired                    | Use instead                       |
| -------------------------- | --------------------------------- |
| module study               | house (with a typology and parts) |
| graph document for houses  | `HouseDocument`                   |
| `envelope`                 | a `shell` part                    |
| house-court style          | `style`                           |
| `remove`, `get` on handles | `delete`, `read`                  |

## Open seams

These contract gaps stay open after HE1. A later milestone fixes each one with an accepted example; do not guess them.

1. **`stack` homonym.** The glossary's `stack` is the middle program zone of a building; `structure: 'stack'` is a load path. Same for `shaft` (role and `cut` type) and `box` (`mass` and `frame` types); a type is always qualified by its kind.
2. **Site fields.** `HouseSite` is opaque until HE3 fixes `at`, `rotate`, `footprint`, `align` and the parcel or polygon variant.
3. **Slot overrides.** The value shape of `SlotOverrides` is open until HE2.
4. **Read figures and checks.** `HouseResult.figures` and `checks` are `unknown` until HE3 and HE4. Geometry fields for `projectHouse` arrive with HE4.
5. **Part parameters.** Per-type parameters beyond those shown in the syntax are open, among them `pose` `pivot` and `offset`, the roof `shape` list and the asset reference. The target syntax writes the asset reference as `id`, which collides with the part `id` ([NC-22](../standards/NAMING_CONVENTIONS.md#objects-collections-identity)); it is left out of `DressOptions`.
6. **Targets outside roles.** The target syntax shows `on: 'facade'`, which is neither a role nor a port. `PartTarget` rejects it until a face or slot target is decided.
7. **Port names and numbering.** The port name list and whether a single body is written `wing` or `wing-1` are open.
8. **Part identity.** `PartId` is a string assigned from `nextPart`; its format and the identity of typology parts in `read()` are open. `nextPart` may conflict with the naming rule against `next` names.
9. **`variants(n)`.** Its result shape is open; the examples do not use it yet.
10. **Scene document.** The shape of `scene.toJSON()` and its relation to `sandbox/5` are open until HE5.
11. **Scene GUI settings.** Which scene fields `scene.gui` exposes is open until HE5 and P2 (#343).
