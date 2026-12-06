import type { Op } from '../../core/dataflow';
import type { Part } from '../../core/object';
import { readPortRef, type SinkSolid } from '../../domain/module-body';
import type { StructureSite } from '../architecture-structure';
import { readBodyMaterials } from './body-materials';
import { readAllSupports, readGeometry } from './body-geometry';
import { revalidatePhysicalBearings } from './body-hanger';
import { finalizePrismSinkPorts } from './body-prism-insert';
import { validateAuthoredSupports } from './body-support';
import type { BodyModelGeometry } from './body-model';
import { statePort, structurePort, type BodyState } from './body-state';
import { readPlacementConflict } from './placement-clearance';
import { readShellMaterials } from './shell-state';
import { readSpanFooting } from './span-supports';

const invalid = (message: string) => ({ ok: false as const, code: 'invalid-parameters', message });

type PublicationEvidence = Partial<Pick<BodyModelGeometry, 'cutPorts' | 'physicalBearings'>>;
type PublishInput = Readonly<{ site: StructureSite; state: BodyState }>;

function readAttachments(state: BodyState): SinkSolid[] {
	return [
		...readShellMaterials(state.shells),
		...(state.physicalBearings?.flatMap(({ material }) => material ?? []) ?? []),
		...(state.spans?.flatMap(({ material, supports }) => [
			...material,
			...supports.map((support) => support.material)
		]) ?? []),
		...(state.supports?.map(({ material }) => material) ?? [])
	];
}

function publishSite(
	site: StructureSite,
	state: BodyState,
	attachments: readonly SinkSolid[] = readAttachments(state),
	evidence: PublicationEvidence = state
) {
	const { bodies, supports: authored, spans } = state;
	const { cutPorts, physicalBearings } = evidence;
	const supports = readAllSupports(state);
	const inserted = state.bodies.filter(({ inserted }) => inserted);
	const placementSolids = [
		...(inserted.length ? readBodyMaterials({ ...state, bodies: inserted }) : []),
		...attachments
	];
	const occupiedPorts = [
		...(spans?.flatMap(({ link }) => link.ends) ?? []),
		...supports.flatMap(({ seat, bearing, ground }) =>
			ground ? [readPortRef(seat)] : [readPortRef(seat), readPortRef(bearing)]
		),
		...(physicalBearings?.flatMap(({ seat, bearing }) => [seat, bearing]) ?? [])
	];
	return {
		...site,
		...(placementSolids.length && { placementSolids }),
		bodies,
		...(cutPorts && { cutPorts }),
		...(physicalBearings && { physicalBearings }),
		...(occupiedPorts.length && { occupiedPorts }),
		...(supports.length && {
			spanBearings: supports.map(({ id, seat, bearing, contacts, ground }) => ({
				id,
				contacts,
				...(authored?.some((support) => support.id === id) && { upper: seat.owner }),
				...(ground ? {} : { lower: bearing.owner })
			})),
			spanFootings: supports.filter(({ ground }) => ground).map(readSpanFooting) as readonly Part[]
		})
	};
}

function publish({ site, state }: PublishInput, attachments: readonly SinkSolid[]) {
	const placedSite = publishSite(site, state, attachments);
	return {
		structureSite: placedSite,
		connectionSite: placedSite,
		bodies: state.bodies,
		geometry: readGeometry(state)
	};
}

function resolvePublishedState(state: BodyState) {
	return revalidatePhysicalBearings(finalizePrismSinkPorts(state));
}

export const placedSiteOp = {
	id: 'placed-site' as const,
	version: '7',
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
	run({ site, state }) {
		try {
			const attachments = readAttachments(state);
			const conflict = readPlacementConflict(site, state, attachments);
			if (conflict) return invalid(conflict);
			const final = resolvePublishedState(state);
			validateAuthoredSupports(final);
			return { ok: true, value: publish({ site, state: final }, attachments) };
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
			return invalid(error.message);
		}
	},
	checkpoint: {
		save: ({ geometry }) => geometry,
		restore: (snapshot, { site, state }) => {
			const geometry = snapshot as BodyModelGeometry;
			const final = finalizePrismSinkPorts(state);
			const placedSite = publishSite(site, final, undefined, {
				cutPorts: final.cutPorts && geometry.cutPorts,
				physicalBearings: geometry.physicalBearings
			});
			return {
				structureSite: placedSite,
				connectionSite: placedSite,
				bodies: final.bodies,
				geometry
			};
		}
	}
} satisfies Op<PublishInput, ReturnType<typeof publish>, undefined>;
