import type { InputSchema } from '../params';

type NumberField = Extract<InputSchema[string], { unit: string }>;

function decimalPlaces(value: number): number {
	const [mantissa, exponent = '0'] = String(value).split('e');
	return Math.max(0, (mantissa.split('.')[1]?.length ?? 0) - Number(exponent));
}

export function displayNumber(value: number, field: NumberField): string {
	const digits = Math.max(decimalPlaces(field.step), decimalPlaces(field.min));
	// Number.toFixed accepts up to 100 fraction digits and switches to exponent notation at 1e21.
	const fixedLimit = /* Exact arithmetic: Number.toFixed fraction digit limit. */ 100;
	if (digits > fixedLimit) return String(value);
	const fixed = value.toFixed(digits);
	const rounded = Number(fixed);
	if (rounded === value) return fixed;
	// Reproduce the step calculation without the default shortcut or rounding away a capped bound.
	const { min, max, step } = field;
	const bounded = Math.max(min, Math.min(max, rounded));
	const snapped = Math.min(max, min + Math.round((bounded - min) / step) * step);
	return value !== max && Object.is(snapped, value) ? fixed : String(value);
}
