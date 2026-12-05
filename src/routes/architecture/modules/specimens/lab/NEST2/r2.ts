import type { Bounds3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import type { StudySpecimen } from '../../specimen';
import { readDrawablesBounds } from '../NEST/types';
import { nest2Camera } from './config';
import { placeVolumes, renderCore, th12Core, type Nest2Core } from './nest-core';
import { r2Base, type R2Params, type R2ShellRule } from './r2-params';
import { steppedInsertShell } from './rule-m1';
import { facetedInsertShell } from './rule-m2';

/** R2 · M1: tight stepped re-entrant shell as an `insert` host (axis-aligned tiers). */
export const r2m1Params: R2Params = {
	...r2Base,
	shellOffsetM: 0.3,
	pierceRatio: 0.65,
	pierceSelection: { faces: ['-y', '+x', '+z'], roles: ['box', 'chute', 'cantilever', 'rear'], minHeadM: 0.5 },
	facetCount: 4,
	shellYawRad: 0,
	reentrantDepthRatio: 0.16,
	overhangRatio: 0.14,
	seed: 12
};

/** R2 · M2: faceted, yawed shell with a canted overhang and a folded-in notch. */
export const r2m2Params: R2Params = {
	...r2Base,
	shellOffsetM: 0.32,
	pierceRatio: 0.72,
	pierceSelection: { faces: ['-y', '+x'], roles: ['box', 'chute', 'cantilever'], minHeadM: 0.5 },
	facetCount: 6,
	shellYawRad: 0.1,
	reentrantDepthRatio: 0.18,
	overhangRatio: 0.16,
	seed: 12
};

/** Core → volumes → shell, in the Regelblatt's order, for any core. */
export function buildNest(core: Nest2Core, rule: R2ShellRule, p: R2Params): Drawable[] {
	const { probe, build } = rule(core, p);
	const placed = placeVolumes(core, p, probe);
	return [...renderCore(core, placed, p), ...build(placed)];
}

function createR2Specimen(id: string, title: string, core: Nest2Core, rule: R2ShellRule, p: R2Params): StudySpecimen {
	let built: { drawables: readonly Drawable[]; focus: Bounds3 } | undefined;
	const read = () => {
		if (built) return built;
		const drawables = buildNest(core, rule, p);
		built = { drawables, focus: readDrawablesBounds(drawables) ?? { min: [-8, -8, 0], max: [8, 8, 9] } };
		return built;
	};
	return {
		id,
		title,
		seed: p.seed,
		site: { lengthM: 20, widthM: 20, cellSizeM: 5 },
		lattice: 'box',
		levelHeightM: 3,
		storeys: 3,
		system: 'stack',
		bodies: [{ module: 'carrier', x: [-1, 0], y: [-1, 0], levels: [0, 1] }],
		camera: nest2Camera,
		hideBaseMassing: true,
		extraDrawables: () => read().drawables,
		extraFocusBounds: () => read().focus
	};
}

export const nest2R2m1 = createR2Specimen('nest2-r2-m1', 'NEST2 R2 M1: stepped insert-host shell', th12Core, steppedInsertShell, r2m1Params);
export const nest2R2m2 = createR2Specimen('nest2-r2-m2', 'NEST2 R2 M2: faceted insert-host shell', th12Core, facetedInsertShell, r2m2Params);
