import { partKinds, houseRoles, skipReasons } from './index';

/** Lists the vocabulary a house is written in: kinds with their stage and types, roles, skip reasons. */
export function example() {
	const kinds = partKinds.map(({ kind, stage, types }) => ({ kind, stage, types: [...types] }));
	return { kinds, roles: [...houseRoles], skipReasons: [...skipReasons] };
}
