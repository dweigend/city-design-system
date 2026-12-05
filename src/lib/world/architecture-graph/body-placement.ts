import type { Op } from '../../core/dataflow';
import { fitModuleBody, type ModuleBody } from '../../domain/module-body';
import type { StructureSite } from '../architecture-structure';
import type { BodyModelGeometry, BodyModelNode } from './body-model';

type PlacementParams = Extract<BodyModelNode, { op: 'body-placement' }>['params'];
type BodyState = Readonly<{
	bodies: readonly ModuleBody[];
	placed: readonly string[];
}>;

const statePort = { name: 'state', kind: 'body-state' };
const structurePort = { name: 'site', kind: 'structure-site' };

export const bodyStateOp = {
	id: 'body-state' as const,
	version: '1',
	ports: { inputs: ['site'], outputs: ['state'] },
	portSpecs: { inputs: [structurePort], outputs: [statePort] },
	run: ({ bodies }) => ({ ok: true, value: { bodies, placed: [] } })
} satisfies Op<StructureSite, BodyState, undefined>;

export const bodyPlacementOp = {
	id: 'body-placement' as const,
	version: '1',
	ports: { inputs: ['state'], outputs: ['state'] },
	portSpecs: { inputs: [statePort], outputs: [statePort] },
	run(state, params) {
		if (params?.version !== 'body-model/1')
			return {
				ok: false,
				code: 'invalid-parameters',
				message: 'Expected body placement parameters body-model/1'
			};
		const { body, frame, profile, fill, setbackM } = params;
		const source = state.bodies.find(({ id }) => id === body);
		if (!source)
			return { ok: false, code: 'invalid-parameters', message: `Unknown occupied body ${body}` };
		if (state.placed.includes(body))
			return {
				ok: false,
				code: 'invalid-parameters',
				message: `Duplicate placement of body ${body}`
			};
		try {
			const resolved = fitModuleBody(source, { body, frame, profile, fill, setbackM });
			return {
				ok: true,
				value: {
					bodies: state.bodies.map((entry) => (entry === source ? resolved : entry)),
					placed: [...state.placed, body]
				}
			};
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
			return { ok: false, code: 'invalid-parameters', message: error.message };
		}
	}
} satisfies Op<BodyState, BodyState, PlacementParams>;

const bodySlot = 'module';

function readGeometry(bodies: readonly ModuleBody[]): BodyModelGeometry {
	return {
		slots: [bodySlot],
		faces: bodies.flatMap(({ id: body, placement, patches }) =>
			patches.map(({ id: face, inset }) => ({
				id: { body, face },
				source: { body, face },
				parent: body,
				slot: bodySlot,
				role: 'exterior',
				frame: placement?.frame ?? 'world',
				opening: null,
				outerM: inset,
				holesM: []
			}))
		),
		ports: bodies.flatMap(({ ports }) => ports),
		cutPorts: [],
		openings: [],
		datums: [],
		links: []
	};
}

type PublishInput = Readonly<{ site: StructureSite; state: BodyState }>;

function publish({ site, state }: PublishInput) {
	const { bodies } = state;
	const placedSite = { ...site, bodies };
	return {
		structureSite: placedSite,
		connectionSite: placedSite,
		bodies,
		geometry: readGeometry(bodies)
	};
}

export const placedSiteOp = {
	id: 'placed-site' as const,
	version: '1',
	ports: {
		inputs: ['site', 'state'],
		outputs: ['structureSite', 'connectionSite', 'bodies', 'geometry']
	},
	portSpecs: {
		inputs: [structurePort, statePort],
		outputs: [
			{ name: 'structureSite', kind: 'structure-site' },
			{ name: 'connectionSite', kind: 'connection-site' },
			{ name: 'bodies', kind: 'module-bodies' },
			{ name: 'geometry', kind: 'body-geometry' }
		]
	},
	run: (input) => ({ ok: true, value: publish(input) }),
	checkpoint: {
		save: ({ geometry }) => geometry,
		restore: (snapshot, { site, state: { bodies } }) => {
			const placedSite = { ...site, bodies };
			return {
				structureSite: placedSite,
				connectionSite: placedSite,
				bodies,
				geometry: snapshot as BodyModelGeometry
			};
		}
	}
} satisfies Op<PublishInput, ReturnType<typeof publish>, undefined>;
