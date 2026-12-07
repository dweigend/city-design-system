// Additions to the family sheet, counted independently of its inherited rules (#234).
export const ruleAdditions = {
	'th-01': ['Stepped union of adjacent owners'],
	'th-02': ['Offset plinth between independent axes'],
	'th-03': ['Drums stagger over compression piers'],
	'th-04': ['Court strip separates the fold and tower'],
	'th-05': ['Progressive twist above an independent plinth'],
	'th-06': ['Elevated tube between galleries'],
	'th-07': ['Central shaft between observation pods'],
	'th-08': ['Broad high T-head', 'Offset drum tower'],
	'th-09': ['Straight skywalk between level ports'],
	'th-10': ['Capsules exchange on fixed seats'],
	'th-11': ['Arched bay in a stepped cluster'],
	'th-12': ['Pocketed core with an independent air gap'],
	'th-13': ['Cantilever cabins dock into a service spine'],
	'th-14': ['Recessed colonnade under a stepped band', 'Switchback landings at band edges'],
	'th-15': [
		'Collared outer exit aligned with an inner pocket',
		'Widen a loggia from a shared jamb'
	],
	'th-16': ['Blind court above a continuous floor'],
	'th-17': ['Two cantilevered decks on one gantry', 'Rounded observation pod under the upper deck'],
	'th-18': [
		'Folded valley roof',
		'Independent cantilevered pavilion',
		'Equal-pitch grounded portal ribs'
	],
	'th-19': ['Full-depth arch with two registered mouths'],
	'th-20': ['Orthogonal block cantilever', 'Rectangular half-bay step'],
	'th-21': ['One ribbon connects floor, ramp, wall and roof'],
	'th-22': ['Vertical shaft with top and bottom mouths'],
	'th-23': ['Basin section derives from water volume'],
	'th-24': ['Docks around the core at addressed levels', 'Alternating stair around two faces'],
	'th-25': ['Open portal in the bearing frame', 'Suspended room below the projecting head'],
	'th-26': ['Straight exterior climb on a plinth'],
	'th-27': ['Continuous mitres at the folded envelope']
} as const;

export type TestHouseId = keyof typeof ruleAdditions;
