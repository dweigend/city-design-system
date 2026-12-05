import { defineSettings } from '../setting';

export const frameSettings = defineSettings({
	frameYawLimitDeg: {
		value: 30,
		unit: 'deg',
		meaning: 'Maximum absolute yaw of a frame in the inspector',
		principle: 'GRID-10',
		rationale:
			'Makes neighboring axes distinct while allowing their face ports to look across a gap.'
	},
	frameYawStepDeg: {
		value: 1,
		unit: 'deg',
		meaning: 'Inspector yaw increment',
		rationale: 'Gives precise control near alignment.'
	},
	frameOffsetLimitM: {
		value: 2,
		unit: 'm',
		meaning: 'Maximum absolute XY frame offset in the inspector',
		principle: 'GRID-10',
		rationale: 'Allows a readable step across a bay without moving through a full address cell.'
	},
	frameOffsetStepM: {
		value: 0.1,
		unit: 'm',
		meaning: 'Inspector offset increment',
		rationale: 'Allows offsets finer than a facade bay.'
	}
});
