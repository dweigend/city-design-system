# House Engine

One universal, style-free house engine: one pure TypeScript pipeline over one `HouseDocument`, one shared vocabulary, no dataflow graph and no graph editor for houses. It replaces the two building systems of `/architecture`: house-court on `cell-space`, and the module/body dataflow graph with its labs. Epic #335; HE1 (#336) established this contract.

## Status

The [world house pipeline](../../src/lib/world/house/index.ts) builds four typologies and runs statics on their final bodies. The [build examples](../../src/lib/world/house/build-examples.test.ts) exercise all 27 tectonic studies as editable documents. Facade handles and the scene projection are planned for HE5.

## Owner decisions

These decisions are binding. Do not reopen them in a package.

1. One universal, style-free engine. Typology (arrangement of bodies) and style (shape vocabulary) are templates; both are structure-agnostic.
2. A template switch is always possible. The same document gives the same house. Switching back without edits in between restores the previous house exactly; edits made meanwhile belong to the house.
3. Every house, including city stock, runs the same statics (bear and gravity). No fast path, no special rules.
4. Repository naming wins over #327 and #330: `delete` and `read`, never `remove` or `get`.
5. The load path `structure: 'stack' | 'frame'` is separate from a visible, deletable `frame` part. The local axes of a body are its `pose`. The `envelope` of #330 becomes a `shell` part.
6. Saved worlds take one version bump to `city-assets/5` and `sandbox/5` (`/4` is live), with a one-time conversion and no legacy generator.
7. No dataflow graph for houses and no graph editor. A house is a plain TypeScript pipeline over one document. Typologies are step lists in code.
8. One shared vocabulary. Roles and part kinds mean the same in every typology and style. Parts keep their role across a typology switch. No synonyms, no namespaces.
9. Decide, do not reconcile: conflicting issues are closed or amended.

## Pipeline

A house is a pure function of one `HouseDocument` and its build context. The typology emits the base parts, the user parts follow, and one fixed tail runs for every house.

```text
HouseDocument
  → typology(input)                 base parts (code)
  → base parts + user parts         applied in application order
       mass → pose → cut → shell → span      body phase
       frame                                 structure phase, inside bear
       dress                                 dress phase
  → bear → dress → loads → gravity → checks  fixed tail
  → HouseBuild → projectHouse (scene, HE5) | readHouseObject (world/house, city stock, HE5)
```

**Application order.** Parts apply by phase (body → structure → dress), then kind within each phase, then origin (typology before user), then insertion order. `read().parts` follows that order. A user `pose` added before its `mass` applies after it. All dress types share one kind, so each uses the roof that exists at its turn. The engine emits the final roof after applying the dress parts.

`partCount`, `appliedPartCount` and `skippedPartCount` count the corresponding readings, including parts with missing targets.

Gross floor area sums the union of body footprints at each story elevation. Setbacks and twists use their own story outlines for both area and frame cell occupancy. On polygon sites the authored local outline sets the dress scale, so translating and rotating the site keeps its tier.

## Vocabulary

This is the complete list. The [glossary](../standards/GLOSSARY.md#3-architecture-building--form-vocabulary) owns the translations.

| Term        | Meaning                                                                                                                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `house`     | One building on one site. It owns one `HouseDocument` with the id `house-<n>`.                                                                                                              |
| `site`      | Where the house stands: parcel cells or a free polygon (`at`, `rotate`, `footprint`, `align`).                                                                                              |
| `story`     | One architectural story, counted from 1 at the ground floor (`story: 1`). The address space counts its discrete levels from 0.                                                              |
| `scene`     | The `SceneDocument` of several houses (`scene/1`) and its facade handle. Not the `scene` layer and not a rendered stage scene.                                                              |
| `variation` | The document field that starts at 0 and that `reroll()` increments. `variants(n)` lists documents with the next variations. Not the NC-40 _variant_ of a module.                            |
| `body`      | One solid volume of the house. A typology body is `<role>-<n>` (`wing-1`); a user body is named by the id of the `mass` part that created it (`capsule-1`).                                 |
| `role`      | The shared name of bodies, from one list: `base`, `core`, `wing`, `shaft`, `crown`, `annex`. As a target, a bare role (`wing`) addresses all bodies of that role.                           |
| `port`      | An attachment of one body on one of six sides: `<body>.<north\|east\|south\|west\|top\|bottom>`, such as `wing-1.east` or `capsule-1.top`.                                                  |
| `part`      | One entry in the house: kind, type, target and parameters. Typologies emit parts and users add parts. The same type follows the same rules. User parts carry ids `<type>-<n>`.              |
| `kind`      | What a part does. Exactly seven: `mass`, `pose`, `cut`, `shell`, `span`, `frame`, `dress`.                                                                                                  |
| `type`      | Which variant of its kind a part is. No type name equals a role or a type of another kind.                                                                                                  |
| `on`        | The target of a part: a role (every body of it), a body or a port, nothing else. Absent, a `pose`, `cut`, `shell`, `frame` or `dress` part acts on every body; a `mass` stands on the site. |
| `through`   | The bodies a `mass` runs through, by body id (`['base-1', 'shaft-1']`).                                                                                                                     |
| `typology`  | The arrangement of bodies: a function emitting base parts. `courtyard`, `row`, `tower`, `hall`.                                                                                             |
| `style`     | The vocabulary of shapes: default body profiles, roofs, openings and rims per body role. `neutral`, `memphis`, `archigram`, `organic`.                                                      |
| `structure` | The load path: `stack` or `frame`. A document field, not a part kind.                                                                                                                       |
| `slot`      | A named surface role (the glossary's material role slot). The scene assigns its material. Not a spatial occupied slot.                                                                      |

Disambiguation: a house `part` is not the `Part` of a placeable object in `core/object`. A part `phase` is not the render stage of `scene/stage` and not the motion phase. The kind `span` connects ports; it is not a span distance. The role `shaft` is a body; a void cut is the `cut` type `well`. A typology arranges bodies; `HouseResult.figures` are measured numbers of a build. The `frame` type `grid` is a member grid; it is not the parcel grid, a grid topology or the address space.

| Kind    | Types                                                                                       | Phase     | Absorbs today                                                                 |
| ------- | ------------------------------------------------------------------------------------------- | --------- | ----------------------------------------------------------------------------- |
| `mass`  | `box`, `round`, `chamfer`, `capsule`, `pod`, `ribbon`, `basement`                           | body      | fills, massing, setback and porous, body-free, body-ribbon, house-court fills |
| `pose`  | `turn` (yaw, pitch, roll, pivot, offset), `polar`, `twist`, `setback`, `cantilever`, `hang` | body      | body frame parameters, polar frame, body-cantilever and body-suspend          |
| `cut`   | `court`, `well`, `passage`, `arch`, `recess`, `loggia`, `sink`, `pierce`                    | body      | body-insert, body-hollow, pierce                                              |
| `shell` | `plate`, `perforated`, `band`, `tensile-sail`                                               | body      | body-shell, `domain/envelope`                                                 |
| `span`  | `deck`, `stair`, `ramp`, `tube`; `from` and `to` ports, never `on` (between houses: #331)   | body      | body-span, external stair, module connection                                  |
| `frame` | `grid`, `braced`, `diagrid`, `exoskeleton`, `mast`, `fanned-truss`                          | structure | city-volume lattice bars, house-court mast and frame                          |
| `dress` | `roof`, `opening`, `field`, `planting`, `asset` (takes `asset: '<asset id>'`)               | dress     | house-court roofs, openings, dress and faces, roof occupancy, assets          |

[`partKinds`](../../src/lib/world/house/contract.ts) holds this table as data, in application order. The types of each kind are derived from it. A contract test keeps every type name distinct from the roles and from the types of the other kinds. `world/house` owns the role and style names (`houseRoles`, `styleIds`); `domain/house-dress` (HE2) keys its rows by the same plain strings, and a world contract test asserts both lists match. `structure: 'stack' | 'frame'` is a document field, not a part kind, so the `frame` kind and the `frame` load path are deliberately one word with two owners (decision 5); the glossary's _stack_ zone is a different term.

### Bodies and addressing

- **Typology bodies** are `<role>-<n>`, numbered per role in the typology's emission order. A skipped typology `mass` still consumes its number. They are a pure function of typology, variation and inputs.
- **User bodies** are addressed by the id of the `mass` part that created them (`box-2`, `capsule-1`). Part ids are never reused, so deleting one user body never retargets a part on another.
- **Ports** are `<body>.<side>` for both (`wing-1.east`, `capsule-1.east`).
- **Target rules.** Every reading, applied or skipped, carries `bodies`, one `{ body, status, reason? }` per target body. Order: the `on` body first, then `through` in listed order; a `span` lists `from`, then `to` (one entry when both ports are on one body); a role, or no `on`, lists its bodies in application order. The part's own `reason` is the reason of its first non-applied entry. No body reads `applied` inside a skipped part.
  - **Any target** (a bare role such as `on: 'wing'`, or no `on` for a `pose`, `cut`, `shell`, `frame` or `dress` part): `bodies` lists every body of the role or of the house, typology and user, including the bodies of skipped masses (`skipped-target`). The part is `applied` when it fits at least one body. A role without bodies is `missing-target` with no entries.
  - **One body or port:** `bodies` has that one entry; the part is applied or skipped with its reason.
  - **All targets** (a `span`, a `mass` with `on` or `through`): the part applies only when every target resolves and it fits. Otherwise it is skipped and every entry reads `skipped`: failed targets with their own reason, resolved bodies with the part's reason (the first failed target's, else `no-fit` or `collision`). Example: a `mass` `on: 'base-1'` `through: ['shaft-1', 'wing-9']` is `missing-target` with all three entries `missing-target`.
  - A `mass` without `on` and `through` stands on the site and lists no bodies.
- **Mass placement and readings.** `on: '<body>'` stands on top of that body; `on: '<body>.<side>'` is attached at that side; never a bare role. A `mass` reading always carries `body`, the body it creates (`wing-1`, `box-2`); no other reading does.
- **Fixed at add.** A part's `kind`, `type` and, for `mass`, `role` never change. `part.set()` edits the other options; to change them, delete the part and add a new one. So a part id always names the right type.

### Rules

- **One roof owner.** The style gives the default roof. A `dress` part of type `roof` on the same body replaces it and refits earlier roof-mounted assets and planter caps. An incompatible mount is skipped as `no-fit`, along with its geometry and load. A field uses the roof surface available at its own turn.
- **Opening ownership.** A dress opening replaces style openings on each wall face where it fits. The style still supplies openings on every other exposed face.
- **Asset mounts.** An asset with a ground-point host can seat on a flat roof if its footprint fits. An asset with the `dome-apex` registry tag can also seat at a dome apex.
- **Roles survive a switch.** A typology switch keeps every user part and its target. A part whose target the new typology lacks is skipped, not deleted, and it never moves to another body.
- **Skipping.** A part whose target is missing or which fails is skipped with a reason. Its dependants are skipped transitively with `skipped-target`. Draws follow [Document and determinism](#document-and-determinism).
- **Nothing is deleted by the engine.** Only `part.delete()` removes a part from the document.

### Skip reasons

| Reason           | Meaning                                                                         |
| ---------------- | ------------------------------------------------------------------------------- |
| `missing-target` | The role, body or port named by `on`, `from`, `to` or `through` does not exist. |
| `skipped-target` | The target names a body whose `mass` part, typology or user, was skipped.       |
| `no-fit`         | The part does not fit its target: reach or height bounds fail.                  |
| `collision`      | The part would overlap a solid it may not enter.                                |

## Syntax

The public entry is the facade module `facade/catalog`, imported as `#lib/catalog` (planned, HE5; see [Handles and the GUI seam](#handles-and-the-gui-seam)). Verbs follow the [naming conventions](../standards/NAMING_CONVENTIONS.md#house-engine).

```ts
import { createScene } from '#lib/catalog';

const scene = createScene({ seed: 7 });
const house = scene.addHouse({ typology: 'courtyard', style: 'memphis' }); // zero-arg also valid
house.set({ width: 12, height: 10.5, complexity: 0.4, structure: 'stack' });

const annexPart = house.add('mass', { type: 'box', role: 'annex' }); // part box-1 makes body box-1
const stairPart = house.add('span', { type: 'stair', from: 'wing-1.west', to: 'box-1.east' });
house.add('cut', { type: 'loggia', on: 'wing-1', story: 2 }); // one typology body
house.add('dress', { type: 'roof', on: 'core-1', shape: 'dome' });
house.add('dress', { type: 'asset', on: 'core-1', asset: 'porthole' });
house.add('frame', { type: 'mast' }); // no target: every body
house.add('shell', { type: 'tensile-sail', on: 'core-1' });
house.add('pose', { type: 'turn', on: 'wing', yaw: 0.3 }); // a bare role: every wing
annexPart.set({ stories: 3 }); // options only; kind, type and role stay

house.set({ style: 'archigram' }); // other shapes, same parts
house.set({ typology: 'tower' }); // parts keep their targets; misfits are skipped with a reason
house.set({ typology: 'courtyard', style: 'memphis' }); // same document → same house

stairPart.delete();
house.reroll(); // next variation, parts stay
const courtyardVariants = house.variants(5); // five detached documents, variations +1 … +5
scene.addHouse(courtyardVariants[2]); // adopts one as a new house
const { figures, checks, parts } = house.read(); // parts in application order
const restoredScene = createScene(scene.toJSON()); // identical state
const [restoredCourtyard] = restoredScene.listHouses();
const restoredParts = restoredCourtyard.listParts();
```

A typology emits parts with `createTypologyPart` from the fitted section `width`, `depth` and center `offsetM`, the requested `height` and `complexity`, the resolved `stories` and its typology stream `random`. The same inputs emit the same parts in every style. When building a typology mass, the engine takes the first fill from the style's role row for that site scale. User masses keep their declared types. The engine calls a `DrawnNumber` only after the part's target check passes.

```ts
export const tower: Typology = ({ width, stories, random }) => [
	createTypologyPart('mass', { type: 'box', role: 'base', width, stories: 2 }), // base-1
	createTypologyPart('mass', { type: 'box', role: 'shaft', on: 'base-1', stories: stories - 3 }), // shaft-1
	createTypologyPart('pose', {
		type: 'twist',
		on: 'shaft-1',
		angle: () => random.derive('shaft-1/twist-angle').number({ min: 0, max: 0.4 })
	}),
	createTypologyPart('mass', { type: 'round', role: 'crown', on: 'shaft-1', stories: 1 }), // crown-1
	createTypologyPart('mass', {
		type: 'box',
		role: 'core',
		through: ['base-1', 'shaft-1', 'crown-1']
	}) // core-1
];
```

A tower request under four stories fits the base to the available stories. At four stories or more, the shaft uses the stories left by the two-story base and one-story crown. Complexity controls core width in courtyard and hall and upper-story setback in row.

Set an arch's `depthM` to the distance between its entry and opposite face to open both mouths. The default arch forms a pocket.

## Document and determinism

```ts
type HouseDocument = Readonly<{
	version: 'house/1';
	id: HouseId; // `house-<n>` with n ≥ 1
	seed: number; // starts the house stream; see the defaults below
	variation: number; // starts at 0; reroll() increments it
	site: HouseSite;
	typology: TypologyId;
	style: StyleId;
	structure: 'stack' | 'frame';
	inputs: { width: number; height: number; complexity: number };
	slots: SlotOverrides;
	addedPartCountsByType: Partial<Record<PartType, number>>; // parts ever added per type
	parts: readonly Part[]; // user parts only; typology parts are derived on every build
}>;

type SceneDocument = Readonly<{
	version: 'scene/1';
	seed: number;
	highestHouseNumber: number; // the highest house number ever minted or adopted
	houses: readonly HouseDocument[];
}>;
```

- `buildHouse(document, context)` is pure. `createHouseBuildContext(scene, houseId, options?)` reads the address space, selected cells, neighbor faces and engine revision. Neighbor faces come from the footprint and height declared by each neighboring document. The cache key is the full argument list.
- **Defaults** belong to `world/house`. A scene seed defaults to 1, the default of `core/random`. A house added to a scene gets the seed `Random.create({ seed: scene.seed }).derive('house/<id>').seed`; `createHouseDocument()` defaults `id` to `house-1` and `seed` to the seed a scene with the default seed gives that id. A zero-argument `createScene()` or `scene.addHouse()` therefore needs no facade rule.
- **Random streams** derive from stable identity, never from call order ([PD-2 to PD-7](../standards/PROCEDURAL_PRINCIPLES.md#1-determinism)). A key is a list of segments joined with `/`, and a segment never contains `/`. The house stream is `Random.create({ seed: document.seed })`; every other stream is a [`derive`](../../src/lib/core/random/index.ts) chain from it:
  - Typology: `.derive('typology/<typologyId>/<variation>').derive('<bodyId>/<purpose>')`; the typology receives the first link as `random` and derives the second per body.
  - Dress: `.derive('dress/<styleId>/<variation>').derive('<bodyId>/<faceId>/<story>/<purpose>')`.
  - User parts: `.derive('part/<partId>').derive('<bodyId>/<purpose>')` per body when the part resolves to bodies, `.derive('part/<partId>').derive('<purpose>')` otherwise.
- **Draws per body.** Streams are keyed by identity and per body (`…/<bodyId>/<purpose>`), so no part's draws ever shift another part's draws, and the guarantee holds per target body: a `missing-target` or `skipped-target` body causes no draw for that body; a body evaluated for fit may draw the parameters that define its geometry, even when it ends in `no-fit` or `collision`. A reading shows drawn numbers resolved.
- **Part ids** are `<type>-<n>`, such as `loggia-1` or `stair-2`. `addedPartCountsByType` counts every part ever added per type and never decreases, so ids are never reused. Because no type name equals a role or another kind's type, a part id never equals a typology body id or another part's id. A new part is appended to `parts`.
- **House ids** are `house-<n>` with a positive integer `n`; `validateHouse` rejects every other id. A new house gets `house-<highestHouseNumber + 1>`. Minting or adopting `house-<k>` sets `highestHouseNumber` to `max(highestHouseNumber, k)`, so no id is ever minted twice.
- **Adoption.** `scene.addHouse(document)` keeps the document's id when no house in the scene has it and otherwise mints the next id.
- **Reroll and variants.** `reroll()` increments `variation`, which changes the typology and dress streams; user-part streams and every part stay. `variants(n)` returns `n` detached documents with variations `variation + 1` … `variation + n`; nothing is added to the scene.
- **Switching** writes only `typology` or `style`. Switching back restores the earlier document and therefore the earlier house.
- `scene.toJSON()` returns the `SceneDocument`; `createScene(json)` restores it. How `sandbox/5` embeds it is decided in HE5.

## World functions

`world/house` owns every document rule and default: id minting, counters, seeds, adoption ids, reroll, variants, switching and the build context. All are pure functions over documents; the facade only calls them and holds no rule. [`HouseFunctions`](../../src/lib/world/house/contract.ts) declares their signatures. The world entry exports the site context, document creation, edits and validation, variant and template lists, and the typology part constructor. House builds and readings arrive with the rest of the engine (#339).

| Function                                            | Result                                                                                                              |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `createHouseDocument({ id?, seed?, settings? })`    | A new house document with the world defaults.                                                                       |
| `createEditedHouse(document, edit)`                 | The document after one `HouseEdit`: `set`, `add-part`, `set-part` (names the part's kind), `delete-part`, `reroll`. |
| `createSceneDocument({ seed? })`                    | An empty scene document.                                                                                            |
| `createEditedScene(scene, edit)`                    | The scene after one `SceneEdit`: `add-house` (none, settings or a document), `edit-house`, `delete-house`.          |
| `listHouseVariants(document, count)`                | `count` detached documents with the next variations.                                                                |
| `createHouseBuildContext(scene, houseId, options?)` | Selects the site's cells and reads the neighboring document footprints. A parcel site takes an existing block.      |
| `buildHouse(document, context)`                     | A `HouseBuild`: the read shape plus geometry (HE4).                                                                 |
| `readHouse(build)`                                  | The detached `HouseResult`: `figures`, `checks`, `parts`.                                                           |
| `validateHouse(data)`, `validateScene(data)`        | A checked document from decoded data.                                                                               |
| `listTypologies()`, `listStyles()`                  | The ids in table order.                                                                                             |
| `createTypologyPart(kind, options)`                 | One typology part inside a typology step list.                                                                      |

**Failures.** Every function that takes a document or an edit validates it like `validateHouse`: `TypeError` for a malformed shape or settings of the wrong kind, `RangeError` for an unknown or malformed house or part id and for an invalid count such as `variants(0)`. A `set-part` edit names the part's kind, so settings of another kind do not compile.

## Contract examples

The accepted examples use the target syntax. Examples for upcoming milestones use `test.todo`. Run them early with `bun test --todo` and fix the implementation to match the examples.

World level, documents, [`contract.test.ts`](../../src/lib/world/house/contract.test.ts):

1. HE4: `buildHouse` is pure; equal arguments give equal builds and nothing changes.
2. HE4: switching style or typology changes the document and the build; switching back restores both.
3. HE4: part ids are minted per type and never reused.
4. HE4: house ids are minted per scene; adopting a taken id mints the next.
5. HE4: adopting a free `house-3` raises the counter, so later ids follow it.
6. HE4: world owns the scene seed, house id and house seed defaults.
7. HE4: variants are detached documents with the next variations.
8. HE4: edits fail with `TypeError` for bad shapes and `RangeError` for bad ids or counts.
9. Delivered in HE2. The test checks that `domain/house-dress` and `world/house` share the same ordered style and role names.

World level, builds, [`build-examples.test.ts`](../../src/lib/world/house/build-examples.test.ts):

1. HE4: the tower typology (the example above) draws only on demand, builds the bodies `base-1`, `shaft-1`, `crown-1`, `core-1`, and its twist angle equals the documented derive chain.
2. HE4: a twist on a missing body causes no draw and shifts no other draw, counted with a counting `Random`.
3. HE4: draws are keyed per body: a skipped wing never draws, a colliding wing may.
4. HE4: a turn on every wing applies on `wing-1` and collides on `wing-2`.
5. HE4: a part that fails on every body takes the reason of the first body.
6. HE4: a stair to a missing port is skipped and lists both port bodies as skipped.
7. HE4: a mass through a skipped body is skipped and lists every target body.
8. HE4: a mass needs all its targets; resolved bodies take the first failure.
9. HE4: a part without `on` acts on every body; a mass without `on` stands on the site.
10. HE4: every typology builds on both structures in every style, with at least one typology mass.
11. HE4: a loaded roof conserves force from roof to ground.
12. HE4: each of the 27 test houses (`th-01` to `th-27`) builds as a fixture on a typology.

Facade level, [`house-examples.test.ts`](../../src/lib/world/house/house-examples.test.ts) (HE5 moves it to the facade):

1. HE5: a zero-argument house applies all its typology parts.
2. HE5: the eight target-syntax user parts, one of every kind, all apply on the memphis courtyard.
3. HE5: style A → B → A changes the selector and the build, then equals an independent snapshot of A.
4. HE5: typology A → B → A without edits does the same.
5. HE5: edits made in typology B equal a replay of the final document, in `read()` and `toJSON()`.
6. HE5: `reroll()` changes `read()`; `variants(n)` yields the next variations and adds nothing.
7. HE5: a scene restored from `toJSON` mid-sequence continues identically, also after a deleted house.
8. HE5: a restored scene lists its houses and their parts as handles in insertion order.
9. HE5: parts apply by kind, then typology before user, then insertion order.
10. HE5: part ids name their type, count per type and are never reused.
11. HE5: a part on a missing body and its dependant on a skipped body change no other reading.
12. HE5: deleting the first of two user bodies keeps the second one's parts in place.
13. HE5: switching to a typology with more wings moves no user part.
14. HE5: an adopted document keeps its id when free and gets a fresh id otherwise.

## Handles and the GUI seam

**Facade path (decided).** The facade is a sixth library layer above scene: `src/lib/facade/<module>/`. Routes may import it; no library layer does. It may import core (types and runtime), world and scene; never domain or UI, never Svelte, SvelteKit app imports, Bits UI, Lucide or three.js. Its first module is `src/lib/facade/catalog/`, imported as `#lib/catalog` through the `imports` field of `package.json`, which HE5 adds together with the module. The layer prefix separates `facade/catalog` from `core/catalog`, as it separates `domain/material` from `scene/material`. HE1 extends the layer tooling, each check with a failing probe in `scripts/fixtures/rules` or the catalogue tests: dependency-cruiser (`downward-only-facade`, the lower layers' rules, `headless-imports`, module paths), the ESLint library paths, the naming check (verbs `create` and `mount`), the module catalogue and the typology inventory. See [Architecture](../standards/ARCHITECTURE.md#facade-layer).

**Handles.** `createScene` returns a scene handle; `scene.addHouse` returns a house handle; `house.add` returns a part handle. After a restore, `scene.listHouses()` and `house.listParts()` return handles again, in document insertion order. `part.read()` returns the part's reading: the stored part, its status and its per-body readings. Handles call the world functions and hold no rule. Their verbs form a closed list ([NC-52](../standards/NAMING_CONVENTIONS.md#house-engine)). Never `get` or `remove` (owner decision 4). `mount` is a planned function of `facade/catalog` (HE5) that puts a scene onto a stage; it is not a handle verb and stays outside that list.

| Handle | Writes                                                  | Reads                                             | `.gui` exposes                                      | GUI children     |
| ------ | ------------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------- | ---------------- |
| scene  | `addHouse` (none, settings or a document)               | `listHouses` (insertion order), `toJSON`          | scene settings                                      | its houses       |
| house  | `set` (document fields), `add`, `reroll`, `delete`      | `read`, `listParts` (insertion order), `variants` | document fields plus the actions `reroll`, `delete` | its part handles |
| part   | `set` (its options, never kind, type or role), `delete` | `read` (part, status, bodies)                     | its part options plus the action `delete`           | —                |

**GUI seam (reference only).** `core/gui` (owned by the parameter GUI package P2, #343) exports `GuiTarget` and `GuiContainer` with `children()`. `facade/catalog` implements `.gui` on the scene, house and part handles and makes the scene and house handles `GuiContainer`s. Parts are children of their house, never flattened into `house.gui`. GUI targets use `read()` and `delete()` only. HE1 implements none of this; the handle shapes the examples rely on are declared in [`house-examples.test.ts`](../../src/lib/world/house/house-examples.test.ts) and move to the facade in HE5.

## Modules after migration

| Layer  | Module                                                          | Status    | Role                                                                                                                                                   | Replaces                                                   |
| ------ | --------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| domain | `cell-space`                                                    | kept      | 2D parcel subdivision and story sizing, including the rehomed parcel readers                                                                           | + helpers from `house-site` and `massing`                  |
| domain | `address-space`                                                 | kept      | The only 3D grid                                                                                                                                       | —                                                          |
| domain | `module-body`                                                   | kept      | Bodies, ports and cut kernels. HE2 added `BodyFace` and surveyed shell builders including the tensile patch                                            | + `envelope` patch                                         |
| domain | `house-dress`                                                   | delivered | Style rows, roofs, openings, fields, planting, dead loads; peers `module-body`, `material`                                                             | house-court styles, dress, faces, roofs                    |
| domain | `module-connection`, `structure`, `material`, `volume-passport` | kept      | —                                                                                                                                                      | —                                                          |
| world  | `house`                                                         | delivered | `HouseDocument`, `SceneDocument`, part table, typologies, pipeline and the [world functions](#world-functions); `readHouseObject` for city stock (HE5) | `architecture-graph`, `architecture-studies`, `house-site` |
| world  | `architecture-site`                                             | kept      | Site to address space, `polygon` plan kind, shared block space                                                                                         | —                                                          |
| world  | `architecture-structure`                                        | kept      | Stack, frame (accepts altered bodies), frame parts, load resolution                                                                                    | + one bar generator                                        |
| world  | `city-site`                                                     | delivered | Park masks, city story elevations and shared block-site facts                                                                                          | —                                                          |
| scene  | `house-projection`                                              | kept      | One `projectHouse` for chapter, sandbox and city stock; its input changes from `PlaceableObject` to `HouseBuild` (HE5)                                 | `architecture-projection`                                  |
| facade | `catalog`                                                       | planned   | `createScene`, handles, `toJSON`, a lazy `mount` onto a stage (HE5)                                                                                    | —                                                          |
| config | `module-body`                                                   | kept      | Tunables for bodies and surveyed shells                                                                                                                | —                                                          |
| config | `house-dress`                                                   | delivered | Metric defaults for dress geometry and styles                                                                                                          | `house-court` dress settings                               |
| config | `house`                                                         | delivered | House document defaults                                                                                                                                | —                                                          |
| routes | `architecture`                                                  | kept      | One viewer and an inspector listing parts                                                                                                              | labs, study session, graph panel                           |

`scene/structure-projection` stays: `src/routes/town/town.ts` projects the city structure graph of `world/city-structure` with it, which is no house. Its `/architecture` consumers leave with the routes in HE6.

HE1 established the world vocabulary and contracts. HE4 adds their implementation in the same module, starting with documents and edits.

**Deleted outright (HE6):** `domain/massing`, `domain/house-court`, `domain/envelope`, `world/architecture-graph`, `world/architecture-studies`, `world/architecture-connections`, `world/house-site`, `scene/architecture-projection`, the graph panel and study worker in routes, lab code and lab CSS, `config/house-court`, `config/module-study`, `config/architecture-study`. `core/dataflow` leaves the house path; its remaining consumers `domain/address-space`, `world/variant-acceptance` and `world/architecture-site` (which imports its `Result` type) are checked before it goes. HE1 already deleted `domain/panel-rationalize` and `config/panel-rationalize`, which had no consumer.

Expected size: about 62.7k to 29k non-test lines. The library shrinks by about 40 %, routes by about 88 %. Geometry kernels, statics and material stay.

## Migration

Each milestone closes with a council.

| ID  | Issue | Milestone                                                                                                                                                                                |
| --- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HE1 | #336  | Contracts and rules: this page, the facade layer in [Architecture](../standards/ARCHITECTURE.md#facade-layer), vocabulary, `world/house` contract, examples, delete `panel-rationalize`. |
| HE2 | #337  | Delivered `BodyFace` and surveyed shells in `module-body`, `house-dress` and its config, and site and sizing readers in `city-site` and `cell-space`.                                    |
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

## Site and statics contracts

A parcel document stores `site: { kind: 'parcel', cells, align? }`, where `cells` names a nonempty selection of distinct plan cells in a supplied block. Build the block once and pass it as `{ block }` to each `createHouseBuildContext` call. Parcel houses reference that same lattice and address space. `siteCells` lists the volume cells covered by the house's selection in block order. The block owns the building rights.

A polygon document stores `site: { kind: 'polygon', at?, rotate?, footprint?, align? }`. The footprint is one plan cell, defined by a simple counterclockwise ring in local XY meters. The default ring is a square centered on its origin with the document width. Rotation is counterclockwise in radians about that origin, followed by translation by `at` in world XY meters. Free polygons use a flat datum, a box lattice by default and `ceil(height / levelHeightM)` levels unless `sizing.storeys` overrides the count. The count must be between 1 and the column cap, which is 15 by default and can be overridden with `sizing.maxLevels`. The body phase addresses both typology and user bodies by their house IDs. Frame occupancy uses overlap between each body's material and the polygon site cells. The context carries the block address space for reservation checks when a block was supplied.

`createHouseBuildContext` defaults `engineRevision` to `house-engine/1`. It throws `RangeError` for an unknown house, a parcel selection with missing, duplicate or unknown cells, or a parcel without a block. For polygon sites, it requires finite position, rotation and datum, positive finite storey spacing, a positive finite width when it derives the footprint, and a valid ring and level count.

Neighbor faces describe the outward edges of the other sites in scene order with a base and top elevation. Parcel selections omit interior seams. Each top is its base plus the neighboring document height. Repositioning a neighbor updates these faces directly from its document. Both `align: false` and `align: { neighbors: false }` suppress neighbor faces.

The stack and frame build a bearing graph for the same gravity solver (FORM-13, GRID-10). An altered floor must overlap a surviving seat to carry load by contact. A displaced body can bear on a lower body, including a grounded free body. Fitted floors on cut or inserted modules look for their nominal or declared host. Both systems use all confirmed roof contacts at the highest bearing level of a fitted floor, with a height tolerance of 0.000001 m. Frame snaps contacts within that tolerance to a common elevation and places the body load joint at the highest verified seat. When the former floor seats are gone, the original cells supply no frame cage or feet. An occupied frame carries a grounded house body's physical weight at its cell joints once its fitted floor meets datum.

An independent free body's surviving floor determines its support after pose and cut. A floor at foundation level can use ground contact. Otherwise the body can use the first coincident floor and roof contact in body and face order. Attached house bodies use their declared bearing when it survives. A rooftop attachment can also use a coincident floor and roof contact on its named host after a cut. These contacts require overlapping material and use the same height tolerance. A contact on a stepped body's lower roof transfers to its rigid load joint across the height difference. A body with no surviving bearing path is reported as unsupported. An invalid declared bearing produces a bearing error. The graph bearing operation uses revision 10. A saved graph continuation from revision 9 needs a fresh evaluation.

Frame checks the selected lattice against added shell material (FORM-16). In `buildHouse`, a shell target that intersects a lattice member is skipped with reason `collision`. A fitted shell adds its nominal material weight to its host in both systems. The load uses the volume of the built pieces, including plate thickness, perforations, band courses and cuffs, and the tensile membrane at its specified thickness. The graph shell study reports `frame-collision` for the default shell on its acceptance seed. The maximum shell offset clears that column and carries the fitted loads.

For the house pipeline, lay out and resolve bearings with `structuralSystems` and `readSupplementedLoadCase`. After dress, pass the resolved case, shell loads and dress loads to `readLoadedStructure`. A `DeadLoad` is `{ body, face?, forceKN }`, with downward force in kN. A body load is split across its load joints. An addressed face uses its cell's load joints. `readStructuralChecks` returns `unsupportedBodies` and `forceBalance` with `appliedKN`, `reactedKN`, `differenceKN` and `conserved`. Conservation compares applied force with support reactions within `1e-9 × appliedKN`.

The final raised roof contributes its exposed skin area times the configured load density. A field, planting or asset contributes its optional `forceKN` once per fitted body. A field splits that force across its fitted faces. Openings, rims, canopies and style planting contribute zero. Roof and opening parts reject an authored `forceKN`.

One pass emits the six visible frame types from resolved part and body targets (FORM-6, NC-53). Bars follow the nominal face loops of stock bodies and the resolved inset loops of altered bodies. Grid follows body edges, braced adds diagonals, diagrid crosses the wall panels with diamonds, exoskeleton offsets the perimeter, mast adds an axis with roof spokes, and fanned truss rises from the base to the roof rim. The signed `offsetM` moves the perimeter radially in plan. `bayM` spaces subdivisions along uncut four-sided wall panels or along the roof rims of radial frames. The smallest pitch is the width of the light member section. A target that needs more than `maxFrameBayStations` (4,096) on any panel or roof edge reads `no-fit`.

Two segments occupy the same edge when both endpoint positions match after rounding to the nearest micrometer. The pair is unordered. The load-bearing graph supplied for `structure: 'frame'` owns each matching segment first. Its members are available as `HouseBuild.geometry.structureBars`, with beam, column and brace roles. Stack builds return an empty `structureBars` list. For the remaining segments the first visible part in application order owns the bar. Deleting a visible part leaves the bearing graph as it was.

### Statics budget

The **Should** budget is **0.25 ms/house p95** for the six fixed stock fixtures and **0.40 ms/house p95** for the two-body fitted frame with one 12 kN added load. The [benchmark](../../scripts/perf-house-statics.ts) measures bearing layout, graph resolution and gravity on prebuilt sites. Run it with `heavy-slot --exclusive -- bun scripts/perf-house-statics.ts`.

Bun 1.4.4 on Linux 7.0.0-43-generic, AMD Ryzen 9 8945HX. The sites and occupied addresses are fixed, including carrier seed 1 for the square plans. Each timing uses two warmup batches and five timed batches of 2,000 houses under an exclusive slot. A sample is batch wall time divided by the number of houses. The reported p95 is the nearest-rank p95 of the five batch means. The budget covers this CPU step on these fixtures.

| Fixture                                | Before median / p95 (ms) | After median / p95 (ms) |
| -------------------------------------- | -----------------------: | ----------------------: |
| Two stacked cells, stack               |            0.023 / 0.027 |           0.023 / 0.025 |
| Two stacked cells, frame               |            0.137 / 0.140 |           0.134 / 0.137 |
| Isolated upper cell, stack             |            0.011 / 0.011 |           0.011 / 0.013 |
| Isolated upper cell, frame             |            0.133 / 0.144 |           0.127 / 0.130 |
| Antiprism upper cell, frame            |            0.141 / 0.143 |           0.147 / 0.160 |
| Tree footing and upper cell, stack     |            0.022 / 0.026 |           0.022 / 0.024 |
| Two fitted cells, frame with dead load |                        — |           0.246 / 0.260 |

The ten fixed fixture result hashes match `53f624df` byte for byte. The SHA-256 of their ordered hash lines is `67855bacdc2e6dd0611bbc6f6aa9aff9deb34718f407d73df7f04bc1f448da54`.

Run the [house engine benchmark](../../src/lib/world/house/test-support-performance.evidence.ts) with `heavy-slot --exclusive -- bun src/lib/world/house/test-support-performance.evidence.ts`. It measures `buildHouse` on all 27 studies with resolved site contexts. It also measures bearing layout, graph resolution and loaded gravity on the four default typologies in Stack and Frame, using prebuilt bodies and dress loads. Both measurements use two warmup batches and five timed batches. Each statics batch averages 100 runs per house.

On Bun 1.4.4 and Ryzen 9 8945HX, the same benchmark measured `buildHouse` p95 at 144.14 ms on `84cfff52` and 18.94 ms with the plan-and-height overlap check for upright through-masses. The previous check projected rounded solids onto every pair of crossed edge directions. Upright prisms only need their plan edge normals and the common vertical axis.

A confirmed ball of material inside both convex pieces also proves overlap along every axis. This check speeds up finding tree clearance beside rounded halls. The full separating-axis check still resolves cases without that proof. With CPU profiling enabled, twelve Organic Hall builds went from about 4.3 s to under 60 ms in each structure and produced identical planting geometry.

Across the 27 build fixtures, the measured median was 2.917516 ms and p95 was 13.980849 ms. Across the eight default typology and structure combinations, statics measured 0.231011 ms median and 0.548803 ms p95.

| Typology  | Stack median / p95 (ms) | Frame median / p95 (ms) |
| --------- | ----------------------: | ----------------------: |
| Courtyard |     0.078831 / 0.085069 |     0.408926 / 0.429983 |
| Row       |     0.053612 / 0.060513 |     0.339149 / 0.372381 |
| Tower     |     0.128031 / 0.134614 |     0.548803 / 0.561479 |
| Hall      |     0.064783 / 0.072711 |     0.395905 / 0.401556 |

## Contract seams

The table records the owners and status of the contract seams.

| Seam                                           | Owner | Status                                                                                                                                                                         |
| ---------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `HouseSite`                                    | HE3   | Settled. Parcel plan cells or a local polygon with `at`, `rotate`, `footprint` and `align`.                                                                                    |
| `HouseBuildContext`, `createHouseBuildContext` | HE3   | Implemented. Shared block selection or polygon space, engine revision and neighbor faces derived from scene documents.                                                         |
| `HouseResult.checks`                           | HE3   | Settled. Unsupported bodies and the applied-to-reacted force balance from the gravity result.                                                                                  |
| `HouseResult.figures`                          | HE4   | Settled. Measured counts, footprint union, per-story floor area, height, volume and total load.                                                                                |
| `HouseBuild.geometry`                          | HE4   | Settled. World-meter bodies, shells, spans, visible frame parts, load-bearing frame bars and dress.                                                                            |
| Per-type parameters                            | HE4   | Settled. Typed part options resolve to the parameters used when fitting each variant.                                                                                          |
| Shell geometry                                 | HE4   | Settled. Attached and surveyed shells return world polygons, a slot and metric thickness in `HouseShellGeometry`.                                                              |
| Document defaults                              | HE4   | Settled. Courtyard, neutral and stack. Width 12 m, height 15 m and complexity 0.5 come from `config/house`.                                                                    |
| Polygon body addressing                        | HE4   | Settled. House IDs address bodies and ports. Frame cells follow fitted material overlap at each level.                                                                         |
| `SlotOverrides`                                | HE5   | The value of a slot override.                                                                                                                                                  |
| `scene.gui` fields                             | HE5   | Which scene settings the scene GUI target exposes, with P2 (#343).                                                                                                             |
| `sandbox/5` embedding                          | HE5   | How the saved sandbox embeds `scene/1`.                                                                                                                                        |
| `readHouseObject`, `mount`, `projectHouse`     | HE5   | The city-stock object of a house (`world/house`), the lazy stage mount (`facade/catalog`) and the `projectHouse` input, which changes from `PlaceableObject` to `HouseBuild`.  |
| Layer globs                                    | HE5   | `src/routes/blocks/+page.server.ts`, `src/routes/_inspector/preset-modules.js` and `vite.config.ts` list the library layers; each gains `facade` with the first facade module. |
| `domain/massing` homonyms                      | HE6   | `HouseSite` and `HouseInputs` of `domain/massing` disappear with the module; until then the world names are the house engine's.                                                |
