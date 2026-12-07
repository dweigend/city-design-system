import {
	crossProduct,
	displacement,
	dotProduct,
	scaled,
	sum,
	unitVector,
	type Vec3
} from '../../core/geometry';
import { moveObjectPort, type PortFrame } from '../../core/object';
import { readLoopCenter } from '../address-space';
import { readFacing, type BodyPatch, type ModuleBody } from './body';
import { readPrismEnvelope } from './prism-cut';
import { cutGridM } from './prism-material';

const reverse = /* Exact arithmetic: negates a vector. */ -1;
const up: Vec3 = /* Exact arithmetic: vertical world direction. */ [0, 0, 1];
const axes = /* Exact arithmetic: unit coordinate axes. */ [
	[1, 0, 0],
	[0, 1, 0],
	[0, 0, 1]
] as const;

export function faceBasis({ normal, inset }: BodyPatch, sign: number): PortFrame {
	const z = scaled(normal, sign);
	const projection = displacement(scaled(z, dotProduct(z, up)), up);
	const vertical =
		Math.hypot(...projection) > cutGridM
			? unitVector(projection)
			: unitVector(displacement(inset[0], inset[1]));
	return { origin: readLoopCenter(inset), u: crossProduct(vertical, z), v: vertical, normal: z };
}

export function posePrismGuest(
	guest: ModuleBody,
	leading: BodyPatch,
	entry: BodyPatch,
	depth: number
) {
	const source = faceBasis(
		leading,
		/* Exact arithmetic: leading cap keeps its outward normal. */ 1
	);
	const target = faceBasis(entry, reverse);
	const axis = target.normal;
	const moveDirection = (vector: Vec3) =>
		sum(
			scaled(target.u, dotProduct(source.u, vector)),
			sum(
				scaled(target.v, dotProduct(source.v, vector)),
				scaled(axis, dotProduct(source.normal, vector))
			)
		);
	const origin = sum(
		sum(target.origin, scaled(axis, depth)),
		scaled(moveDirection(source.origin), reverse)
	);
	const point = (p: Vec3) => sum(origin, moveDirection(p));
	const [u, v, normal] = axes.map(moveDirection);
	const transform = { origin, u, v, normal };
	const envelope = readPrismEnvelope(guest).map((ring) => ring.map(point));
	const patches = guest.patches.map((patch): BodyPatch => ({
		...patch,
		normal: moveDirection(patch.normal),
		inset: patch.inset.map(point),
		...(patch.trianglesM && {
			trianglesM: patch.trianglesM.map(([a, b, c]) => [point(a), point(b), point(c)])
		})
	}));
	const ports = guest.ports.map((original) => {
		const port = moveObjectPort(original, transform);
		return { ...port, role: { ...port.role, facing: readFacing(port.frame.normal) } };
	});
	return {
		axis,
		body: {
			...guest,
			patches,
			ports,
			inserted: true as const,
			physical: { ...guest.physical, envelope, pieces: [envelope] }
		}
	};
}
