import { externalStair } from '../../../config/architecture-growth';
import { defaults } from '../../../config/module-connection';
import {
	displacement,
	dotProduct,
	readVertexMean,
	scaled,
	sum,
	type Vec3
} from '../../core/geometry';
import { required } from '../../core/invariant';
import {
	moduleInsetM,
	readPortIndex,
	readPortKey,
	type ModulePort
} from '../../domain/module-body';
import type { buildTestHouse, buildThreeScale } from '../architecture-studies';
import type { AcceptanceInput, WalkablePort } from './types';

export type TectonicEvidenceRun =
	ReturnType<typeof buildTestHouse> | ReturnType<typeof buildThreeScale>;

type Link = AcceptanceInput['geometry']['links'][number];
type Stair = NonNullable<TectonicEvidenceRun['stair']>;
type Stop = Stair['stops'][number];

const half = /* Exact arithmetic: midpoint factor. */ 0.5;
const levelOf = (run: TectonicEvidenceRun, { role: { cell } }: ModulePort) =>
	required(run.site.space.cell(cell ?? ''), 'landing address').level;

function spanTargets(run: TectonicEvidenceRun, link: Link) {
	const { id, ends, endPorts } = link;
	const { datumZ, levelHeightM } = run.addressSpace.sizing;
	return ends.map((port, index) => {
		const opening = required(
			run.geometry.openings.find(
				({ host, group }) => group === id && host.body === port.module && host.face === port.socket
			),
			'span landing opening'
		);
		const level = levelOf(run, required(endPorts?.[index], 'original span aperture'));
		return {
			link: id,
			door: opening.id,
			port,
			level,
			elevationM:
				datumZ + (level + half) * levelHeightM - moduleInsetM * half - defaults.spanLandingLiftM
		};
	});
}

const planGap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function findStation(route: readonly Vec3[], station: Vec3, after: number) {
	let best = after + 1;
	for (let i = best + 1; i < route.length; i++) {
		if (planGap(station, route[i]) < planGap(station, route[best]) - externalStair.stairToleranceM)
			best = i;
	}
	return best;
}

function stairStop(
	run: TectonicEvidenceRun,
	stop: Stop,
	port: ModulePort,
	widthM: number,
	after: number
) {
	const body = required(
		run.bodies.find(({ id }) => id === stop.module),
		stop.module
	);
	const patch = required(
		body.patches.find(({ id }) => id === stop.socket),
		stop.socket
	);
	const boundaryM = body.placement ? patch.inset : patch.loop;
	const { origin, normal } = port.frame;
	const edge = stop.at ?? 'floor';
	const face = [...readVertexMean(boundaryM), origin[2]] as const;
	const faceOffset = dotProduct(displacement(origin, face), normal);
	const gap = faceOffset + externalStair.stairFacadeGapM + widthM * half;
	const station = sum(origin, scaled(normal, gap));
	const route = required(run.route, 'external stair route');
	const mark = findStation(route, station, after);
	const point = required(route[mark], 'ordered stair landing');
	// The centreline is outside the facade. Translate its measured contact into the port plane.
	const contact = sum(point, scaled(normal, -gap));
	const level = levelOf(run, port) + Number(edge === 'top');
	const { datumZ, levelHeightM } = run.addressSpace.sizing;
	const target: WalkablePort = { port: stop, target: { threshold: { edge, boundaryM } } };
	const targetPosition = [origin[0], origin[1]] as const;
	return {
		mark,
		port: stop,
		contact,
		level,
		target,
		targetPosition,
		elevationM: datumZ + level * levelHeightM
	};
}

function externalTargets(run: TectonicEvidenceRun) {
	const stair = run.stair;
	if (!stair) return { links: [], stops: [], pairs: [] };
	const ports = readPortIndex(run.bodies);
	const width = stair.widthM ?? externalStair.externalStairWidthM;
	const authored =
		stair.figure === 'straight'
			? [stair.stops[0], stair.stops[stair.stops.length - 1]]
			: stair.stops;
	let previous = -1;
	const stops = authored.map((stop) => {
		const next = stairStop(
			run,
			stop,
			required(ports.get(readPortKey(stop)), 'stair port'),
			width,
			previous
		);
		previous = next.mark;
		return next;
	});
	const pairs = stops.slice(1).map((next, index) => ({
		link: `${stair.id}/flight/${index}`,
		from: stops[index],
		to: next
	}));
	const links = pairs.map(({ link, from, to }): Link => ({
		id: link,
		role: 'stair',
		ends: [from.port, to.port],
		contactsM: [from.contact, to.contact]
	}));
	return { links, stops, pairs };
}

export function readTectonicLandings(run: TectonicEvidenceRun) {
	const { geometry } = run;
	const landings = geometry.links
		.filter(({ role }) => role !== 'support')
		.flatMap((link) => spanTargets(run, link));
	const external = externalTargets(run);
	const expected = [...landings, ...external.stops];
	const contacts = [...geometry.links, ...external.links];
	const landingLinks = [
		...landings.map(({ link, port, level }) => ({ link, port, level })),
		...external.pairs.flatMap(({ link, from, to }) =>
			[from, to].map(({ port, level }) => ({ link, port, level }))
		)
	];
	const stairs = external.pairs.map(({ link, from, to }) => ({
		link,
		port: to.port,
		ground: [...from.targetPosition, from.elevationM] as Vec3,
		landing: [...to.targetPosition, to.elevationM] as Vec3
	}));
	return {
		geometry: {
			...geometry,
			links: contacts,
			datums: [
				...geometry.datums,
				...landings.map(({ link, port, level }) => {
					const actual = required(
						contacts.find(({ id }) => id === link),
						link
					);
					const end = actual.ends.findIndex((end) => readPortKey(end) === readPortKey(port));
					return { body: port.module, level, elevationM: actual.contactsM[end][2] };
				})
			]
		},
		storeysM: Object.fromEntries(expected.map(({ level, elevationM }) => [level, elevationM])),
		landings,
		landingLinks,
		walkablePorts: [
			...landings.map(({ port, door }) => ({ port, target: { door } })),
			...external.stops.map(({ target }) => target)
		],
		stairs
	};
}
