# Parameter GUI for live demos

Target architecture for the demo control layer on `rebuild`. Issue #334. Related: #327 (scene facade), #348 (framing inset), #349 (bespoke routes).

## Goal

Issue #334 gives four schema-driven demos a lil-gui/three.js-style parameter GUI: `/interface/live`, `/landscape`, `/city` and `/surfaces`. Keep the live code editor, compiler, worker, playback and chapter prose. Aim for half the code as KISS/YAGNI guidance while preserving those features.

At `rebuild 749e3efd`, the full inspector and route glue totalled 4,557 non-test lines, including 264 lines of `/architecture` glue assigned to HE5/HE6. Report the full inspector and route glue and the control-binding layer separately, accounting for the new `core/gui`.

## Before #334

- 22 routes render `routes/_inspector/DemoShell.svelte`; its sidebar floats only in fullscreen.
- 5 routes are schema-driven (`/interface/live`, `/landscape`, `/architecture`, `/city`, `/surfaces`): runnable preset modules export `inputs = defineInput(...)`; `createSession` owns values; `readGroups` maps schema and values to `InspectorGroup[]`; schemas cross a server `load` and the demo worker and stay plain data.
- 17 routes build bespoke controls in snippets; they keep them.
- Route write rules: `/city` (`taper` without geometry job, step-dependent visibility), `/surfaces` (`level` also resets `compareLevels`, option filtering, synthetic `Specimen`), `/architecture` (synthetic `Show`, `sheet` exclusion, conditional action with dynamic label).

## Syntax

```ts
// Selection: the keys pick the controls; values always come from the target.
createGui(target); // all keys, follows schema changes
createGui(target, preset.input); // keys of a values object
createGui(target, { omit: ['seed', 'sheet'] }); // all but these

// Manual, lil-gui style.
const gui = createGui({ title: 'City' });
const settlement = gui.addFolder('Settlement');
settlement.add(target, 'parcels').onChange(preview).onFinishChange(log);
settlement.addAction(target, 'reroll');
settlement.addAction('Save', save).name(() => (dirty ? 'Save*' : 'Save'));

// Look up a control created by a selection.
gui.controller(target, 'storeys')?.hide();
gui.controller(target, 'body')?.options(['clay', 'wood']);

// External sync and lifecycle.
target.set({ relief: 0.4 }); // controls follow; user callbacks stay silent
gui.delete();
```

A selection object's values are ignored: `gui.add(t, { relief: 0.4 })` shows `relief` and does not set `0.4`. Set values with `target.set()`. TSDoc on every overload and the module docs state this.

## Decisions

1. **One target contract.** `GuiTarget<S, A extends string = never> = { id; label; schema(): S; read(): InputValues<S>; set(patch, options?: { final: boolean }): void; subscribe(fn): () => void; actions: Readonly<Record<A, GuiAction>> }`. No preview channel: release fields keep their draft in `InspectorSlider` as today and write once on release; live fields write per step; a release with an unchanged value writes nothing.
2. **One state owner.** For the four migrated routes the session is the target. `createSession` gains a multi-listener `subscribe`. The adapter in `routes/_inspector` accepts a schema projection and calls the route's write function with `(patch, merged, final)`. The default write calls `setInput` with the patch merged into the current `snapshot.input`.
3. **Synthetic controls are targets too.** `createObjectTarget(schema, initial)` in `core/gui` wraps a small local value object (for `Show`, `Specimen`). No separate plain-object code path.
4. **Folders.** Top-level folders only. `add(target, selection)` creates or reuses one folder per schema `group` (folder ID = group label; default label = `target.label`). A key added by hand claims `(target.id, key)`; selections skip claimed keys. `gui.controller(target, key)` returns the controller of any bound key.
5. **Schema change.** Read per notification. Controllers persist by key and go dormant when their key disappears and receive a new dispatch ID on reactivation, so late events write nothing. Both claiming a key and fetching it with `gui.controller(target, key)` pin its kind, so those controls go dormant on an incompatible kind change, unclaimed and unfetched controls rebind, and dynamic live-code routes use target schema projections to select fields.
6. **Snapshot.** `gui.read()` is a core-owned plain DTO (folders, controls, actions, stable IDs, display rounding by step digits). Input comes back as `gui.input(id, value, final)` and `gui.trigger(id)`. `routes/_inspector` hydrates the DTO into `InspectorGroup[]`; DemoShell owns folder open state. `ui` never imports `core`.
7. **Ranges and options.** Each preset schema defines ranges, steps and options. `/surfaces` projects the available body options from the current schema.
8. **Visibility.** Schema fields may carry `visibleWhen: { key, equals } | { key, oneOf }` as plain data in `defineInput`. An absent key leaves the field visible. The worker readers accept it. `/city` projects the fields available on the current step.
9. **Types.** Literal schemas get compile-time key and kind checks. Dynamic route schemas (`Record<string, …>`) get one wide controller with a runtime `TypeError` on kind mismatch. `addAction(target, key: NoInfer<A>)`.
10. **Presentation.** DemoShell and `.demo-shell` CSS own the float: on desktop the sidebar floats over the view at the top right on the translucent blurred surface it uses in fullscreen today, with a hide toggle always available; it docks beside the view while the code editor is open; module-study and graph-split CSS stays untouched until the house engine removes the graph UI; on a phone it stays a sheet under the view. `ui/sidebar` stays layout-agnostic. No camera compensation; a framing inset in `scene/stage` is a separate issue. UI-3 and UI-6 are rewritten in the same package (IDs kept; the UI-6 demo points to `/city` or `/sandbox`). Browser fixtures (`unobstructedCanvas`) and assertions are updated.
11. **#327 amendment.** Verbs follow NAMING_CONVENTIONS: `read`/`set`/`delete`, never `get`/`remove`. `core/gui` owns `GuiTarget` and `GuiContainer`; the scene facade (`#lib/catalog`, house engine HE5) implements `.gui` on scene, house and part, and `/architecture` is built on `core/gui` there. `createGui(scene)` sums `children()`: explicit layers open, implicit ones collapsed, default actions included.

## Packages

1. **P1** (#342) `visibleWhen` in `core/params`, worker readers, preset contract test.
2. **P2** (#343) `core/gui`: model, `read()` DTO, dispatch, `createObjectTarget`, folders and claims, schema change incl. dynamic part schemas, lifecycle, exported `GuiTarget` and `GuiContainer` (`children()`, add/delete events); LIBRARY_TYPOLOGY pillar F; contract tests incl. a selection that gains a key, claimed key plus `omit`, dormant reactivation with a late event, unchanged release writes nothing, live drag of n steps writes n times; type tests.
3. **P3a** (#344) presentation: DemoShell float, CSS, UI-3/UI-6, browser fixtures and assertions, shots desktop/phone/code-open.
4. **P3b** (#345) session `subscribe` + adapter + `InspectorSlider` `onCommit`; pilots `/interface/live` and `/surfaces` (schema switch, synthetic `Specimen`, option filtering, `level` write rule); adapter tests against the real session.
5. **P4** (#346) `/city` and `/landscape` with their write functions; delete descriptor glue of the migrated routes. `groups.ts` and the `/architecture` glue stay; the house engine deletes them (HE6).
6. **P5** (#347) docs: GLOSSARY §8 (GUI target, selection, preset), `core/gui` README; #327 addendum for `GuiTarget` and `children()` with `read`/`delete` verbs; issues for the framing inset and the 17 bespoke routes.

## Done when

The four routes run on `core/gui`, all 22 routes use the floating sidebar, and the contract, type, adapter and browser checks pass. The line counts cover the full inspector and route glue and the control-binding layer separately. HE5/HE6 covers `/architecture`.
