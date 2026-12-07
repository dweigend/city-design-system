import type { InputSchema } from '$lib/core/params';
import type { InspectorGroup, InspectorParameter, InspectorControl } from '$lib/ui/inspector';
import type { Input } from './types';

export function readParameters(inputs: InputSchema): InspectorParameter[] {
	return Object.entries(inputs).map(
		([id, field]) => ({ ...field, id, kind: field.kind ?? 'number' }) as InspectorParameter
	);
}

export function readGroups(
	inputs: InputSchema,
	values: Input,
	setValue: (key: string, value: Input[string]) => void,
	exclude: readonly string[] = []
): InspectorGroup[] {
	const groups = new Map<string, InspectorControl[]>();
	for (const { id, ...parameter } of readParameters(inputs)) {
		if (exclude.includes(id)) continue;
		const label = inputs[id].group ?? 'Parameters';
		const controls = groups.get(label) ?? [];
		const onChange = (value: Input[string]) => setValue(id, value);
		if (parameter.kind === 'number') {
			const digits = String(parameter.step).split('.')[1]?.length ?? 0;
			const value = Number(Number(values[id]).toFixed(digits));
			controls.push({ ...parameter, id, value, onChange, commit: inputs[id].commit });
		} else if (parameter.kind === 'boolean') {
			controls.push({ ...parameter, id, value: Boolean(values[id]), onChange });
		} else {
			const value = values[id];
			controls.push({
				...parameter,
				id,
				value: typeof value === 'boolean' ? parameter.default : value,
				onChange
			});
		}
		groups.set(label, controls);
	}
	return [...groups].map(([label, controls]) => ({ id: label, label, controls }));
}
