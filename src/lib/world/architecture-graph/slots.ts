/** Ordered material slots shared by architecture geometry and scene projections. */
export const architectureSlots = Object.freeze([
	'module',
	'guest',
	'pocket',
	'reveal',
	'glazing',
	'shell',
	'coping',
	'collar',
	'carrier',
	'span',
	'support',
	'gangway',
	'port',
	'plinth',
	'foundation',
	'basement',
	'root',
	'stratum-upper',
	'stratum-lower',
	'tunnel'
] as const);

/** One material slot on architecture geometry. */
export type ArchitectureSlot = (typeof architectureSlots)[number];

/** Interactive and diagnostic tags that can override a part's surface. */
export type ArchitecturePartState = 'selected' | 'unsupported' | 'rejected' | 'ghost';
