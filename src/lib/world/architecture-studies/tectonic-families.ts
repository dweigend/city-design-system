export const familyRules = {
	merge: {
		constants: ['square carrier', 'hard cell union'],
		free: ['storeys'],
		principle: 'FORM-12'
	},
	polar: {
		constants: ['separate local frames', 'explicit bearings'],
		free: ['bay width', 'storey height'],
		principle: 'GRID-10'
	},
	scaffold: {
		constants: ['persistent load path', 'replaceable occupied unit'],
		free: ['bay width', 'storey height'],
		principle: 'FORM-13'
	},
	nesting: {
		constants: ['registered plate thickness', 'positive host edge margin'],
		free: ['guest width', 'storey height'],
		principle: 'FORM-15'
	},
	carved: {
		constants: ['registered opening families', 'retained wall web'],
		free: ['envelope width'],
		principle: 'FORM-15'
	},
	folded: {
		constants: ['shared section edges', 'constant plate thickness'],
		free: ['roof pitch', 'plate width'],
		principle: 'FORM-16'
	},
	attached: {
		constants: ['named seats', 'structural receiver'],
		free: ['supported reach'],
		principle: 'FORM-13'
	},
	banded: {
		constants: ['addressed storey datums', 'matched landing ports'],
		free: ['storey height'],
		principle: 'FORM-12'
	},
	infrastructure: {
		constants: ['live declared water ports', 'passport storage depth'],
		free: ['water capacity', 'storey height'],
		principle: 'FORM-15'
	}
} as const;

export type Family = keyof typeof familyRules;

for (const rule of Object.values(familyRules)) {
	Object.freeze(rule.constants);
	Object.freeze(rule.free);
	Object.freeze(rule);
}
Object.freeze(familyRules);
