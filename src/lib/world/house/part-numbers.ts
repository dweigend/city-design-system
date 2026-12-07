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

const numericChecks: Readonly<Record<string, (value: unknown, key: string) => number>> = {
	width: readPositiveNumber,
	depth: readPositiveNumber,
	stories: checkStoryCount,
	elevationM: readFiniteNumber,
	insetM: readNonnegativeNumber,
	yaw: readFiniteNumber,
	pitch: readFiniteNumber,
	roll: readFiniteNumber,
	angle: readFiniteNumber,
	stepM: readPositiveNumber,
	reachM: readPositiveNumber,
	dropM: readPositiveNumber,
	radiusM: readNonnegativeNumber,
	story: readStoryIndex,
	depthM: readPositiveNumber,
	widthM: readPositiveNumber,
	heightM: readPositiveNumber,
	rimM: readPositiveNumber,
	thicknessM: readPositiveNumber,
	bandHeightM: readPositiveNumber,
	pitchM: readPositiveNumber,
	bandCount: checkStoryCount,
	sagRatio: readRatio,
	maxSpanM: readPositiveNumber,
	clearanceM: readNonnegativeNumber,
	bayM: readPositiveNumber,
	forceKN: readNonnegativeNumber,
	sizeM: readPositiveNumber
};

export function checkPartNumbers(
	kind: PartKind,
	entries: Record<string, unknown>,
	allowDraw: boolean
) {
	for (const [key, readNumber] of Object.entries(numericChecks))
		checkNumberOption(entries[key], key, readNumber, allowDraw);
	if (kind === 'frame')
		checkNumberOption(entries.offsetM, 'frame offset', readFiniteNumber, allowDraw);
}
