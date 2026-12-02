import type { KpiReading } from './types';

/** Format a reading value in English with its precision and unit, such as "1,420 kg". */
export function formatReading(value: string | number, { precision, unit }: KpiReading): string {
	const digits =
		precision === undefined
			? undefined
			: { minimumFractionDigits: precision, maximumFractionDigits: precision };
	const display = typeof value === 'number' ? value.toLocaleString('en', digits) : value;
	return unit ? `${display}\u00a0${unit}` : display;
}
