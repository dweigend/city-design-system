import { expect, test } from 'bun:test';
import { scaled } from '../../core/geometry';
import { spatialJoints } from './spatial-joints';
import { spatialSources } from './spatial-source';

test.each(['octet', 'fcc'] as const)(
	'%s only anchors joints on actual storey planes',
	(variant) => {
		const levelHeightM = 3;
		const { pitchLevels } = spatialSources[variant];
		const pitch = levelHeightM * pitchLevels;
		const joints = spatialJoints((point) => scaled(point, pitch), pitchLevels);
		const scope = { id: 'column', rank: 0 };
		const atHeight = (height: number) =>
			joints.intern([0, 0, height / pitch], false, scope, []).onLevel;

		expect([0, 0.75, 1.5, 2.25, 3, 6].map(atHeight)).toEqual([
			true,
			false,
			false,
			false,
			true,
			true
		]);
	}
);
