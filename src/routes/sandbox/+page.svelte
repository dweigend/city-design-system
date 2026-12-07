<script lang="ts">
	import { onMount } from 'svelte';
	import { displacement, dotProduct, type Vec3 } from '../../lib/core/geometry';
	import { Random } from '../../lib/core/random';
	import { cellCenter, type CellSpace, type FineCell } from '../../lib/domain/cell-space';
	import type { Parcel } from '../../lib/domain/parcels';
	import {
		maxRestoreBytes,
		readPlacementId,
		SandboxDataError,
		type createSandboxDocument,
		type PlacementChange,
		type SandboxEdit,
		type SandboxPlacement
	} from '../../lib/domain/sandbox-document';
	import { blockTriangleBudget, readHouseUseDrawing } from '../../lib/scene/house-projection';
	import {
		createBuildQueue,
		createStrokeDraft,
		createStrokeState,
		readFineCell,
		readOccupiedCell,
		readPreviewHeight,
		selectHouseDetail,
		shareBlockBudget,
		showIntervalMs,
		type StrokeEffect
	} from '../../lib/scene/sandbox-interaction';
	import { projectFocus, type CameraRay, type View } from '../../lib/scene/stage';
	import StageViewer from '../StageViewer.svelte';
	import type { GroundPointer } from '../../lib/scene/stage-view';
	import type { Drawable } from '../../lib/scene/surface';
	import { Button } from '../../lib/ui/button';
	import { FilePicker } from '../../lib/ui/file-picker';
	import { IconButton } from '../../lib/ui/icon-button';
	import { Select } from '../../lib/ui/select';
	import { Slider } from '../../lib/ui/slider';
	import { SpecimenPicker } from '../../lib/ui/specimen-picker';
	import { Switch } from '../../lib/ui/switch';
	import { SidebarSection } from '$lib/ui/sidebar';
	import DemoShell from '../_inspector/DemoShell.svelte';
	import ChapterHeader from '../ChapterHeader.svelte';
	import { ToolBar } from '../../lib/ui/tool-bar';
	import { UnavailableHostError } from '../../lib/world/sandbox-world';
	import { housePhaseLabels, houseUseLabels, houseUseTone } from '../house-uses';
	import {
		createStrokePointer,
		createTouchNavigation,
		createVerticalPointer,
		type VerticalPreview
	} from './stroke';
	import {
		collectPlacedDrawables,
		createTownSandbox,
		restoreTownSandbox,
		submitPlacementRequests,
		type Detail,
		type PlacementRequest
	} from './town';

	type Town = ReturnType<typeof createTownSandbox>;
	type Tool = 'paint' | 'erase' | 'reseed' | 'select' | 'storeys';
	type SettleMode = 'stream' | 'together';
	type Tally = { placed: number; removed: number; reseeded: number; occupied: number; off: number };

	const styleNames: Readonly<Record<string, string>> = {
		'house/courtyard-neutral': 'Neutral',
		'house/courtyard-memphis': 'Memphis',
		'house/courtyard-archigram': 'Archigram',
		'house/courtyard-organic': 'Organic',
		'park/grove': 'Grove'
	};
	const reasons: Readonly<Record<string, string>> = {
		'no-common-bay': 'too narrow',
		'no-frontage-route': 'no way in from the lane',
		'no-built-cells': 'too small',
		'entrance-below-lane': 'too steep'
	};
	const tools = [
		{ value: 'paint', label: 'Paint', icon: 'paintbrush', shortcut: 'B' },
		{ value: 'erase', label: 'Erase', icon: 'eraser', shortcut: 'E' },
		{ value: 'reseed', label: 'Reseed', icon: 'dices', shortcut: 'R' },
		{ value: 'select', label: 'Select', icon: 'pointer', shortcut: 'V' },
		{ value: 'storeys', label: 'Preview storeys', icon: 'layers', shortcut: 'T' }
	] as const;
	const toolKeys = new Map<string, Tool>(tools.map(({ value, shortcut }) => [shortcut, value]));
	const hints: Readonly<Record<Tool, string>> = {
		paint: 'Drag to paint',
		erase: 'Drag to erase',
		reseed: 'Drag to reseed',
		select: 'Click a placement to edit it',
		storeys: 'Drag up or down on a fine cell'
	};
	const address = (id: string) => ({ kind: 'parcel', id }) as const;
	const plural = (count: number, one: string, many = one + 's') =>
		`${count} ${count === 1 ? one : many}`;
	const numberFormat = new Intl.NumberFormat();

	let town = $state.raw<Town>();
	let layout = $state.raw<Town['projection']['background']>([]);
	let specimens = $state.raw<{ value: string; label: string; sketch: Sketch }[]>([]);
	let documentModel: ReturnType<typeof createSandboxDocument>;
	let cache: ReturnType<Town['createCache']>;
	let pointer: ReturnType<typeof createStrokePointer>;
	const stroke = createStrokeState<Parcel>();
	const verticalPointer = createVerticalPointer(readVerticalTarget);
	const touchNavigation = createTouchNavigation();
	const queue = createBuildQueue<readonly Drawable[]>(() => performance.now());
	const serials = new WeakMap<PlacementRequest, number>();
	let serial = 0;
	let requests = new Map<string, PlacementRequest>();
	const bodies = new WeakMap<PlacementRequest, Drawable>();

	let history = $state({ placements: 0, strokes: 0, position: 0 });
	let placed = $state.raw<readonly Drawable[]>([]);
	let connections = $state.raw<ReturnType<Town['projectConnections']>>([]);
	let shownConnections = $state.raw<readonly Drawable[]>([]);
	let marks = $state.raw<readonly Drawable[]>([]);
	let hovered = $state.raw<Parcel>();
	let selectedId = $state<string>();
	let selected = $state.raw<SandboxPlacement>();
	let waiting = $state(0);
	let view = $state<View>('iso');
	let functionsVisible = $state(false);
	let transparent = $state(false);
	let tool = $state<Tool>('paint');
	let style = $state('house/courtyard-neutral');
	let status = $state('');
	let loading = $state(false);
	let spacePanning = $state(false);
	let touchPanning = $state(false);
	const panning = $derived(spacePanning || touchPanning);
	let frameWork = $state.raw<{ run: () => boolean }>();
	let verticalPreview = $state.raw<VerticalPreview>();
	let planStorey = $state('0');

	type Sketch = ReturnType<Town['createSpecimens']> extends Map<string, infer S> ? S : never;
	type Draft = {
		tool: string;
		drawing: ReturnType<typeof createStrokeDraft<SandboxEdit, Drawable>>;
		tally: Tally;
		skipped: Map<string, Parcel>;
	};
	let open: Draft | undefined;
	let press: { x: number; y: number } | undefined;
	let mounted = true;
	let specimenTask: ReturnType<typeof setTimeout> | undefined;
	let loadToken = 0;

	const fit = $derived(
		town && { fill: town.viewContextFill, subject: projectFocus(view, {}, town.points) }
	);
	const hoverMark = $derived(town && hovered && town.projection.projectHover(hovered));
	const previewStoreys = $derived(
		verticalPreview?.kind === 'drag'
			? verticalPreview.storeys
			: (verticalPreview?.target.storeys.slice(Number(planStorey), Number(planStorey) + 1) ?? [])
	);
	const verticalMark = $derived(
		verticalPreview &&
			town?.projection.projectStoreyPreview(verticalPreview.target.cell, previewStoreys, view)
	);
	const shownHouses = $derived(functionsVisible ? placed.flatMap(readHouseUseDrawing) : placed);
	const drawables = $derived([
		...layout,
		...shownConnections,
		...shownHouses,
		...marks,
		...(hoverMark ? [hoverMark] : []),
		...(verticalMark ? [verticalMark] : [])
	]);
	const hoveredRequest = $derived(hovered && readRequest(hovered.id));
	const hint = $derived(
		tool === 'storeys'
			? (describeVerticalPreview() ??
					(view === 'plan' ? 'Click a fine cell to choose a storey' : hints.storeys))
			: (describeHover(hovered, hoveredRequest) ?? hints[tool])
	);
	const asset = $derived(selected && town?.assets.find(({ id }) => id === selected?.assetId));
	const selectedProgram = $derived(selected ? requests.get(selected.id)?.program : undefined);
	const selectedParcelId = $derived(
		selected?.host.kind === 'parcel' ? selected.host.id : undefined
	);
	const selectedConnected = $derived(
		connections.some(({ parcelId }) => parcelId === selectedParcelId)
	);

	onMount(() => {
		try {
			const opened = createTownSandbox();
			documentModel = opened.world.createDocument();
			cache = opened.createCache(documentModel);
			pointer = createStrokePointer(opened.world.polygons, opened.projection.toWorld);
			layout = opened.projection.background;
			town = opened;
		} catch (error) {
			fail(error);
		}
		return () => {
			mounted = false;
			loadToken++;
			if (specimenTask !== undefined) clearTimeout(specimenTask);
		};
	});

	function scheduleSpecimens() {
		const opened = town;
		if (!opened || specimenTask !== undefined) return;
		// The stage has rendered the town. Let the browser paint it before building the brushes.
		specimenTask = setTimeout(() => {
			try {
				specimens = [...opened.createSpecimens()].map(([value, sketch]) => ({
					value,
					label: styleNames[value] ?? value,
					sketch
				}));
			} catch (error) {
				fail(error);
			}
		});
	}

	function fail(error: unknown) {
		status = error instanceof Error ? error.message : 'Could not update the sandbox.';
	}

	function readRequest(parcelId: string) {
		const placement = documentModel?.readPlacement(address(parcelId));
		return placement && requests.get(placement.id);
	}

	function describeVerticalPreview() {
		const first = previewStoreys[0];
		const last = previewStoreys.at(-1);
		if (!first || !last) return undefined;
		const from = numberFormat.format(first.storey + 1);
		const to = numberFormat.format(last.storey + 1);
		return first === last ? `Previewing storey ${from}` : `Previewing storeys ${from}–${to}`;
	}

	function readOccupiedTarget(ray: CameraRay, distance: number) {
		let target: { space: CellSpace; cell: FineCell } | undefined;
		for (const { house } of requests.values()) {
			if (!house) continue;
			const hit = readOccupiedCell(house.space, house.cells, ray, distance);
			if (!hit) continue;
			target = { space: house.space, cell: hit.cell };
			distance = hit.distance;
		}
		return target;
	}

	function readGroundTarget(town: Town, [x, y]: Vec3) {
		const point = town.projection.toWorld(x, y);
		const parcel = town.world.polygons.readPoint(point);
		if (!parcel || parcel.publicUse) return undefined;
		const space = readRequest(parcel.id)?.house?.space ?? town.readPreviewSpace(parcel);
		if (!space) return undefined;
		const cell = readFineCell(space, point);
		return cell && { space, cell };
	}

	function readVerticalTarget({ ground, ray }: GroundPointer) {
		if (!town || !ray) return undefined;
		const { toLocal, readWorldRay } = town.projection;
		const distance = ground
			? dotProduct(displacement(ray.origin, ground), ray.direction)
			: Infinity;
		const target =
			readOccupiedTarget(readWorldRay(ray), distance) ?? (ground && readGroundTarget(town, ground));
		if (!target) return undefined;
		const { cell, space } = target;
		return {
			cell,
			center: toLocal(...cellCenter(cell)),
			storeys: space.storeys.filter(({ cellId }) => cellId === cell.id)
		};
	}

	function previewVertical(input: GroundPointer) {
		hovered = undefined;
		try {
			const next = verticalPointer.read(input, view);
			if (next === undefined) return;
			if (next?.target.cell.id !== verticalPreview?.target.cell.id) planStorey = '0';
			verticalPreview = next ?? undefined;
		} catch (error) {
			releaseVertical();
			fail(error);
		}
	}

	function releaseVertical() {
		verticalPointer.release();
		verticalPreview = undefined;
	}

	function setTool(next: string) {
		if (tool !== next) releaseVertical();
		tool = next as Tool;
		submit();
	}

	function setView(next: View) {
		if (view !== next) releaseVertical();
		view = next;
	}

	function describeHover(parcel: Parcel | undefined, request: PlacementRequest | undefined) {
		if (!parcel) return undefined;
		if (parcel.publicUse) return 'Public ground: streets and squares stay open';
		if (request?.reason) return `Kept as garden: ${reasons[request.reason] ?? request.reason}`;
		if (request && tool === 'select') return styleNames[request.placement.assetId];
		return undefined;
	}

	/** The detail each house is drawn at now, with its share of the block budget. */
	function readDetails() {
		const pointed = tool === 'select' ? hoveredRequest?.placement.id : undefined;
		const candidates = [...requests.values()].flatMap(({ placement: { id }, salience }) =>
			salience ? [{ id, ...salience, selected: id === selectedId, hovered: id === pointed }] : []
		);
		const levels = selectHouseDetail(candidates, town?.world.world.seed ?? 0);
		const shares = shareBlockBudget(candidates, blockTriangleBudget);
		return new Map(
			[...requests.keys()].map((id): [string, Detail] => {
				const level = levels.get(id) ?? 'plain';
				return [
					id,
					{ level, budget: (level === 'plain' ? undefined : shares.get(id)) ?? blockTriangleBudget }
				];
			})
		);
	}

	/** Brings the queue in line with the document: new requests wait, removed ones are cancelled. */
	function sync(options?: {
		previews?: ReadonlyMap<string, Drawable | undefined>;
		settle?: SettleMode;
	}) {
		if (town) connections = town.projectConnections(documentModel);
		const next = new Map(cache.read().map((request) => [request.placement.id, request]));
		for (const id of requests.keys()) if (!next.has(id)) queue.cancel(id);
		requests = next;
		if (options?.previews)
			for (const [id, body] of options.previews) {
				const request = next.get(id);
				if (request && body) bodies.set(request, body);
			}
		submit(options?.settle ?? 'stream');
	}

	function submit(settle: SettleMode = 'stream') {
		if (open) return;
		submitPlacementRequests(queue, requests, readDetails(), serials, () => serial++);
		compose();
		frameWork = queue.readWaiting() ? { run: () => pump(settle) } : undefined;
	}

	let shownAt = 0;
	let unshown = false;

	/** Builds within the frame budget. Restores publish detail together to avoid repacking the
	 * same tiles as individual houses replace their silhouettes. */
	function pump(settle: SettleMode) {
		unshown = queue.advance().length > 0 || unshown;
		const done = queue.readWaiting() === 0;
		if (unshown && (done || (settle === 'stream' && performance.now() - shownAt >= showIntervalMs)))
			compose();
		else waiting = queue.readWaiting();
		return !done;
	}

	/** Shows each built house, or a plain body while it waits, plus garden and stroke marks. */
	function compose() {
		if (!town) return;
		shownAt = performance.now();
		unshown = false;
		placed = collectPlacedDrawables(
			requests,
			queue,
			bodies,
			town.previewBody,
			open?.drawing.overrides
		);
		shownConnections = connections.flatMap(({ id, drawables }) =>
			open?.drawing.overrides.has(id) ? [] : drawables
		);
		waiting = queue.readWaiting();
		history = documentModel.readHistory();
		selected = selectedId ? requests.get(selectedId)?.placement : undefined;
		if (selectedId && !selected) selectedId = undefined;
		marks = readMarks();
	}

	const skipMarks = new WeakMap<Parcel, Drawable>();
	const selectMarks = new WeakMap<Parcel, Drawable>();

	function readMarks() {
		if (!town) return [];
		const projection = town.projection;
		const list: Drawable[] = [];
		for (const [id, parcel] of open?.skipped ?? lastSkipped) {
			const mark =
				skipMarks.get(parcel) ?? projection.projectMark(parcel, 'skip/' + id, '--signal');
			skipMarks.set(parcel, mark);
			list.push(mark);
		}
		const chosen = selected && requests.get(selected.id)?.parcel;
		if (chosen) {
			const mark =
				selectMarks.get(chosen) ?? projection.projectMark(chosen, 'selected', '--blueprint');
			selectMarks.set(chosen, mark);
			list.push(mark);
		}
		return list;
	}
	let lastSkipped = new Map<string, Parcel>();

	function preview(parcels: readonly Parcel[], draft: Draft) {
		if (!town) return;
		const { world, readBrushParams, previewBody } = town;
		const { tool: active, tally, skipped, drawing } = draft;
		for (const parcel of parcels) {
			const host = address(parcel.id);
			const current = documentModel.readPlacement(host);
			if (active === 'erase' || active === 'reseed') {
				if (!current) continue;
				if (active === 'erase') {
					drawing.add({ kind: 'remove', id: current.id }, { id: current.id });
					const connection = world.readHouseConnectionPlacement(documentModel, parcel.id);
					if (connection) drawing.add({ kind: 'remove', id: connection.id }, { id: connection.id });
					tally.removed++;
				} else {
					drawing.add({
						kind: 'replace',
						id: current.id,
						params: current.params,
						seed: reseed(current)
					});
					tally.reseeded++;
				}
				continue;
			}
			if (current) {
				tally.occupied++;
				skipped.set(parcel.id, parcel);
				continue;
			}
			try {
				const edit = world.place(active, host, readBrushParams(active));
				const id = readPlacementId(documentModel.world, host);
				const height = readPreviewHeight(Number(edit.params.height ?? 0));
				const body = previewBody(parcel, id + '/body', active, height);
				drawing.add(edit, { id, body });
				tally.placed++;
			} catch (error) {
				if (!(error instanceof UnavailableHostError)) throw error;
				tally.off++;
				skipped.set(parcel.id, parcel);
			}
		}
	}

	function reseed(current: SandboxPlacement) {
		return Random.create({ seed: current.seed }).derive('sandbox-reseed').seed;
	}

	function strokeTool() {
		return tool === 'paint' ? style : tool;
	}

	function effect(next: StrokeEffect<Parcel>) {
		if (next.kind === 'hover') {
			hovered = next.host;
			return;
		}
		if (next.kind === 'begin') {
			open = {
				tool: next.tool,
				drawing: createStrokeDraft<SandboxEdit, Drawable>(),
				tally: { placed: 0, removed: 0, reseeded: 0, occupied: 0, off: 0 },
				skipped: new Map()
			};
			return;
		}
		if (!open) return;
		if (next.kind === 'enter') {
			try {
				preview(next.hosts, open);
				compose();
			} catch (error) {
				fail(error);
			}
			return;
		}
		const ended = open;
		open = undefined;
		if (next.kind === 'release') lastSkipped = ended.skipped;
		try {
			let changes: readonly PlacementChange[] = [];
			ended.drawing.finish(next.kind, (edits, previews) => {
				changes = documentModel.apply(edits);
				if (changes.length) sync({ previews });
			});
			if (next.kind === 'cancel') status = 'Stroke cancelled.';
			else status = report(ended.tally, changes);
			if (!changes.length) compose();
		} catch (error) {
			compose();
			fail(error);
		}
	}

	function report(tally: Tally, changes: readonly PlacementChange[]) {
		const gardens = changes.filter(({ id, after }) => after && requests.get(id)?.reason);
		const why = [
			...new Set(gardens.map(({ id }) => reasons[requests.get(id)?.reason ?? ''] ?? ''))
		];
		const noun = (field: 'before' | 'after') => {
			const assets = changes.flatMap((change) => {
				const placement = change[field];
				return placement?.host.kind === 'parcel' ? [placement.assetId] : [];
			});
			if (assets.every((id) => town?.isHouse(id))) return 'house';
			return assets.every((id) => !town?.isHouse(id)) ? 'grove' : 'placement';
		};
		const parts = [
			tally.placed - gardens.length > 0 &&
				plural(tally.placed - gardens.length, noun('after')) + ' placed',
			gardens.length && `${plural(gardens.length, 'parcel')} kept as garden: ${why.join(', ')}`,
			tally.removed && plural(tally.removed, noun('before')) + ' erased',
			tally.reseeded && plural(tally.reseeded, noun('after')) + ' reseeded',
			tally.occupied && `${tally.occupied} already built`,
			tally.off && `${tally.off} public`
		].filter(Boolean);
		return parts.length ? parts.join(' · ') + '.' : 'Nothing changed.';
	}

	function groundPointer(input: GroundPointer) {
		if (!town || loading) return;
		const { event } = input;
		const touch = touchNavigation.read(event);
		touchPanning = touch.panning;
		if (touch.started) {
			// A second finger turns the gesture into navigation; the open stroke is taken back.
			press = undefined;
			for (const next of stroke.read({ type: 'cancel', pointer: lastPointer, hits: [], tool }))
				effect(next);
			pointer.release();
			releaseVertical();
			return;
		}
		if (touch.ended) return;
		if (!open && tool === 'storeys' && !panning) return previewVertical(input);
		if (!open && (tool === 'select' || panning)) return selectPointer(input);
		const read = pointer.read(input, strokeTool());
		if (!read) return;
		lastPointer = read.pointer;
		for (const next of stroke.read(read)) effect(next);
	}
	let lastPointer = -1;

	function selectPointer({ event, ground }: GroundPointer) {
		if (panning || tool !== 'select') return;
		const { type, clientX: x, clientY: y } = event;
		if (press && Math.hypot(x - press.x, y - press.y) > (town?.clickSlopPx ?? 0)) press = undefined;
		if (type === 'pointercancel' || type === 'lostpointercapture') {
			press = undefined;
			return;
		}
		if (type === 'pointerup') {
			if (!press) return;
			press = undefined;
		}
		if (type === 'pointerdown') press = { x, y };
		if (event.pointerType === 'touch' && type !== 'pointerup') return;
		const position = ground && town?.projection.toWorld(ground[0], ground[1]);
		const before = hoveredRequest?.placement.id;
		hovered = position && town?.world.polygons.readPoint(position);
		if (hoveredRequest?.placement.id !== before) submit();
		if (type !== 'pointerup') return;
		const request = hovered && readRequest(hovered.id);
		selectedId = request?.placement.id;
		status = request ? '' : 'Nothing to select here.';
		submit();
	}

	function apply(edits: readonly SandboxEdit[], message = '') {
		if (open) return;
		try {
			if (documentModel.apply(edits).length) {
				releaseVertical();
				sync();
			}
			status = message;
		} catch (error) {
			fail(error);
		}
	}

	function moveHistory(direction: 'undo' | 'redo') {
		if (!town || loading || stroke.isOpen()) return;
		try {
			const changes = documentModel[direction]();
			if (changes.length) {
				releaseVertical();
				sync();
			}
			status = changes.length
				? `${direction === 'undo' ? 'Undid' : 'Redid'} ${plural(changes.length, 'change')}.`
				: '';
		} catch (error) {
			fail(error);
		}
	}

	function clear() {
		const all = documentModel.readPlacements();
		apply(
			all.map(({ id }) => ({ kind: 'remove', id })),
			`Cleared ${plural(all.length, 'placement')}.`
		);
	}

	function setParam(key: string, value: number) {
		if (!selected || selected.params[key] === value) return;
		apply(
			[{ kind: 'replace', id: selected.id, params: { ...selected.params, [key]: value } }],
			`${asset?.params[key]?.label ?? key} set to ${value}.`
		);
	}

	function setStyle(assetId: string) {
		if (!town) return;
		if (tool !== 'select' || !selected) {
			style = assetId;
			return;
		}
		if (selected.assetId === assetId) return;
		const { id, host, params, seed } = selected;
		apply(
			[
				...(town.isHouse(assetId)
					? [{ kind: 'remove', id } as const]
					: deletePlacementEdits(selected)),
				{
					kind: 'place',
					assetId,
					host,
					seed,
					params:
						town.isHouse(assetId) === town.isHouse(selected.assetId)
							? params
							: town.readBrushParams(assetId)
				}
			],
			`Restyled as ${styleNames[assetId]}.`
		);
	}

	function reseedSelected() {
		if (selected)
			apply(
				[{ kind: 'replace', id: selected.id, params: selected.params, seed: reseed(selected) }],
				'Reseeded.'
			);
	}

	function removeSelected() {
		if (selected)
			apply(
				deletePlacementEdits(selected),
				town?.isHouse(selected.assetId) ? 'House removed.' : 'Grove removed.'
			);
	}

	function deletePlacementEdits(placement: SandboxPlacement): SandboxEdit[] {
		const edits: SandboxEdit[] = [{ kind: 'remove', id: placement.id }];
		if (placement.host.kind === 'parcel') {
			const connection = town?.world.readHouseConnectionPlacement(documentModel, placement.host.id);
			if (connection) edits.push({ kind: 'remove', id: connection.id });
		}
		return edits;
	}

	const connectionMessages = {
		connected: 'House connected to the frontage path.',
		'already-connected': 'This house is already connected to the path.',
		'no-house': 'Select a built house to connect.',
		'no-path': 'No frontage path is available for this house.',
		'landing-overlap': 'The path landing overlaps an occupied cell.'
	};

	function connectSelected() {
		if (!town || loading || open || selected?.host.kind !== 'parcel') return;
		try {
			const result = town.world.placeHouseConnection(documentModel, selected.host.id);
			if (result === 'connected') sync();
			status = connectionMessages[result];
		} catch (error) {
			fail(error);
		}
	}

	function shortcut(event: KeyboardEvent) {
		if (event.defaultPrevented || loading || !town) return;
		if (
			event.target instanceof HTMLElement &&
			event.target.closest('input, textarea, [contenteditable], [role="combobox"]')
		)
			return;
		const key = event.key.toLowerCase();
		const command = event.ctrlKey || event.metaKey;
		if (key === ' ' && !event.repeat) {
			if (event.type === 'keydown' && verticalPointer.isOpen()) releaseVertical();
			spacePanning = event.type === 'keydown';
			if (event.target instanceof HTMLCanvasElement) event.preventDefault();
			return;
		}
		if (event.type !== 'keydown') return;
		if (command && !event.altKey && (key === 'z' || key === 'y')) {
			event.preventDefault();
			moveHistory(event.shiftKey || key === 'y' ? 'redo' : 'undo');
		} else if (key === 'escape') {
			if (verticalPreview || verticalPointer.isOpen()) {
				releaseVertical();
				return;
			}
			const wasOpen = stroke.isOpen();
			for (const next of stroke.read({ type: 'cancel', pointer: lastPointer, hits: [], tool }))
				effect(next);
			pointer?.release();
			if (selectedId && !wasOpen) {
				selectedId = undefined;
				submit();
			}
		} else if ((key === 'delete' || key === 'backspace') && selected) {
			removeSelected();
		} else if (!command && !event.altKey && toolKeys.has(key.toUpperCase())) {
			setTool(toolKeys.get(key.toUpperCase()) ?? tool);
		} else if (!command && !event.altKey && /^[1-9]$/.test(key)) {
			const choice = specimens[Number(key) - 1];
			if (choice) setStyle(choice.value);
		}
	}

	function save() {
		const blob = new Blob([documentModel.serialize()], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.href = url;
		link.download = 'sandbox.json';
		link.click();
		setTimeout(() => URL.revokeObjectURL(url));
		status = 'Saved sandbox.json.';
	}

	async function load(file: File) {
		if (!town || loading) return;
		const token = ++loadToken;
		loading = true;
		try {
			stroke.reset();
			pointer.release();
			releaseVertical();
			open = undefined;
			if (file.size > maxRestoreBytes)
				throw new SandboxDataError('Sandbox save exceeds the restore byte limit');
			const text = await file.text();
			if (!mounted || token !== loadToken) return;
			const { town: opened, document: next } = restoreTownSandbox(town, text);
			const nextCache = opened.createCache(next);
			if (opened !== town) {
				pointer = createStrokePointer(opened.world.polygons, opened.projection.toWorld);
				layout = opened.projection.background;
				if (specimenTask !== undefined) clearTimeout(specimenTask);
				specimenTask = undefined;
				specimens = [];
				town = opened;
				scheduleSpecimens();
			}
			for (const id of requests.keys()) queue.cancel(id);
			requests = new Map();
			documentModel = next;
			cache = nextCache;
			hovered = undefined;
			selectedId = undefined;
			lastSkipped = new Map();
			sync({ settle: 'together' });
			status = `Loaded ${plural(next.readHistory().placements, 'placement')}.`;
		} catch (error) {
			if (mounted && token === loadToken) fail(error);
		} finally {
			if (mounted && token === loadToken) loading = false;
		}
	}
</script>

<svelte:head><title>Sandbox · City Design System</title></svelte:head>
<svelte:window onkeydown={shortcut} onkeyup={shortcut} />

<ChapterHeader title="Sandbox" />
{#if town}
	<DemoShell
		heroLabel="Editable town"
		bind:view={() => view, setView}
		openSections={['tools', 'brush', 'display', 'document']}
	>
		{#snippet stage()}
			<div
				class="sandbox-stage"
				data-sandbox-waiting={waiting}
				data-sandbox-placements={history.placements}
			>
				<StageViewer
					{drawables}
					{view}
					{fit}
					display={transparent ? 'transparency' : 'normal'}
					label="Editable town parcels"
					landscape
					interactive
					resetKey={false}
					panOnDrag={(tool === 'select' || panning) && !loading}
					touchOrbit={tool === 'select' && !loading && !panning}
					dragSlopPx={town?.clickSlopPx}
					onGroundPointer={groundPointer}
					onRender={scheduleSpecimens}
					onUnavailable={scheduleSpecimens}
					{frameWork}
				/>
			</div>
		{/snippet}
		{#snippet sections(portalTo)}
			<SidebarSection value="tools" label="Tools">
				<ToolBar
					orientation="horizontal"
					label="Sandbox tools"
					{tools}
					bind:value={() => tool, setTool}
					actions={[
						{
							value: 'undo',
							label: 'Undo',
							icon: 'undo',
							shortcut: 'Ctrl+Z',
							disabled: loading || !history.position,
							onclick: () => moveHistory('undo')
						},
						{
							value: 'redo',
							label: 'Redo',
							icon: 'redo',
							shortcut: 'Ctrl+Shift+Z',
							disabled: loading || history.position === history.strokes,
							onclick: () => moveHistory('redo')
						}
					]}
				/>
				<p class="sandbox-status small" role="status">
					<span
						>{status ||
							`${plural(history.placements, 'placement')} on ${history.strokes ? plural(history.position, 'stroke') : 'an empty town'}.`}</span
					>
					{#if waiting}<span class="data">Building {waiting}…</span>{/if}
					<span class="sandbox-hint"
						>{hint} · Space-drag or two fingers to move · Scroll to zoom</span
					>
				</p>
			</SidebarSection>
			<SidebarSection value="display" label="Display">
				<Switch label="House functions" bind:checked={functionsVisible} />
				<Switch label="Transparency" bind:checked={transparent} />
				{#if verticalPreview?.kind === 'plan'}
					<Select
						label="Storey"
						{portalTo}
						items={verticalPreview.target.storeys.map(({ storey }) => ({
							value: String(storey),
							label: numberFormat.format(storey + 1)
						}))}
						bind:value={planStorey}
					/>
				{/if}
			</SidebarSection>
			{#if tool === 'paint' || (tool === 'select' && selected)}
				<SidebarSection value="brush" label={tool === 'select' ? 'Selection' : 'Brush'}>
					{#if tool === 'select' && selected && asset}
						{#if selectedProgram?.length}
							<ul class="house-uses small" role="list" aria-label="Storey phases and uses">
								{#each selectedProgram as { storey, phase, use } (`${storey}/${phase}/${use}`)}
									<li>
										<span data-tone={houseUseTone(use)} aria-hidden="true"></span>
										Storey {numberFormat.format(storey + 1)} · {housePhaseLabels[phase]} · {houseUseLabels[
											use
										]}
									</li>
								{/each}
							</ul>
						{/if}
						<p class="label">{styleNames[selected.assetId]}</p>
						{#if town?.isHouse(selected.assetId)}
							<Button
								label={selectedConnected ? 'Connected to path' : 'Connect to path'}
								size="s"
								disabled={loading || selectedConnected}
								onclick={connectSelected}
							/>
						{/if}
					{/if}
					<SpecimenPicker
						label="Parcel brush"
						items={specimens}
						bind:value={() => (tool === 'select' && selected ? selected.assetId : style), setStyle}
					/>
					{#if tool === 'select' && selected && asset}
						{#each Object.entries(asset.params) as [key, param] (key)}
							<Slider
								label={`${param.label} · ${selected.params[key]} ${param.unit}`}
								min={param.min}
								max={param.max}
								step={param.step}
								value={selected.params[key] ?? param.default}
								onCommit={(value: number) => setParam(key, value)}
							/>
						{/each}
						<div class="cluster">
							<IconButton label="Reseed (R)" icon="dices" onclick={reseedSelected} />
							<IconButton label="Remove (Delete)" icon="trash" onclick={removeSelected} />
						</div>
					{/if}
				</SidebarSection>
			{/if}
			<SidebarSection value="document" label="Document">
				<div class="cluster sidebar-row">
					<IconButton label="Save" icon="download" disabled={loading} onclick={save} />
					<FilePicker
						label="Load"
						icon="upload"
						accept=".json,application/json"
						disabled={loading}
						onfile={(file: File) => void load(file)}
					/>
					<IconButton
						label="Clear"
						icon="trash"
						disabled={loading || !history.placements}
						onclick={clear}
					/>
				</div>
			</SidebarSection>
		{/snippet}
	</DemoShell>
{:else}
	<p class="small" role="status">{status || 'Opening town…'}</p>
{/if}
