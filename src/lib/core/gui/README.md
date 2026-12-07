# `core/gui`

Headless parameter GUI model for live demos and scene facades. Parameters stay plain data (`core/params`); a GUI binds one or more targets or a container, emits a detached snapshot DTO via `gui.read()`, and routes edits back through `gui.input(dispatchId, value, final)` and `gui.trigger(dispatchId)`.

## Syntax

```ts
import { createGui, createObjectTarget } from '$lib/core/gui';
import { defineInput } from '$lib/core/params';

const schema = defineInput({
	relief: { label: 'Relief', unit: '', default: 0.3, min: 0, max: 1, step: 0.05 },
	guides: { kind: 'boolean', label: 'Guides', default: true }
});

const target = createObjectTarget(schema, { relief: 0.4 }, { id: 'valley', label: 'Valley' });

// Select every field except guides.
const gui = createGui(target, { omit: ['guides'] });

// Manual bindings, callbacks and visibility.
const folder = gui.addFolder('Tuning');
folder.add(target, 'relief').onChange(preview).onFinishChange(log);

// External writes sync the DTO without firing user edit callbacks.
target.set({ relief: 0.6 });
const snapshot = gui.read();
gui.delete();
```

## Contract Highlights

- **Verbs (`NC-52`):** `read`, `set`, `delete` — never `get`, `remove`, `snapshot`, or `destroy`.
- **Selection values ignored:** Passing a values object such as `gui.add(target, preset.input)` picks only its keys. Always write values via `target.set(patch, options?)`.
- **Commit phase:** `target.set(patch, options?: { final: boolean })` defaults to `final: true` for external calls. An unchanged release (`final: true`) skips `target.set` and calls `onFinishChange` only. Live drags write once per distinct step (`final: false`).
- **Canonical values vs. display:** Numeric DTO entries keep the exact canonical `value` and carry a separate formatted `displayValue` preserving scientific steps and offset minimums (`#350`).
- **Schema changes & dormancy:** Controllers persist by `(target.id, key)` and go dormant when their key disappears and receive a new `dispatchId` on reactivation so late events write nothing. Both claiming a key and fetching it with `gui.controller(target, key)` pin its kind, so those controls go dormant on an incompatible kind change, unclaimed and unfetched controls rebind, and dynamic live-code routes use target schema projections to select fields.
- **Containers (`GuiContainer`):** `createGui(scene)` sums ordered `scene.children()`, opens explicit layers, collapses `implicit` layers, includes default target actions, and reacts to child additions/deletions.

See [CONTRACT.md](CONTRACT.md) for the complete behavioral invariants.
