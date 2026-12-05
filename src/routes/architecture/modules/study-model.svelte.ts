import {
	bodyPlacementDefaults,
	worldBodyFrame,
	type BodyFrameParameters,
	type BodyPlacementParameters
} from '../../../lib/domain/module-body';
import type { GraphDoc } from '../../../lib/core/dataflow';
import {
	readHouseSeed,
	readEditedOccupancy,
	createBodyPlacementDoc,
	type BodyModelNode,
	type OccupancyEdits
} from '../../../lib/world/architecture-graph';
import { structuralSystems } from '../../../lib/world/architecture-structure';
import {
	latticeChoices,
	parcelSubdivisionChoices,
	planGridChoices,
	type ArchitectureSite,
	type ParcelSubdivision
} from '../../../lib/world/architecture-site';
import { defaultLattice, defaultPlanGrid, defaults } from '../../../config/module-study';
import { readStudyPreset, type StudyState } from './example';
import { recordStudyEdits } from './study-edits';
import type { StudySession } from './interaction';
import { readStudyGeometry } from './projection';
import { readCanonicalOccupied, runOccupiedStudy } from './study-execution';
import { readStudyDiagnostic } from './study-editor';
import {
	createStudyDoc,
	readStudyParameters,
	resetStudyGrowth,
	setStudyParameter,
	type StudyParameters
} from './study-graph';
import { createStudyRunner, readExecutionKey } from './study-runner';
import { createStudyPlan, readStudySite } from './study-site';
import { clampStudyStoreys, createStoreyCaps } from './study-height';
import { generateStudyHouse } from './study-random-house';
import { encodeKey } from '../../../lib/core/ref';
import { readStudyFocus } from './study-camera';
import type { Bounds3 } from '../../../lib/core/geometry';
import { readLoopCenter } from '../../../lib/domain/address-space';

/** Subdivision choices of a carrier grid, led by none. */
export const subdivisions = ['none', ...parcelSubdivisionChoices] as const;
const initialParameters: StudyParameters = {
	lattice: defaultLattice,
	storeys: defaults.defaultStoreys,
	basement: false,
	steps: defaults.defaultGrowthSteps,
	suggestions: true,
	system: structuralSystems.ids[0]
};
const choices = { lattices: latticeChoices, systems: structuralSystems.ids };

/** External inputs of the study pipeline and their kinds. */
export const studyInputs = (createStudyDoc(initialParameters).inputs ?? []).map(({ id, kind }) => ({
	id,
	kind: kind ?? id
}));

type SessionEdits = Readonly<{
	edits: OccupancyEdits;
	placed?: StudyState['placed'];
	counter: number;
	selection: Omit<StudySession, 'state'>;
}>;

type PlacementNode = Extract<BodyModelNode, { op: 'body-placement' }>;

function readPlacements(doc: GraphDoc): BodyPlacementParameters[] {
	return doc.nodes.flatMap((node) =>
		node.op === 'body-placement' && (node as PlacementNode).params?.version === 'body-model/1'
			? [(node as PlacementNode).params]
			: []
	);
}

type FrameNode = Extract<BodyModelNode, { op: 'body-frame' }>;

function readFrames(doc: GraphDoc): BodyFrameParameters[] {
	return doc.nodes.flatMap((node) =>
		node.op === 'body-frame' && (node as FrameNode).params?.version === 'body-model/1'
			? [(node as FrameNode).params]
			: []
	);
}

const editFrameId = (body: string) => encodeKey(['module-study', 'frame', body]);

function usedFrames(
	frames: readonly BodyFrameParameters[],
	placements: readonly BodyPlacementParameters[]
) {
	const byId = new Map(frames.map((frame) => [frame.frame, frame]));
	const used = placements.map(({ frame }) => frame);
	for (const id of used) {
		const frame = byId.get(id);
		if (frame && !used.includes(frame.parent)) used.push(frame.parent);
	}
	return frames.filter(({ frame }) => used.includes(frame));
}

const emptyEdits: OccupancyEdits = new Map();
const emptyState: StudyState = { occupancy: new Map(), placed: [], counter: 1 };

/** The live study: one graph document, one shared evaluator and the session built on its site.
 * The sidebar and the graph panel edit the same document. While the live graph fails, the
 * canonical wiring with the same settings keeps the stage running and the failure is reported. */
export class ModuleStudy {
	readonly #initialDoc = createStudyDoc(initialParameters);
	grid = $state<string>(defaultPlanGrid);
	subdivision = $state<ParcelSubdivision | 'none'>('none');
	doc = $state.raw<GraphDoc>(this.#initialDoc);
	readonly #runner = createStudyRunner();
	#generated =
		$state.raw<Readonly<{ house: ReturnType<typeof generateStudyHouse>; doc: GraphDoc }>>();
	readonly #generatedPlan = $derived.by(() => {
		const house = this.#generated?.house;
		if (house?.grid === this.grid && house.subdivision === this.#planSubdivision) return house;
	});
	readonly #generatedSite = $derived.by(() =>
		this.#generatedPlan?.lattice === this.lattice ? this.#generatedPlan : undefined
	);
	readonly #examples = new WeakMap<ArchitectureSite, ReturnType<typeof readStudyPreset>>();
	#sessions = $state.raw<
		Readonly<{
			key: string;
			manual?: SessionEdits;
			grown?: SessionEdits;
		}>
	>();

	readonly #requested = $derived(readStudyParameters(this.doc, initialParameters, choices));
	readonly lattice = $derived(this.#requested.lattice);
	readonly canSubdivide = $derived(
		planGridChoices.some(({ id, kind }) => id === this.grid && kind === 'carrier')
	);
	readonly #planSubdivision = $derived(
		this.canSubdivide && this.subdivision !== 'none' ? this.subdivision : undefined
	);
	readonly #plan = $derived({
		revision: `${this.grid}/${this.#planSubdivision ?? 'none'}`,
		value: this.#generatedPlan?.plan ?? createStudyPlan(this.grid, undefined, this.#planSubdivision)
	});
	/** Storey caps on this plan, measured once per lattice and basement choice. */
	readonly #capOf = $derived.by(() => {
		const cap = createStoreyCaps(this.#plan.value, choices.lattices);
		const generated = this.#generatedPlan;
		return (lattice: unknown, basement: boolean) =>
			generated && generated.lattice === lattice && generated.basement === basement
				? generated.cap
				: cap(lattice, basement);
	});
	/** Tallest address space the cell budget allows on this plan, lattice and basement. */
	readonly storeyCap = $derived(this.#capOf(this.lattice, this.#requested.basement ?? false));
	/** The document with every address node's height clamped to its cap. The stage, the
	 * sidebar, the graph editor and the export all read it. */
	readonly effectiveDoc = $derived(clampStudyStoreys(this.doc, this.#capOf));
	readonly parameters = $derived(
		readStudyParameters(this.effectiveDoc, initialParameters, choices)
	);
	readonly basement = $derived(this.parameters.basement ?? false);
	readonly system = $derived(this.parameters.system);
	readonly suggestions = $derived(this.parameters.suggestions);
	readonly #steps = $derived(this.parameters.steps);
	readonly canonicalDoc = $derived(
		this.effectiveDoc === this.#initialDoc
			? this.#initialDoc
			: createStudyDoc(this.parameters, this.#generated?.house.growth)
	);
	readonly #canonical = $derived(
		this.effectiveDoc === this.canonicalDoc ||
			readExecutionKey(this.effectiveDoc) === readExecutionKey(this.canonicalDoc)
	);
	readonly #liveSite = $derived.by(() => {
		const house = this.#generatedSite;
		if (
			house &&
			this.#canonical &&
			house.storeys === this.parameters.storeys &&
			house.basement === this.basement
		)
			return { ok: true as const, value: house.site };
		return this.#runner.readSite(this.effectiveDoc, this.#plan, this.canonicalDoc);
	});
	readonly #rawSite = $derived.by(() => {
		const addressed = this.#liveSite.ok
			? this.#liveSite
			: this.#runner.readSite(this.canonicalDoc, this.#plan, this.canonicalDoc);
		if (!addressed.ok) throw new RangeError(addressed.message);
		return addressed.value;
	});
	readonly site = $derived(readStudySite(this.#rawSite, this.#plan.value, this.lattice));
	readonly #sessionKey = $derived(`${this.#plan.revision}/${this.lattice}`);
	readonly #mode = $derived(this.#steps > 0 ? 'grown' : 'manual');
	readonly #session = $derived(
		this.#sessions?.key === this.#sessionKey ? this.#sessions[this.#mode] : undefined
	);
	readonly #generatedPreset = $derived.by(() => {
		const house = this.#generatedSite;
		const mode = house?.growth.steps ? 'grown' : 'manual';
		if (mode === this.#mode) return house;
	});
	readonly #edits = $derived(this.#session?.edits ?? this.#generatedPreset?.edits ?? emptyEdits);
	readonly #presetSite = $derived.by(() => {
		if (this.#mode === 'grown' || this.#generatedPreset) return undefined;
		// The carrier preset contains only above-grade bays and has no placed connections.
		if (
			this.#canonical &&
			this.parameters.storeys === defaults.defaultStoreys &&
			(!this.basement || this.#plan.value.kind === 'carrier')
		)
			return this.#rawSite;
		// Preset ownership is allocated at its design height, even when the view is clipped.
		const presetDoc = (doc: GraphDoc) =>
			setStudyParameter(
				setStudyParameter(doc, 'storeys', Math.min(defaults.defaultStoreys, this.storeyCap)),
				'basement',
				false
			);
		const doc = presetDoc(this.effectiveDoc);
		const canonical = presetDoc(this.canonicalDoc);
		const addressed = this.#runner.readSite(doc, this.#plan, canonical);
		return addressed.ok ? addressed.value : this.#rawSite;
	});
	readonly #presetData = $derived.by(() => {
		const site = this.#presetSite;
		if (!site) return undefined;
		let preset = this.#examples.get(site);
		if (!preset) {
			preset = readStudyPreset(readStudySite(site, this.#plan.value, this.lattice));
			this.#examples.set(site, preset);
		}
		return preset;
	});
	readonly #preset = $derived.by((): StudyState => {
		const house = this.#generatedPreset;
		return house
			? { occupancy: house.base, placed: house.run.placed, counter: house.counter }
			: (this.#presetData?.state ?? emptyState);
	});
	readonly #manualEdits = $derived(this.#mode === 'manual' ? this.#edits : emptyEdits);
	readonly #growthEdits = $derived(this.#mode === 'grown' ? this.#edits : emptyEdits);
	readonly #manualSeed = $derived(
		readEditedOccupancy(this.#rawSite.space, this.#preset.occupancy, this.#manualEdits)
	);
	readonly #placed = $derived(this.#session?.placed ?? this.#preset.placed);
	readonly #bindings = $derived({
		plan: this.#plan,
		occupancy: this.#runner.bind(
			this.#manualSeed,
			this.#manualEdits.size ? undefined : [this.#rawSite, this.#preset]
		),
		edits: this.#runner.bind(this.#growthEdits),
		placed: this.#runner.bind(this.#placed)
	});
	readonly #canonicalOccupied = $derived.by(() => {
		const presetBodies =
			this.#canonical &&
			this.#rawSite === this.#presetSite &&
			this.#rawSite.lattice.basementLevel === undefined &&
			!this.#manualEdits.size
				? this.#presetData?.bodies
				: undefined;
		return readCanonicalOccupied(
			this.#rawSite,
			this.#manualSeed,
			this.#growthEdits,
			this.#steps,
			presetBodies,
			this.#generated?.house.growth
		);
	});
	readonly #liveRun = $derived.by(() => {
		const generated = this.#generated;
		if (this.effectiveDoc === generated?.doc && this.#generatedPreset && !this.#session)
			return { ok: true as const, value: generated.house.run };
		return this.#readRun(this.effectiveDoc);
	});
	readonly run = $derived.by(() => {
		const evaluated = this.#liveRun.ok ? this.#liveRun : this.#readRun(this.canonicalDoc);
		return evaluated.ok ? evaluated.value : undefined;
	});
	/** The graph's actual occupancy also drives drawing, picking and placement. */
	readonly current: StudySession = $derived({
		...(this.#session?.selection ?? {}),
		state: {
			occupancy: this.run?.occupancy ?? this.#manualSeed,
			placed: this.run?.placed ?? this.#placed,
			counter: this.#session?.counter ?? this.#preset.counter
		}
	});
	readonly #occupancy = $derived(this.current.state.occupancy);
	readonly #bodies = $derived(this.run?.bodies);
	readonly geometry = $derived(
		readStudyGeometry(this.site, this.#occupancy, this.#bodies, this.run?.foundations)
	);
	#focus: Bounds3 | undefined;
	/** What the camera frames: the occupied bodies plus a margin (#221). While their extent stays
	 * the same this is the same object, so an edit does not reset the reader's orbit. */
	readonly focus = $derived.by(() => {
		const next = readStudyFocus(this.site, this.#occupancy, this.geometry.foundations);
		if (JSON.stringify(next) !== JSON.stringify(this.#focus)) this.#focus = next;
		return this.#focus;
	});
	readonly diagnostics = $derived.by(() => {
		if (!this.#liveSite.ok) return [readStudyDiagnostic(this.#liveSite)];
		return this.#liveRun.ok ? [] : [readStudyDiagnostic(this.#liveRun)];
	});

	readonly bodyId = $derived(this.current.selected ?? this.geometry.bodies[0]?.id);
	readonly bodyShape = $derived(
		readPlacements(this.doc).find(({ body }) => body === this.bodyId) ?? bodyPlacementDefaults
	);

	readonly bodyFrame = $derived(
		readFrames(this.doc).find(({ frame }) => frame === this.bodyShape.frame)
	);

	setBodyShape(shape: Pick<BodyPlacementParameters, 'fill' | 'setbackM'>) {
		this.#setBodyPlacement(shape, readFrames(this.doc));
	}

	setBodyFrame(change: Partial<Pick<BodyFrameParameters, 'offsetM' | 'yawRad'>>) {
		const body = this.geometry.bodies.find(({ id }) => id === this.bodyId);
		if (!body) return;
		const editable = this.bodyFrame ?? {
			frame: editFrameId(body.id),
			parent: worldBodyFrame.frame,
			pivotM: readLoopCenter(body.patches.flatMap(({ loop }) => loop)),
			offsetM: worldBodyFrame.originM,
			yawRad: worldBodyFrame.yawRad
		};
		const next = { ...editable, ...change };
		const frames = readFrames(this.doc);
		const index = frames.findIndex(({ frame }) => frame === next.frame);
		if (index < 0) frames.push(next);
		else frames[index] = next;
		const identity =
			next.frame === editFrameId(body.id) &&
			next.yawRad === worldBodyFrame.yawRad &&
			next.offsetM.every((value) => value === 0);
		this.#setBodyPlacement({ frame: identity ? worldBodyFrame.frame : next.frame }, frames);
	}

	#setBodyPlacement(
		shape: Partial<BodyPlacementParameters>,
		frames: readonly BodyFrameParameters[]
	) {
		const body = this.bodyId;
		if (body === undefined) return;
		const placements = readPlacements(this.doc);
		const index = placements.findIndex((entry) => entry.body === body);
		const next = { ...this.bodyShape, ...shape, body };
		if (
			index < 0 &&
			next.frame === worldBodyFrame.frame &&
			next.profile === bodyPlacementDefaults.profile &&
			next.setbackM === bodyPlacementDefaults.setbackM &&
			next.fill.every((ratio, axis) => ratio === bodyPlacementDefaults.fill[axis])
		)
			return;
		if (index < 0) placements.push(next);
		else placements[index] = next;
		this.doc = createBodyPlacementDoc(this.doc, placements, usedFrames(frames, placements));
	}
	#readRun(doc: GraphDoc) {
		return this.#runner.readRun(doc, this.#bindings, () => {
			if (!this.#canonical) return;
			try {
				const occupied = this.#canonicalOccupied;
				if (!occupied) return;
				return runOccupiedStudy(occupied, this.#placed, {
					system: this.system,
					suggestions: this.suggestions
				});
			} catch {
				// The graph driver owns failure addresses and canonical fallback diagnostics.
				return;
			}
		});
	}

	setSession({ state, ...selection }: StudySession) {
		const sessions = this.#sessions?.key === this.#sessionKey ? this.#sessions : {};
		const previous = this.current.state;
		if (state.occupancy !== previous.occupancy) {
			const owners = [...state.occupancy.values()];
			const placements = readPlacements(this.doc);
			const kept = placements.filter(({ body }) => owners.includes(body));
			if (kept.length !== placements.length)
				this.doc = createBodyPlacementDoc(this.doc, kept, usedFrames(readFrames(this.doc), kept));
		}
		this.#sessions = {
			...sessions,
			key: this.#sessionKey,
			[this.#mode]: {
				selection,
				edits: recordStudyEdits(
					this.#edits,
					previous.occupancy,
					state.occupancy,
					this.#rawSite.space
				),
				placed: state.placed === previous.placed ? this.#session?.placed : state.placed,
				counter: state.counter
			}
		};
	}

	get appliedSeed() {
		return this.#generated?.house.seed;
	}

	generateHouse(seed: string) {
		if (
			this.#generated?.doc === this.doc &&
			this.appliedSeed === readHouseSeed(seed) &&
			!this.#session
		)
			return;
		const house = generateStudyHouse(seed);
		const doc = createStudyDoc(
			{
				lattice: house.lattice,
				storeys: house.storeys,
				basement: house.basement,
				steps: house.growth.steps,
				suggestions: house.suggestions,
				system: house.run.system
			},
			house.growth
		);
		this.#generated = { house, doc };
		this.grid = house.grid;
		this.subdivision = house.subdivision ?? 'none';
		this.doc = doc;
		this.#sessions = undefined;
	}

	reset() {
		this.doc = createBodyPlacementDoc(this.doc, []);
		if (this.#sessions?.key !== this.#sessionKey) return;
		this.#sessions = { ...this.#sessions, [this.#mode]: undefined };
	}

	#clearGeneratedPlan() {
		const generated = this.#generated;
		if (!generated) return;
		this.#generated = undefined;
		this.#sessions = undefined;
		this.doc = resetStudyGrowth(this.doc);
	}

	setGrid(value: string | number) {
		const next = planGridChoices.find((choice) => choice.id === value)?.id;
		if (next && next !== this.grid) {
			this.#clearGeneratedPlan();
			this.doc = createBodyPlacementDoc(this.doc, []);
			this.grid = next;
		}
	}

	setSubdivision(value: string | number) {
		const next = subdivisions.find((choice) => choice === value);
		if (next && next !== this.subdivision) {
			this.#clearGeneratedPlan();
			this.doc = createBodyPlacementDoc(this.doc, []);
			this.subdivision = next;
		}
	}

	setParameter<K extends keyof StudyParameters>(key: K, value: StudyParameters[K]) {
		this.doc = setStudyParameter(this.doc, key, value);
	}

	/** The one height control: sets the address space and, while the tower grows, its growth. */
	setStoreys(value: number) {
		const storeys = Math.min(value, this.storeyCap);
		const doc = setStudyParameter(this.doc, 'storeys', storeys);
		this.doc = this.parameters.steps > 0 ? setStudyParameter(doc, 'steps', storeys) : doc;
	}

	/** Grows the tower up to the current height, or returns to the manual preset. */
	setGrowth(grow: boolean) {
		this.doc = createBodyPlacementDoc(this.doc, []);
		this.setParameter('steps', grow ? this.parameters.storeys : 0);
	}

	setLattice(value: string | number) {
		const next = latticeChoices.find((choice) => choice === value);
		if (next && next !== this.lattice) {
			this.doc = createBodyPlacementDoc(this.doc, []);
			this.setParameter('lattice', next);
		}
	}

	setSystem(value: string | number) {
		const next = structuralSystems.ids.find((id) => id === value);
		if (next) this.setParameter('system', next);
	}
}
