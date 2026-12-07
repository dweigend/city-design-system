import { bodyDefaults } from '../../../config/house';
import { dotProduct, type Vec3 } from '../../core/geometry';
import type { ModulePort } from '../../domain/module-body';
import {
	type BodyId,
	type BodyReading,
	type PartStatus,
	type PartTarget,
	type Port,
	type PortSide,
	type Role,
	type SkipReason
} from './contract';
import type { BodyRegistry, PlacedBody } from './body-state';

export type ResolvedTarget = Readonly<{ body: BodyId; placed: PlacedBody; port?: ModulePort }>;
export type HouseTarget = ResolvedTarget | Readonly<{ body: BodyId; reason: SkipReason }>;

export const isResolvedTarget = (target: HouseTarget): target is ResolvedTarget =>
	'placed' in target;

export const oppositeSide: Readonly<Record<PortSide, PortSide>> = {
	north: 'south',
	east: 'west',
	south: 'north',
	west: 'east',
	top: 'bottom',
	bottom: 'top'
};

export function readPortSide(port: Port): PortSide {
	// Validated port syntax has exactly one dot followed by a known side.
	return port.split('.')[1] as PortSide;
}

export function readSideDirection({ pose }: PlacedBody, side: PortSide): Vec3 {
	const { east, north, up } = pose;
	const directions: Record<PortSide, Vec3> = {
		east,
		north,
		top: up,
		west: [-east[0], -east[1], -east[2]],
		south: [-north[0], -north[1], -north[2]],
		bottom: [-up[0], -up[1], -up[2]]
	};
	return directions[side];
}

export function readSidePort(placed: PlacedBody, side: PortSide): ModulePort | undefined {
	const direction = readSideDirection(placed, side);
	const cap = side === 'top' || side === 'bottom';
	const candidates = placed.module.ports.filter(({ frame }) => {
		const alignment = Math.abs(dotProduct(frame.normal, placed.pose.up));
		const horizontal = alignment > 1 - bodyDefaults.bodyCollisionToleranceM;
		return cap === horizontal && dotProduct(frame.normal, direction) > 0;
	});
	return candidates.reduce<ModulePort | undefined>((best, port) => {
		if (!best) return port;
		if (cap)
			return dotProduct(port.frame.origin, direction) > dotProduct(best.frame.origin, direction)
				? port
				: best;
		return dotProduct(port.frame.normal, direction) > dotProduct(best.frame.normal, direction)
			? port
			: best;
	}, undefined);
}

export function resolveBodyTarget(entries: BodyRegistry, address: BodyId | Port): HouseTarget {
	// Both address forms start with a validated body ID.
	const body = address.split('.')[0] as BodyId;
	const entry = entries.get(body);
	if (!entry) return { body, reason: 'missing-target' };
	if (!entry.placed) return { body, reason: 'skipped-target' };
	if (!address.includes('.')) return { body, placed: entry.placed };
	const port = readSidePort(entry.placed, readPortSide(address as Port));
	return port ? { body, placed: entry.placed, port } : { body, reason: 'missing-target' };
}

export function resolveAnyTargets(entries: BodyRegistry, address?: PartTarget): HouseTarget[] {
	if (address?.includes('-')) return [resolveBodyTarget(entries, address as BodyId | Port)];
	return [...entries].flatMap(([body, { role, placed }]): HouseTarget[] => {
		if (address !== undefined && role !== (address as Role)) return [];
		return [placed ? { body, placed } : { body, reason: 'skipped-target' }];
	});
}

export function readBodyStatus(body: BodyId, reason?: SkipReason): BodyReading {
	return reason === undefined ? { body, status: 'applied' } : { body, status: 'skipped', reason };
}

export function readAnyStatus(bodies: readonly BodyReading[]): PartStatus {
	if (bodies.some(({ status }) => status === 'applied')) return { status: 'applied', bodies };
	const first = bodies[0];
	return {
		status: 'skipped',
		bodies,
		reason: first?.status === 'skipped' ? first.reason : 'missing-target'
	};
}

export function readTargetFailure(targets: readonly HouseTarget[]) {
	return targets.find((target) => 'reason' in target)?.reason;
}

export function readAllStatus(targets: readonly HouseTarget[], reason?: SkipReason): PartStatus {
	const seen = new Set<BodyId>();
	const bodies = targets.flatMap((target) => {
		if (seen.has(target.body)) return [];
		seen.add(target.body);
		const failed = readTargetFailure(targets.filter((other) => other.body === target.body));
		return [readBodyStatus(target.body, failed ?? reason)];
	});
	return reason === undefined
		? { status: 'applied', bodies }
		: { status: 'skipped', bodies, reason };
}
