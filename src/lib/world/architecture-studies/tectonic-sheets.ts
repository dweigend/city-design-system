import { familyRules, type Family } from './tectonic-families';
import { ruleAdditions, type TestHouseId } from './tectonic-growth';

const facts = {
	'th-01': [
		'merge',
		'Adjacent module stacks consolidate into a stepped house',
		'One owner and a hard re-entrant step'
	],
	'th-02': [
		'polar',
		'Offset compact prisms interleave a low plinth and taller masses',
		'Tectonic contrast across independent axes'
	],
	'th-03': [
		'scaffold',
		'Staggered drums and cabins stand above piers',
		'Rounded units and visible compression members'
	],
	'th-04': [
		'folded',
		'A miniature wrapped house shares its court with an offset tower',
		'Folded enclosure and a clear side strip'
	],
	'th-05': [
		'polar',
		'Twisted prism tower rises behind its observation plinth',
		'Progressive yaw and an independent crown axis'
	],
	'th-06': [
		'banded',
		'Exoskeleton halls connect above grade',
		'Paired supports and a fitted elevated tube'
	],
	'th-07': [
		'scaffold',
		'Observatory pods stand above shafts in a grouped silhouette',
		'Rounded crowns and narrow vertical supports'
	],
	'th-08': [
		'attached',
		'An offset cluster combines a drum and a broad projecting head',
		'Named moment path into the primary pier'
	],
	'th-09': [
		'banded',
		'Skeletal towers share a skywalk between level ports',
		'Long straight deck across open space'
	],
	'th-10': [
		'scaffold',
		'Permanent capsule scaffold supports independently replaceable units',
		'Pod replacement leaves pier and socket identities intact'
	],
	'th-11': [
		'carved',
		'Stacked unit cubes expose an arched open bay',
		'Calibrated arch in a stepped cluster'
	],
	'th-12': [
		'nesting',
		'A compact core occupies a larger shell with a clear air gap',
		'Independent outer frame and pocketed guest'
	],
	'th-13': [
		'scaffold',
		'Service spine carries plug-in cabins through fixed interfaces',
		'Explicit compression and moment paths'
	],
	'th-14': [
		'banded',
		'Recessed colonnade, middle band and stepped upper body',
		'Zigzag landing sequence on the band'
	],
	'th-15': [
		'nesting',
		'Inner house and outer house occupy the same enclosure with inhabited clearance',
		'One coordinated core pocket, penetrating room and collared shell exit'
	],
	'th-16': [
		'carved',
		'Sectioned hall retains web around its theatre cavity',
		'Blind court with a continuous floor'
	],
	'th-17': [
		'attached',
		'Gantry pier carries a cantilevered observation deck and suspended pod',
		'Explicit moment and tension paths'
	],
	'th-18': [
		'carved',
		'Hall, tower, pavilion and canopy follow independent load paths',
		'Roof folds, tower apertures and calibrated studio recess'
	],
	'th-19': [
		'carved',
		'Solid enclosure is opened by a full-depth arch',
		'Both arch mouths remain addressable'
	],
	'th-20': [
		'attached',
		'Orthogonal pier carries a projecting block and stands beside a stepped mass',
		'Direct load transfer at the block’s seat'
	],
	'th-21': [
		'folded',
		'One inhabited ribbon rises from ground into roof',
		'Continuous floor, ramp, wall and roof'
	],
	'th-22': [
		'carved',
		'Grid mass leaves an open vertical shaft through its centre',
		'Registered top and bottom shaft mouths'
	],
	'th-23': [
		'infrastructure',
		'A roof module retains runoff in a passport-sized basin',
		'Storage and pipe service derive from the same passport'
	],
	'th-24': [
		'banded',
		'Vertical spindle carries docked terraces and a wrapping stair',
		'Level-addressed docks with alternating side landings'
	],
	'th-25': [
		'attached',
		'A pod hangs below the cantilevered head of an open frame',
		'Tension seat supported by a moment path into the primary pier'
	],
	'th-26': [
		'banded',
		'Three close bodies share a straight exterior climb',
		'Solid stair plinth and matching side landing ports'
	],
	'th-27': [
		'folded',
		'One folded envelope wraps wall and roof as one plate',
		'Connected mitres and consistent wall thickness'
	]
} as const satisfies Record<TestHouseId, readonly [Family, string, string]>;

export type { TestHouseId } from './tectonic-growth';
export const testHouseIds = Object.freeze(Object.keys(facts) as TestHouseId[]);

export const testHouseSheets = Object.freeze(
	Object.fromEntries(
		testHouseIds.map((id) => {
			const [family, houseFacts, signature] = facts[id];
			const newRules = Object.freeze([...ruleAdditions[id]]);
			return [
				id,
				Object.freeze({
					id,
					family,
					houseFacts,
					signature,
					rules: familyRules[family],
					newRules,
					newRulesAdded: newRules.length
				})
			];
		})
	) as Record<
		TestHouseId,
		Readonly<{
			id: TestHouseId;
			family: Family;
			houseFacts: string;
			signature: string;
			newRules: readonly string[];
			newRulesAdded: number;
			rules: (typeof familyRules)[Family];
		}>
	>
);
