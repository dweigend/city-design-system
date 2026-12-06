import { cityPlanVariants, type CityPlanVariant } from '../city-site';
import { readSandboxSave, SandboxDataError } from '../../domain/sandbox-document';

/** Address generator revisions supported by the sandbox save dispatcher. */
export type CityPlanRevision = 'city-plan/1' | 'city-plan/2' | 'city-plan/3';

/** Selects the address generator from the historical world ID tuple. */
export function readSandboxPlanSave(json: string) {
	const { world, version } = readSandboxSave(json);
	let tuple: unknown;
	try {
		tuple = JSON.parse(world.id);
	} catch (cause) {
		throw new SandboxDataError('Invalid city world ID', { cause });
	}
	if (!Array.isArray(tuple)) throw new SandboxDataError('Invalid city world ID');
	const [revision, seed, variant, cellSize, origin, bearing, terrain, selection] = tuple;
	if (revision !== 'city-plan/1' && revision !== 'city-plan/2' && revision !== 'city-plan/3')
		throw new SandboxDataError('Unsupported city plan revision');
	if (
		!Number.isSafeInteger(seed) ||
		seed < 0 ||
		typeof cellSize !== 'number' ||
		!Number.isFinite(cellSize) ||
		cellSize <= 0 ||
		!Array.isArray(origin) ||
		origin.length !== 2 ||
		!origin.every(Number.isFinite) ||
		!Number.isFinite(bearing) ||
		!Array.isArray(terrain) ||
		terrain.length !== 2 ||
		(terrain[0] !== 'valley' && terrain[0] !== 'custom') ||
		(world.seed !== undefined && seed !== world.seed) ||
		!cityPlanVariants.some((candidate) => candidate === variant) ||
		(revision === 'city-plan/1' && variant === 'voronoi') ||
		(revision === 'city-plan/2' && variant !== 'voronoi') ||
		(revision === 'city-plan/3' && world.planScope === undefined)
	)
		throw new SandboxDataError('Ambiguous city plan metadata');
	let dimensioned:
		{ sizeM: number; height?: number; complexity?: number; programmed: boolean } | undefined;
	if (revision === 'city-plan/3') {
		if (
			!Array.isArray(selection) ||
			selection.length !== 2 ||
			selection[0] !== 'dimensioned' ||
			!Number.isFinite(selection[1]) ||
			selection[1] <= 0
		)
			throw new SandboxDataError('Invalid dimensioned city selection');
		let scope: unknown;
		try {
			scope = JSON.parse(world.planScope!);
		} catch (cause) {
			throw new SandboxDataError('Invalid dimensioned plan scope', { cause });
		}
		if (
			!Array.isArray(scope) ||
			scope[0] !== revision ||
			scope[2] !== seed ||
			(scope[7] !== null && !Array.isArray(scope[7]))
		)
			throw new SandboxDataError('Invalid dimensioned plan scope');
		const profile: { height?: number; complexity?: number } = {};
		for (const item of scope[7] ?? []) {
			if (
				!Array.isArray(item) ||
				(item[0] !== 'height' && item[0] !== 'complexity') ||
				!Number.isFinite(item[1]) ||
				Object.hasOwn(profile, item[0])
			)
				throw new SandboxDataError('Invalid dimensioned plan profile');
			profile[item[0] as keyof typeof profile] = item[1];
		}
		dimensioned = { sizeM: selection[1], ...profile, programmed: tuple.length > 8 };
	}
	return {
		revision: revision as CityPlanRevision,
		variant: variant as CityPlanVariant,
		seed: seed as number,
		world,
		version,
		dimensioned
	};
}

type SaveWorld = ReturnType<typeof readSandboxPlanSave>['world'];
type RestorableWorld = { world: SaveWorld; restore: (json: string) => unknown };

/** Constructs and replays the selected generator in isolation. Publish the result after it returns. */
export function readDispatchedSandbox<Snapshot extends RestorableWorld>(
	json: string,
	construct: (save: ReturnType<typeof readSandboxPlanSave>) => Snapshot
): { snapshot: Snapshot; document: ReturnType<Snapshot['restore']> } {
	const save = readSandboxPlanSave(json);
	const snapshot = construct(save);
	// The frozen pre-sculpture /3 save uses the same addressed geometry. Its fingerprint
	// predates the current topology hash, as verified by the historical geometry fixture.
	const historicalTopology =
		save.version === 'sandbox/3' &&
		save.revision === 'city-plan/1' &&
		save.world.topologyRevision === '2992ab70a4f9fad2' &&
		snapshot.world.topologyRevision === 'baa92bce668dc708';
	if (
		snapshot.world.id !== save.world.id ||
		(save.world.planScope !== undefined && snapshot.world.planScope !== save.world.planScope) ||
		(!historicalTopology && snapshot.world.topologyRevision !== save.world.topologyRevision) ||
		snapshot.world.terrainRevision !== save.world.terrainRevision
	)
		throw new SandboxDataError('This document belongs to a different world snapshot');
	return { snapshot, document: snapshot.restore(json) as ReturnType<Snapshot['restore']> };
}
