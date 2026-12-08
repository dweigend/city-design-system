/** Module: Records reversible, world-scoped edits to addressed asset placements. */
import { defaults } from '../../../config/sandbox-document';
import type { HostAddress, Placement } from '../../core/asset-registry';
import { readWorldReference, type ReferenceResolution } from '../../core/ref';
import {
	edit,
	replace,
	placement,
	readPlacementId,
	readHostReference,
	readParams,
	record,
	replayEdit,
	savedEdit,
	hasSamePlacement,
	hasSamePlacementStructure,
	type FinishOverride,
	type PlacementOverrides,
	type StockEdit,
	SandboxDataError,
	worldIdentity,
	type PlacementChange,
	type SandboxEdit,
	type SandboxPlacement,
	type WorldIdentity
} from './records';

export {
	/** A malformed edit, placement, or document cannot enter the sandbox state. */
	SandboxDataError,
	/** Before and after records for one placement ID, with absence for creation or removal. */
	type PlacementChange,
	/** A reversible place, remove, or replace operation on a sandbox placement. */
	type SandboxEdit,
	/** A rebuildable placement with its stable slot ID, scoped host, and registry revision. */
	type SandboxPlacement,
	/** World ID, optional plan scope and seed, and the snapshot revisions for saved edits. */
	type WorldIdentity,
	/** Semantic material on a world-scoped house part. */
	type FinishOverride,
	/** Optional sparse column heights and part finishes on a house placement. */
	type PlacementOverrides,
	/** A place edit used to seed the generated baseline. */
	type StockEdit,
	/** Compares the occupancy inputs for two records of one placement. */
	hasSamePlacementStructure
};

/** The requested address already hosts its single placement. */
export class OccupiedHostError extends Error {
	override name = 'OccupiedHostError';
}

/** The requested placement is absent in the current transaction. */
export class MissingPlacementError extends Error {
	override name = 'MissingPlacementError';
}

type Transaction = Readonly<{ edits: readonly SandboxEdit[]; changes: readonly PlacementChange[] }>;
type Prepare = (changes: readonly PlacementChange[]) => void;
type ResolveParams = (
	assetId: string,
	host: HostAddress,
	params: Placement['params']
) => Placement['params'];
type ValidatePlacement = (placement: SandboxPlacement, checkCells: boolean) => void;
type UpgradeFinishes = (placement: SandboxPlacement) => Readonly<{
	finishes: readonly FinishOverride[];
	inherited?: readonly FinishOverride[];
}>;
type SaveUpgrade = Readonly<{ assetId?: (id: string) => string; finishes?: UpgradeFinishes }>;
type FinishReplay = Readonly<{
	upgrade: UpgradeFinishes;
	active: Map<string, readonly FinishOverride[]>;
	stock: Map<string, readonly FinishOverride[]>;
}>;
const format = 'sandbox/5';
const stockFormat = 'sandbox/4';
const firstScopedFormat = 'sandbox/3';
const noChanges: readonly PlacementChange[] = Object.freeze([]);

/** Maximum UTF-8 byte size accepted when serializing or restoring a sandbox save. */
export const maxRestoreBytes = defaults.maxRestoreBytes;

export {
	/** Scopes a local host to its world, encoding ground positions as integer lattice coordinates. */
	readHostReference,
	/** Returns the stable ID for the single placement slot at an address in one world. */
	readPlacementId
};

/** A well-formed address cannot host a placement in the current snapshot. */
export class UnavailableHostError extends Error {
	override name = 'UnavailableHostError';
}

/** A prior format used incompatible slot and movement IDs. */
export class UnsupportedSandboxVersionError extends SandboxDataError {
	override name = 'UnsupportedSandboxVersionError';
}

/** Creates an editable document with optional generated stock. Each exact host has one slot.
 * A caller may prepare the derived state from the change list before the transaction takes effect.
 * The optional resolver validates and canonicalizes every staged placement and replacement.
 * Callbacks can read the document. A nested write throws SandboxDataError.
 * If preparation throws, the document and its history retain their prior state. */
export function createSandboxDocument(
	identity: WorldIdentity,
	resolveParams?: ResolveParams,
	options: Readonly<{ stock?: readonly StockEdit[]; validate?: ValidatePlacement }> = {}
) {
	return createDocument(identity, resolveParams, options);
}

function createDocument(
	identity: WorldIdentity,
	resolveParams: ResolveParams | undefined,
	{
		stock = [],
		validate
	}: Readonly<{ stock?: readonly StockEdit[]; validate?: ValidatePlacement }>,
	replaying?: () => boolean,
	readFinishReplay?: () => FinishReplay | undefined
) {
	const world = worldIdentity(identity);
	const placements = new Map<string, SandboxPlacement>();
	const baseline = new Map<string, SandboxPlacement>();
	const stockEdits: StockEdit[] = [];
	const history: Transaction[] = [];
	const orphans = new WeakSet<SandboxPlacement>();
	const available = (record: SandboxPlacement | undefined) =>
		record && !orphans.has(record) ? record : undefined;
	let position = 0;
	let orphanCount = 0;
	let projection: Prepare | undefined;
	let writing = false;

	function write<T>(operation: () => T): T {
		if (writing) throw new SandboxDataError('Sandbox document write already in progress');
		writing = true;
		try {
			return operation();
		} finally {
			writing = false;
		}
	}

	function publish(changes: readonly PlacementChange[], prepare?: Prepare) {
		if (projection && prepare)
			throw new SandboxDataError('This document already owns a projection');
		const project = projection ?? prepare;
		if (project) {
			const visible = changes.flatMap((change) => {
				const { id, before, after } = change;
				const prior = available(before);
				const next = available(after);
				if (prior === next) return [];
				return [
					before === prior && after === next
						? change
						: Object.freeze({ id, before: prior, after: next })
				];
			});
			project(Object.freeze(visible));
		}
		for (const { id, before, after } of changes) {
			orphanCount +=
				Number(after !== undefined && orphans.has(after)) -
				Number(before !== undefined && orphans.has(before));
			if (after) placements.set(id, after);
			else placements.delete(id);
		}
		return changes;
	}

	function preparePlacement(assetId: string, host: HostAddress, params: Placement['params']) {
		try {
			return { params: resolveParams ? readParams(resolveParams(assetId, host, params)) : params };
		} catch (error) {
			if (!replaying?.() || !(error instanceof UnavailableHostError)) throw error;
			return { params, orphan: true };
		}
	}

	function unchanged(
		id: string,
		before: SandboxPlacement | undefined,
		after: SandboxPlacement | undefined
	) {
		if (before === after) return true;
		if (!before || !after) return false;
		const stockRecord = baseline.get(id);
		return (
			(before === stockRecord) === (after === stockRecord) &&
			orphans.has(before) === orphans.has(after) &&
			hasSamePlacement(before, after)
		);
	}

	function upgradeOverrides<T extends StockEdit | Extract<SandboxEdit, { kind: 'replace' }>>(
		operation: T,
		after: SandboxPlacement,
		structural = false
	): T {
		const replay = readFinishReplay?.();
		if (!replay) return operation;
		const { id } = after;
		const explicit = operation.kind === 'place' || operation.finishOverrides !== undefined;
		const source = explicit
			? after.finishOverrides
			: structural
				? replay.active.get(id)
				: undefined;
		if (!source?.length) {
			if (explicit) replay.active.delete(id);
			return operation;
		}
		const { finishes, inherited } = replay.upgrade({ ...after, finishOverrides: source });
		if (inherited) replay.active.set(id, inherited);
		else replay.active.delete(id);
		return edit({ ...operation, finishOverrides: finishes }) as T;
	}

	function stage(input: readonly SandboxEdit[]) {
		const edits: SandboxEdit[] = [];
		const staged = new Map<string, SandboxPlacement | undefined>();
		const current = (id: string) => (staged.has(id) ? staged.get(id) : placements.get(id));
		for (const raw of input) {
			const operation = edit(raw);
			if (operation.kind === 'place') {
				const { params, orphan } = preparePlacement(
					operation.assetId,
					operation.host,
					operation.params
				);
				let after = placement(world, { ...operation, params });
				const resolved = upgradeOverrides({ ...operation, params, seed: after.seed }, after);
				if (resolved.finishOverrides !== operation.finishOverrides)
					after = placement(world, resolved);
				const prior = current(after.id);
				if (prior && prior !== baseline.get(after.id))
					throw new OccupiedHostError('Host already occupied: ' + after.id);
				if (orphan) orphans.add(after);
				else validate?.(after, true);
				edits.push(Object.freeze(resolved));
				staged.set(after.id, after);
				continue;
			}
			const { id } = operation;
			const before = current(id);
			if (!before) throw new MissingPlacementError('Missing placement: ' + id);
			if (operation.kind === 'remove') {
				edits.push(operation);
				const stockRecord = baseline.get(id);
				const restoredStock = before === stockRecord ? undefined : stockRecord;
				staged.set(id, restoredStock);
				const replay = readFinishReplay?.();
				const source = restoredStock && replay?.stock.get(id);
				if (source) replay?.active.set(id, source);
				else replay?.active.delete(id);
				continue;
			}
			const { params, orphan } = preparePlacement(before.assetId, before.host, operation.params);
			let after = replace(before, { ...operation, params });
			const structureChanged = !hasSamePlacementStructure(before, after);
			const resolved = upgradeOverrides(
				Object.freeze({ ...operation, params }),
				after,
				structureChanged
			);
			if (resolved.finishOverrides !== operation.finishOverrides) after = replace(before, resolved);
			if (orphan) orphans.add(after);
			else validate?.(after, structureChanged);
			edits.push(resolved);
			staged.set(id, after);
		}
		const changes = Object.freeze(
			Array.from(staged, ([id, after]) =>
				Object.freeze({
					id,
					before: placements.get(id),
					after
				})
			).filter(({ id, before, after }) => !unchanged(id, before, after))
		);
		return { edits: Object.freeze(edits), changes };
	}

	function records(orphan: boolean) {
		return [...placements.values()]
			.filter((record) => orphans.has(record) === orphan)
			.sort((a, b) => (a.id < b.id ? -1 : Number(a.id > b.id)));
	}

	function applyStroke(mode: 'apply' | 'amend', input: readonly SandboxEdit[], prepare?: Prepare) {
		const { edits, changes } = stage(input);
		if (!changes.length) return noChanges;
		publish(changes, prepare);
		if (mode === 'apply' || position === 0) {
			history.splice(position, history.length - position, { edits, changes });
			position++;
			return changes;
		}
		const previous = history[position - 1];
		const merged = new Map(previous.changes.map((change) => [change.id, change]));
		for (const { id, before, after } of changes) {
			const first = merged.has(id) ? merged.get(id)?.before : before;
			merged.set(id, Object.freeze({ id, before: first, after }));
		}
		const net = Object.freeze(
			[...merged.values()].filter(({ id, before, after }) => !unchanged(id, before, after))
		);
		const next = { edits: Object.freeze([...previous.edits, ...edits]), changes: net };
		history.splice(position - 1, history.length - position + 1, ...(net.length ? [next] : []));
		if (!net.length) position--;
		return changes;
	}

	for (const input of stock) {
		const { edits, changes } = stage([input]);
		const operation = edits[0];
		const after = changes[0]?.after;
		if (operation?.kind !== 'place' || !after || baseline.has(after.id))
			throw new SandboxDataError('Expected one stock placement per host');
		publish(changes);
		baseline.set(after.id, after);
		const replay = readFinishReplay?.();
		const source = replay?.active.get(after.id);
		if (source) replay?.stock.set(after.id, source);
		stockEdits.push(operation);
	}

	return Object.freeze({
		world,
		/** Reads the generated placement originally assigned to a host, including an orphan. */
		readStock: (host: HostAddress) => baseline.get(readPlacementId(world, host)),
		/** Attaches one derived projection to this document and initializes it from active records.
		 * All later changes prepare that projection before publishing history. */
		attach(prepare: Prepare) {
			write(() => {
				if (projection) throw new SandboxDataError('This document already owns a projection');
				prepare(records(false).map((after) => ({ id: after.id, before: undefined, after })));
				projection = prepare;
			});
		},
		/** Reads one active, usable placement for a local host address. */
		readPlacement: (host: HostAddress) => available(placements.get(readPlacementId(world, host))),
		/** Lists usable placements in stable ID order. */
		readPlacements: () => records(false),
		/** Lists retained records whose hosts cannot be used in the current snapshot. */
		readOrphans: () => records(true),
		/** Resolves a placement reference against the current history position. */
		resolveReference(input: unknown): ReferenceResolution<SandboxPlacement> {
			const reference = readWorldReference(input);
			if (!reference) return { status: 'invalid-reference' };
			if (reference.world !== world.id) return { status: 'different-world' };
			if (reference.kind !== 'placement') return { status: 'unsupported-kind' };
			const value = available(placements.get(reference.key));
			return value ? { status: 'resolved', value } : { status: 'missing' };
		},
		/** Counts usable placements, total transactions and the number currently applied. */
		readHistory: () => ({
			placements: placements.size - orphanCount,
			strokes: history.length,
			position
		}),
		/** Applies one ordered stroke, drops redo on a state change, and returns its net changes. */
		apply(input: readonly SandboxEdit[], prepare?: Prepare) {
			return write(() => applyStroke('apply', input, prepare));
		},
		/** Extends the last applied transaction with more edits, so a gesture that grows over time
		 * stays one undo step. Publishes and returns only the new net changes. Without an applied
		 * transaction it applies a new one. It drops the redo tail like `apply`. A transaction whose
		 * merged edits cancel out leaves the history. */
		amend(input: readonly SandboxEdit[], prepare?: Prepare) {
			return write(() => applyStroke('amend', input, prepare));
		},
		/** Reverses the last applied transaction. Returns its inverse change list. */
		undo(prepare?: Prepare) {
			return write(() => {
				if (position === 0) return noChanges;
				const inverse = Object.freeze(
					history[position - 1].changes.map(({ id, before, after }) =>
						Object.freeze({ id, before: after, after: before })
					)
				);
				publish(inverse, prepare);
				position--;
				return inverse;
			});
		},
		/** Reapplies the next transaction and returns its change list. */
		redo(prepare?: Prepare) {
			return write(() => {
				if (position === history.length) return noChanges;
				const changes = publish(history[position].changes, prepare);
				position++;
				return changes;
			});
		},
		/** Serializes the full edit log including redo and the current position. */
		serialize() {
			const editCount =
				stockEdits.length + history.reduce((sum, { edits }) => sum + edits.length, 0);
			if (editCount > defaults.maxRestoreEdits)
				throw new SandboxDataError('Sandbox save exceeds the restore edit limit');
			const json = JSON.stringify({
				format,
				world,
				...(stockEdits.length
					? { stock: stockEdits.map((operation) => savedEdit(operation, world)) }
					: {}),
				strokes: history.map(({ edits }) => edits.map((operation) => savedEdit(operation, world))),
				position
			});
			if (
				json.length > defaults.maxRestoreBytes ||
				new TextEncoder().encode(json).length > defaults.maxRestoreBytes
			)
				throw new SandboxDataError('Sandbox save exceeds the restore byte limit');
			return json;
		}
	});
}

/** Decodes the bounded save envelope before a caller selects its world generator. */
export function readSandboxSave(json: string) {
	if (
		json.length > defaults.maxRestoreBytes ||
		new TextEncoder().encode(json).length > defaults.maxRestoreBytes
	)
		throw new SandboxDataError('Sandbox save exceeds the restore byte limit');
	let input: unknown;
	try {
		input = JSON.parse(json);
	} catch (cause) {
		throw new SandboxDataError('Invalid sandbox JSON', { cause });
	}
	const { format: version, world, strokes, position, stock = [] } = record(input);
	if (version === 'sandbox/1')
		throw new UnsupportedSandboxVersionError('This save lacks terrain and topology revisions');
	if (version === 'sandbox/2')
		throw new UnsupportedSandboxVersionError(
			'Sandbox/2 uses incompatible placement and movement addresses'
		);
	if (
		(version !== format && version !== stockFormat && version !== firstScopedFormat) ||
		!Array.isArray(strokes) ||
		!Array.isArray(stock) ||
		(version === firstScopedFormat && stock.length > 0) ||
		!Number.isSafeInteger(position) ||
		typeof position !== 'number' ||
		position < 0 ||
		position > strokes.length
	)
		throw new SandboxDataError('Invalid sandbox format or history position');
	let editCount = stock.length;
	for (const stroke of strokes) {
		if (!Array.isArray(stroke) || !stroke.length)
			throw new SandboxDataError('Expected a stroke with at least one edit');
		editCount += stroke.length;
		if (editCount > defaults.maxRestoreEdits) break;
	}
	if (editCount > defaults.maxRestoreEdits)
		throw new SandboxDataError('Sandbox save exceeds the restore edit limit');
	return Object.freeze({
		version,
		world: worldIdentity(world),
		strokes: strokes as unknown[][],
		position,
		stock: stock as unknown[]
	});
}

type Save = ReturnType<typeof readSandboxSave>;
function upgradeSave(save: Save, world: WorldIdentity, upgradeAsset: SaveUpgrade['assetId']) {
	// Version 3 had scoped hosts and a cursor, but no baseline or overrides.
	const readsOverrides = save.version !== firstScopedFormat;
	const readEdit = (input: unknown) => {
		const operation = replayEdit(input, save.world, readsOverrides, world.id);
		if (operation.kind !== 'place' || !upgradeAsset) return savedEdit(operation, world);
		return savedEdit({ ...operation, assetId: upgradeAsset(operation.assetId) }, world);
	};
	return {
		version: format,
		world,
		position: save.position,
		stock: save.stock.map(readEdit),
		strokes: save.strokes.map((stroke: unknown[]) => stroke.map(readEdit))
	};
}

/** Restores a versioned document by replaying the full history and returning to the saved cursor.
 * Compatible legacy saves first upgrade stock and every stroke together. The caller supplies
 * compatible registry revisions, an optional old world ID and optional asset ID and finish conversions.
 * Unavailable hosts stay in history as orphans. */
export function restoreSandboxDocument(
	json: string,
	expectedWorld?: WorldIdentity,
	resolveParams?: ResolveParams,
	compatibleRegistryRevisions: readonly string[] = [],
	validate?: ValidatePlacement,
	compatibleWorldId?: string,
	upgrade?: SaveUpgrade
) {
	const decoded = readSandboxSave(json);
	const { world: saved } = decoded;
	const identity = expectedWorld ? worldIdentity(expectedWorld) : saved;
	const legacy = decoded.version !== format;
	if (
		(saved.id !== identity.id && (!legacy || saved.id !== compatibleWorldId)) ||
		(saved.planScope !== undefined && saved.planScope !== identity.planScope)
	)
		throw new SandboxDataError('This document belongs to a different world');
	if (
		saved.registryRevision !== identity.registryRevision &&
		(!legacy || !compatibleRegistryRevisions.includes(saved.registryRevision))
	)
		throw new SandboxDataError('This document uses a different asset registry revision');
	const { world, stock, strokes, position } = legacy
		? upgradeSave(decoded, identity, upgrade?.assetId)
		: decoded;
	const readEdit = (operation: unknown) => replayEdit(operation, world, true, identity.id);
	let replaying = true;
	// Legacy aggregates are replay state. The saved history contains their canonical targets.
	let finishReplay: FinishReplay | undefined =
		legacy && upgrade?.finishes
			? { upgrade: upgrade.finishes, active: new Map(), stock: new Map() }
			: undefined;
	const stockEdits = stock.map((operation): StockEdit => {
		const edit = readEdit(operation);
		if (edit.kind !== 'place') throw new SandboxDataError('Expected a stock place edit');
		return edit;
	});
	const document = createDocument(
		identity,
		resolveParams,
		{ stock: stockEdits, validate },
		() => replaying,
		() => finishReplay
	);
	let restoredPosition = 0;
	for (const [index, input] of strokes.entries()) {
		const edits = input.map(readEdit);
		if (document.apply(edits).length) {
			if (index < position) restoredPosition++;
		} else if (
			!legacy ||
			!edits.some((operation) => operation.kind === 'replace' && operation.finishOverrides?.length)
		) {
			throw new SandboxDataError('Expected a stroke that changes the document');
		}
	}
	while (document.readHistory().position > restoredPosition) document.undo();
	replaying = false;
	finishReplay = undefined;
	return document;
}
