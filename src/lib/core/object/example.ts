import { createObjectPort, objectPortVersion } from './index';
import { houseExample } from './index';

/** Builds the fixed house through the public object entry. */
export function example() {
	return houseExample();
}

/** One socket on the positive Z face of a specimen, with a square aperture in meters. */
export function portExample() {
	return createObjectPort({
		version: objectPortVersion,
		owner: 'specimen',
		socket: 'top',
		role: 'attachment',
		frame: { origin: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], normal: [0, 0, 1] },
		aperture: [
			[-1, -1],
			[1, -1],
			[1, 1],
			[-1, 1]
		]
	});
}
