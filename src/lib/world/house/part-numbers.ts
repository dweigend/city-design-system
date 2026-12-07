import { createBlockInputs, type ParameterSchema } from '../../core/params';
import type { PartKind } from './contract';
import { readCount, readFiniteNumber, readPositiveNumber } from './document-fields';

function checkNumberOption(
	value: unknown,
	key: string,
	readNumber: (value: unknown, label: string) => number,
	allowDraw: boolean
): void {
	if (value === undefined || (allowDraw && typeof value === 'function')) return;
	readNumber(value, key);
}

const checkStoryCount = (value: unknown, key: string) =>
	readCount(value, key, /* Exact arithmetic: stories count from one. */ 1);

function readNonnegativeNumber(value: unknown, key: string): number {
	const number = readFiniteNumber(value, key);
	if (number < 0) throw new RangeError(`Expected ${key} to be nonnegative`);
	return number;
}

function readStoryIndex(value: unknown, key: string) {
	const number = readFiniteNumber(value, key);
	if (!Number.isSafeInteger(number)) throw new RangeError(`Expected ${key} to be an integer`);
	return number;
}

function readRatio(value: unknown, key: string) {
	const ratio = readNonnegativeNumber(value, key);
	if (ratio > 1) throw new RangeError(`Expected ${key} to be at most one`);
	return ratio;
}

const inputs = createBlockInputs();
const meters = inputs.width;
const distance = { ...meters, min: meters.step };
const signedMeters = { ...meters, min: -meters.max };
const nonnegativeMeters = { ...meters, min: 0 };
const count = { ...meters, unit: '', min: 1, step: 1 };
const turnRad = Math.ceil(Math.PI);
const radians = { ...inputs.complexity, unit: 'rad', min: -turnRad, max: turnRad };

const dimensions = [readPositiveNumber, distance] as const;
const signedDistance = [readFiniteNumber, signedMeters] as const;
const nonnegativeDistance = [readNonnegativeNumber, nonnegativeMeters] as const;
const angle = [readFiniteNumber, radians] as const;
const positiveCount = [checkStoryCount, count] as const;

const numericOptions = {
	width: dimensions,
	depth: dimensions,
	stories: positiveCount,
	elevationM: signedDistance,
	insetM: nonnegativeDistance,
	yaw: angle,
	pitch: angle,
	roll: angle,
	angle,
	stepM: dimensions,
	reachM: dimensions,
	dropM: dimensions,
	radiusM: nonnegativeDistance,
	story: [readStoryIndex, { ...count, min: -count.max }],
	depthM: dimensions,
	widthM: dimensions,
	heightM: dimensions,
	rimM: dimensions,
	thicknessM: dimensions,
	bandHeightM: dimensions,
	pitchM: dimensions,
	bandCount: positiveCount,
	sagRatio: [readRatio, inputs.complexity],
	maxSpanM: dimensions,
	clearanceM: nonnegativeDistance,
	bayM: dimensions,
	forceKN: [readNonnegativeNumber, { ...nonnegativeMeters, unit: 'kN' }],
	sizeM: dimensions
} as const;

/** Metric and unitless editor ranges for the authored scalar options checked by the engine. */
export const partNumberFields: Readonly<Record<string, ParameterSchema[string]>> = Object.freeze({
	...Object.fromEntries(Object.entries(numericOptions).map(([key, [, field]]) => [key, field])),
	offsetM: signedMeters
});

export function checkPartNumbers(
	kind: PartKind,
	entries: Record<string, unknown>,
	allowDraw: boolean
) {
	for (const [key, [readNumber]] of Object.entries(numericOptions))
		checkNumberOption(entries[key], key, readNumber, allowDraw);
	if (kind === 'frame')
		checkNumberOption(entries.offsetM, 'frame offset', readFiniteNumber, allowDraw);
}
