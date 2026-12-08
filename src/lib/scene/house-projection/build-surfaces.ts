import { familyNames, modelTones, readLevelDetail } from '../../domain/material';
import type { SlotOverrides, StyleId } from '../../world/house';
import {
	clearGlazingOpacity,
	readModelSurface,
	type ModelMaterial,
	type Surface
} from '../surface';
import { houseMaterials, planHouseMaterials, type HouseMaterials } from './materials';
import { fullSurfaces } from './surfaces';

const body = { ...fullSurfaces.body, surfaceRole: 'body' } as const;
const frame = { ...fullSurfaces.frame, surfaceRole: 'structure' } as const;

const surfaces: Readonly<Record<string, Surface>> = {
	...fullSurfaces,
	body,
	pocket: { ...fullSurfaces.opening, surfaceRole: 'structure' },
	roof: { ...fullSurfaces.roof, surfaceRole: 'body' },
	canopy: { ...fullSurfaces.accent, surfaceRole: 'accent' },
	crown: fullSurfaces.foliage,
	frame,
	structure: frame,
	span: { ...fullSurfaces.deck, color: '--scheme-span', surfaceRole: 'body' },
	shell: {
		color: '--scheme-shell',
		finish: 'glass',
		surfaceRole: 'body',
		opacity: '--alpha-frosted-shell'
	},
	pane: {
		color: '--model-glazing',
		finish: 'glass',
		surfaceRole: 'body',
		opacity: clearGlazingOpacity
	}
};

type Plan = ReturnType<typeof planHouseMaterials>;

function readOverride(value: unknown, plan: Plan): ModelMaterial | undefined {
	if (typeof value === 'string')
		return Object.hasOwn(plan, value) ? plan[value as keyof Plan] : undefined;
	if (typeof value !== 'object' || value === null || !('family' in value)) return undefined;
	const family = familyNames.find((name) => name === value.family);
	if (!family) return undefined;
	const requestedTone = 'tone' in value ? value.tone : undefined;
	const tone = modelTones.find((name) => name === requestedTone);
	if (requestedTone !== undefined && tone === undefined) return undefined;
	return { family, tone };
}

export function readBuildSurface(
	style: StyleId,
	id: string,
	seed: number | undefined,
	slots: SlotOverrides,
	level: 'near' | 'mid' | 'far'
) {
	const materials: HouseMaterials = houseMaterials[style];
	const plan = planHouseMaterials(materials, id, seed);
	const { grain } = readLevelDetail(level);
	const ownSurface = (slot: string) => (Object.hasOwn(surfaces, slot) ? surfaces[slot] : undefined);
	const override = (slot: string) =>
		Object.hasOwn(slots, slot) ? readOverride(slots[slot], plan) : undefined;
	return (slot: string, fallback = 'body', authored?: Surface): Surface => {
		const base = authored ?? ownSurface(slot) ?? ownSurface(fallback) ?? body;
		const role = Object.hasOwn(materials.slots, slot) ? materials.slots[slot] : undefined;
		const material =
			override(slot) ??
			(fallback === 'body' ? undefined : override(fallback)) ??
			(!authored && role ? plan[role] : undefined);
		if (!material) return base;
		return {
			stroke: base.stroke,
			surfaceRole: base.surfaceRole,
			...readModelSurface(material, 'normal', grain)
		};
	};
}
