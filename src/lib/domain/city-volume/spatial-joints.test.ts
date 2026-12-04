import { expect, test } from 'bun:test';
import { spatialLatticeConfig } from '../../../config/spatial-lattice';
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

test('joint lookup chooses the first matching neighbor in bucket order', () => {
	const joints = spatialJoints((point) => point, 1);
	const scope = { id: 'column', rank: 0 };
	const step = spatialLatticeConfig.intersectionTolerance * 0.75;
	const right = joints.intern([step, 0, 0], false, scope, []);
	const left = joints.intern([-step, 0, 0], false, scope, []);
	const center = joints.intern([0, 0, 0], true, scope, []);

	expect(center.id).toBe(left.id);
	expect(center.position).toBe(left.position);
	expect(center.groundContact).toBe(true);
	expect([...joints.nodes.values()]).toEqual([right, center]);
	expect(joints.intern([0, 0, 0], false, { id: 'other', rank: 0 }, []).id).not.toBe(left.id);
});
