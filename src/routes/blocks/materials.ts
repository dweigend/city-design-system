import { familyNames, modelTones, type Family, type ModelTone } from '../../lib/domain/material';
import { readDefaultTone } from '../../lib/scene/surface';

/** The role slots the cut-out emits (MAT-1). Geometry names the slot; this table paints it. */
export const slotIds = [
	'facade',
	'accent',
	'plinth',
	'roof',
	'glazing',
	'street',
	'plaza',
	'lawn',
	'water'
] as const;

/** One role slot of the cut-out. */
export type SlotId = (typeof slotIds)[number];

/** A family and, for a tinted family, its tone. */
export type SlotMaterial = Readonly<{ family: Family; tone?: ModelTone }>;

/** Materials of every slot. */
export type SlotMaterials = Readonly<Record<SlotId, SlotMaterial>>;

export const slotLabels: Readonly<Record<SlotId, string>> = {
	facade: 'Facade',
	accent: 'Accent volume',
	plinth: 'Plinth',
	roof: 'Roof',
	glazing: 'Glazing',
	street: 'Street',
	plaza: 'Plaza',
	lawn: 'Lawn',
	water: 'Water'
};

export const familyLabels: Readonly<Record<Family, string>> = {
	board: 'Painted board',
	card: 'Grey card',
	cork: 'Cork',
	stripe: 'Stripe laminate',
	perforated: 'Perforated sheet',
	acrylic: 'Lit acrylic',
	ground: 'Ground board'
};

/** Families whose face takes a tone from the model palette. */

/** Whether the family's face takes a tone. */
export function isTinted(family: Family) {
	return readDefaultTone(family) !== undefined;
}

/** Keeps a tone only on a tinted family, so a material compares equal however it was reached. */
export function readSlotMaterial(family: Family, tone?: ModelTone): SlotMaterial {
	if (!familyNames.includes(family)) throw new RangeError(`Unknown family "${family}"`);
	if (tone !== undefined && !modelTones.includes(tone))
		throw new RangeError(`Unknown tone "${tone}"`);
	const fallback = readDefaultTone(family);
	return fallback === undefined ? { family } : { family, tone: tone ?? fallback };
}

const m = readSlotMaterial;

/** Curated combinations of the model palette (COLOR-1, MAT-11). */
export const presets = [
	{
		id: 'memphis',
		label: 'Memphis',
		materials: {
			facade: m('stripe'),
			accent: m('board', 'pink'),
			plinth: m('board', 'yellow'),
			roof: m('board', 'blue'),
			glazing: m('acrylic'),
			street: m('card'),
			plaza: m('ground'),
			lawn: m('cork'),
			water: m('board', 'blue')
		}
	},
	{
		id: 'workshop',
		label: 'Workshop',
		materials: {
			facade: m('card'),
			accent: m('cork'),
			plinth: m('board', 'chocolate'),
			roof: m('board', 'white'),
			glazing: m('acrylic'),
			street: m('board', 'grey'),
			plaza: m('ground'),
			lawn: m('cork'),
			water: m('board', 'blue')
		}
	},
	{
		id: 'white-model',
		label: 'White model',
		materials: {
			facade: m('board', 'white'),
			accent: m('board', 'white'),
			plinth: m('board', 'cream'),
			roof: m('board', 'white'),
			glazing: m('acrylic'),
			street: m('ground'),
			plaza: m('board', 'white'),
			lawn: m('board', 'cream'),
			water: m('board', 'grey')
		}
	},
	{
		id: 'perforated',
		label: 'Perforated',
		materials: {
			facade: m('perforated', 'white'),
			accent: m('perforated', 'orange'),
			plinth: m('board', 'red'),
			roof: m('stripe'),
			glazing: m('acrylic'),
			street: m('card'),
			plaza: m('board', 'cream'),
			lawn: m('cork'),
			water: m('board', 'blue')
		}
	}
] as const satisfies readonly Readonly<{ id: string; label: string; materials: SlotMaterials }>[];

/** One curated preset. */
export type PresetId = (typeof presets)[number]['id'];

/** Reads a preset's materials. Throws RangeError for an unknown preset. */
export function readPreset(id: string): SlotMaterials {
	const preset = presets.find((entry) => entry.id === id);
	if (!preset) throw new RangeError(`Unknown preset "${id}"`);
	return preset.materials;
}

/** The preset whose materials equal the given ones, if any. */
export function matchPreset(materials: SlotMaterials): PresetId | undefined {
	return presets.find(({ materials: own }) =>
		slotIds.every(
			(slot) =>
				own[slot].family === materials[slot].family && own[slot].tone === materials[slot].tone
		)
	)?.id;
}

/** Returns new materials with one slot changed. */
export function setSlotMaterial(
	materials: SlotMaterials,
	slot: SlotId,
	material: SlotMaterial
): SlotMaterials {
	return { ...materials, [slot]: readSlotMaterial(material.family, material.tone) };
}
