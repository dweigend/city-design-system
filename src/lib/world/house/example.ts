import { partKinds, houseRoles, skipReasons } from './index';

/** Lists the vocabulary a house is written in: kinds with their phase and types, roles, skip reasons. */
export function example() {
	const kinds = partKinds.map(({ kind, phase, types }) => ({ kind, phase, types: [...types] }));
	return { kinds, roles: [...houseRoles], skipReasons: [...skipReasons] };
}
