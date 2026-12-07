import { defaults } from '../../../config/slider';

type SliderRange = Readonly<{ min: number; max: number; step: number }>;

function isStepAlias({ min, step }: SliderRange, value: number, stop: number) {
	const distance = Math.abs(value - stop);
	const precision = Number.EPSILON * Math.max(Math.abs(min), Math.abs(stop), step);
	const halfStep = step / /* Exact arithmetic: midpoint between adjacent steps. */ 2;
	return distance <= precision && distance < halfStep;
}

/** Returns detached ascending stops in schema units for a validated range and current value.
 * Wide ranges use a coarse stride and preserve the endpoints, default and current value.
 */
export function resolveSliderStops(
	range: SliderRange & { readonly default: number },
	value: number
): { stops: number[]; bounded: boolean } {
	const { min, max, step } = range;
	const last = Math.round((max - min) / step);
	const bounded = last > defaults.maxDiscreteSteps;
	const stride = bounded ? Math.ceil(last / defaults.maxDiscreteSteps) : 1;
	const stops = Array.from({ length: Math.floor(last / stride) + 1 }, (_, index) =>
		Math.min(max, min + index * stride * step)
	);
	if (bounded) {
		stops.push(max, range.default, value);
	} else {
		include(range.default);
		include(value);
	}
	return { stops: [...new Set(stops)].sort((a, b) => a - b), bounded };

	function include(candidate: number) {
		if (stops.includes(candidate)) return;
		const index = Math.round((candidate - min) / step);
		const nearest = stops[index];
		if (nearest !== undefined && isStepAlias(range, candidate, nearest)) stops[index] = candidate;
		else stops.push(candidate);
	}
}

/** Returns the adjacent schema step or endpoint for a slider key in schema units.
 * The range and value are already validated. Other keys return the current value.
 */
export function stepSliderValue(range: SliderRange, value: number, key: string): number {
	const { min, max, step } = range;
	if (key === 'Home') return min;
	if (key === 'End') return max;
	const forward = key === 'ArrowRight' || key === 'ArrowUp';
	if (!forward && key !== 'ArrowLeft' && key !== 'ArrowDown') return value;
	const position = (value - min) / step;
	const nearest = Math.round(position);
	const onStep = isStepAlias(range, value, min + nearest * step);
	if (forward) return Math.min(max, min + ((onStep ? nearest : Math.floor(position)) + 1) * step);
	return Math.max(min, min + ((onStep ? nearest : Math.ceil(position)) - 1) * step);
}
