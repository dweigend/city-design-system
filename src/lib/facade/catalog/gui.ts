import { createGui, type GuiTarget } from '../../core/gui';
import {
	createBlockInputs,
	defineChoice,
	type InputSchema,
	type ParameterSchema
} from '../../core/params';
import {
	houseStructures,
	portSides,
	styleIds,
	typologyIds,
	type HouseDocument,
	type HouseSettings,
	type Part,
	type PartSettings
} from '../../world/house';

const choice = <T extends string>(label: string, value: T, vocabulary: readonly T[]) =>
	defineChoice({
		label,
		default: value,
		options: vocabulary.map((option) => ({ value: option, label: option }))
	});

const blockInputs = createBlockInputs();

function houseValues({ inputs, typology, style, structure }: HouseDocument) {
	return { ...inputs, typology, style, structure };
}

export function houseTarget(
	id: string,
	read: () => HouseDocument,
	set: (patch: HouseSettings) => void,
	subscribe: GuiTarget['subscribe'],
	actions: GuiTarget<InputSchema, 'reroll' | 'delete'>['actions']
) {
	return {
		id,
		label: id,
		schema() {
			const { inputs, typology, style, structure } = read();
			return {
				width: numberField(blockInputs.width, blockInputs.width.label, inputs.width),
				height: numberField(blockInputs.height, blockInputs.height.label, inputs.height),
				complexity: { ...blockInputs.complexity, default: inputs.complexity },
				typology: choice('Typology', typology, typologyIds),
				style: choice('Style', style, styleIds),
				structure: choice('Structure', structure, houseStructures)
			};
		},
		read: () => houseValues(read()),
		set,
		subscribe,
		actions
	};
}

function numberField(field: ParameterSchema[string], label: string, value: number) {
	return {
		...field,
		label,
		default: value,
		min: Math.min(field.min, value),
		max: Math.max(field.max, value)
	};
}

// Presentation ranges extend to include the authored value. Document validation stays in world.
const meters = blockInputs.width;
const signedMeters = { ...meters, min: -meters.max };
const nonnegativeMeters = { ...meters, min: 0 };
const count = { ...meters, unit: '', min: 1, step: 1 };
const turnRad = Math.ceil(Math.PI);
const radians = { ...blockInputs.complexity, unit: 'rad', min: -turnRad, max: turnRad };
const partNumberFields = new Map<string, ParameterSchema[string]>([
	['stories', count],
	['bandCount', count],
	['story', { ...count, min: -count.max }],
	['sagRatio', blockInputs.complexity],
	['forceKN', { ...nonnegativeMeters, unit: 'kN' }],
	['offsetM', signedMeters],
	['elevationM', signedMeters],
	['insetM', nonnegativeMeters],
	['radiusM', nonnegativeMeters],
	['clearanceM', nonnegativeMeters],
	['yaw', radians],
	['pitch', radians],
	['roll', radians],
	['angle', radians]
]);
const distance = { ...meters, min: meters.step };

function partFields({ options }: Part) {
	const schema: Record<string, InputSchema[string]> = {};
	const values: Record<string, string | number> = {};
	for (const [key, value] of Object.entries(options)) {
		if (key === 'side' && typeof value === 'string') {
			schema[key] = choice('Side', value, portSides);
			values[key] = value;
		}
		if (typeof value !== 'number') continue;
		const words = key
			.replace(/(?:M|KN|Ratio)$/, '')
			.replace(/([a-z])([A-Z])/g, '$1 $2')
			.toLowerCase();
		schema[key] = numberField(
			partNumberFields.get(key) ?? distance,
			words.charAt(0).toUpperCase() + words.slice(1),
			value
		);
		values[key] = value;
	}
	return { schema, values };
}

export function createEditorGui(target: GuiTarget<InputSchema, string>) {
	const { id, label } = target;
	return createGui({ id, label, children: () => [{ gui: target }], subscribe: () => () => {} });
}

export function createPartGui(
	id: string,
	read: () => Part,
	set: (patch: PartSettings) => void,
	subscribe: GuiTarget['subscribe'],
	deletePart: () => void
) {
	const target: GuiTarget<InputSchema, 'delete'> = {
		id,
		label: read().id,
		schema: () => partFields(read()).schema,
		read: () => partFields(read()).values,
		set,
		subscribe,
		actions: { delete: { label: 'Delete part', run: deletePart } }
	};
	return createEditorGui(target);
}
