import { required } from '../../core/invariant';
import { readLoopCenter } from '../../domain/address-space';
import {
	bodyPlacementDefaults,
	readPortRef,
	worldBodyFrame,
	type BodyInsertParameters
} from '../../domain/module-body';
import { addressSpaceOp, createArchitecturePipelineDoc, createOccupiedSite } from './index';
import { addressSpace, plan } from './example';

export function readInsertFixture(anchorLevel = 0) {
	const holding = {
		...plan,
		parcelsByPlanCell: new Map(plan.grid.cells.map(({ id }) => [id, ['fixture']]))
	};
	const addressed = addressSpaceOp.run(holding, addressSpace);
	if (!addressed.ok) throw new Error(addressed.message);
	const occupancy = new Map(
		addressed.value.space.cells.flatMap<readonly [string, string]>(({ id, level, faces }) => {
			const [x, y] = readLoopCenter(faces.flatMap(({ loop }) => loop));
			if (x === -2.5 && Math.abs(y) === 2.5) return [[id, 'host']] as const;
			if (x === 7.5 && y === 7.5 && level === 0) return [[id, 'guest']] as const;
			if (x === 7.5 && y === -7.5 && level === 0) return [[id, 'peer']] as const;
			return [];
		})
	);
	const { structureSite } = createOccupiedSite({ site: addressed.value, occupancy });
	const body = (id: string) =>
		required(
			structureSite.bodies.find((entry) => entry.id === id),
			id
		);
	const port = required(
		body('host').ports.find(
			({ frame, role }) =>
				frame.normal[0] === 1 && addressed.value.space.cell(role.cell ?? '')?.level === anchorLevel
		),
		'host east socket'
	);
	const other = required(body('peer').ports[0], 'peer socket');
	const insert = {
		guest: 'guest',
		hosts: [{ body: port.owner, face: port.socket }],
		mode: 'sink',
		depthM: 0.65,
		clearanceM: 0
	} satisfies BodyInsertParameters;
	const options = {
		inputs: {
			plan: { value: holding, revision: 'plan' },
			occupancy: { value: occupancy, revision: 'occupancy' },
			placed: { value: [], revision: 'placed' }
		}
	};
	const shellFrame = {
		frame: 'shell-frame',
		parent: 'world',
		pivotM: worldBodyFrame.originM,
		offsetM: worldBodyFrame.originM,
		yawRad: 0
	};
	const shell = {
		body: 'shell',
		core: ['host'] as const,
		frame: shellFrame.frame,
		offsetM: 0.9,
		thicknessM: 0.12,
		facets: 4,
		rimM: 1.5
	};
	const makeDoc = (bodyInserts: readonly BodyInsertParameters[], hasShell = false) =>
		createArchitecturePipelineDoc({
			addressSpace,
			suggestions: false,
			system: 'stack',
			bodyPlacements: [
				{ ...bodyPlacementDefaults, body: 'host' },
				{
					...bodyPlacementDefaults,
					body: 'guest',
					...(hasShell && { fill: [1, 0.6, 0.5] as const })
				}
			],
			bodyInserts,
			...(hasShell && { bodyFrames: [shellFrame], bodyShells: [shell] })
		});
	return {
		makeDoc,
		options,
		insert,
		structureSite,
		ends: [readPortRef(port), readPortRef(other)] as const
	};
}
