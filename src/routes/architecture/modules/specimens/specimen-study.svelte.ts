import type { GraphDoc } from '../../../../lib/core/dataflow';
import { bounds, type Bounds3 } from '../../../../lib/core/geometry';
import { readModuleBodies } from '../../../../lib/domain/module-body';
import {
	projectExternalStair,
	projectSpecimenMassing
} from '../../../../lib/scene/architecture-projection';
import type { ViewFit } from '../../../../lib/scene/stage';
import type { Drawable } from '../../../../lib/scene/surface';
import type { ExternalStairFigure } from '../../../../lib/world/architecture-graph';
import { projectStudy, readStudyGeometry, type StudyView } from '../projection';
import { readStudyFocus } from '../study-camera';
import { readStudyDiagnostic } from '../study-editor';
import { setNodeParameter } from '../study-graph';
import { prepareSpecimen, type SpecimenRun } from './run';
import { readSpecimenMassing, type SpecimenExtraContext, type StudySpecimen } from './specimen';

const stairNode = 'external-stair';
const coreNode = 'core-dock';

function record(value: unknown): Readonly<Record<string, unknown>> {
	return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

/** The camera frames the massing, the whole stair and any extra focus, with the specimen's
 * margin. */
function readSpecimenFocus(
	specimen: StudySpecimen,
	massing: Bounds3 | undefined,
	run: SpecimenRun | undefined,
	extra?: Bounds3
): Bounds3 | undefined {
	const pad = specimen.camera.marginM;
	const stair = run?.route && bounds(run.route);
	const all = [massing, stair, extra].filter((box): box is Bounds3 => box !== undefined);
	if (!all.length) return undefined;
	const corners = all.flatMap(({ min, max }) => [min, max]);
	const box = bounds(corners);
	if (!box) return undefined;
	return {
		min: [box.min[0] - pad, box.min[1] - pad, box.min[2]],
		max: [box.max[0] + pad, box.max[1] + pad, box.max[2] + pad]
	};
}

/** One fixed test-house specimen on the study stage. The sidebar and graph panel edit the
 * same document. A failing document keeps the last good run and reports why. */
export class SpecimenStudy {
	readonly specimen: StudySpecimen;
	readonly canonicalDoc: GraphDoc;
	readonly #prepared: ReturnType<typeof prepareSpecimen>;
	doc = $state.raw<GraphDoc>() as GraphDoc;
	#lastGood: SpecimenRun | undefined;
	readonly #outcome = $derived.by(() => this.#prepared.evaluate(this.doc));

	constructor(specimen: StudySpecimen) {
		this.specimen = specimen;
		this.#prepared = prepareSpecimen(specimen);
		this.canonicalDoc = this.#prepared.doc;
		this.doc = this.canonicalDoc;
	}

	readonly run = $derived.by(() => {
		if (this.#outcome.ok) this.#lastGood = this.#outcome.value;
		return this.#lastGood;
	});
	readonly diagnostics = $derived(this.#outcome.ok ? [] : [readStudyDiagnostic(this.#outcome)]);
	readonly #stairNode = $derived(this.doc.nodes.find(({ op }) => op === stairNode));
	readonly hasReachControl = $derived.by(
		() =>
			this.specimen.core?.docks.some(({ compact }) => compact !== undefined) === true &&
			this.doc.nodes.some(({ op }) => op === coreNode)
	);
	readonly compact = $derived.by(() => {
		if (!this.hasReachControl) return false;
		const node = this.doc.nodes.find(({ op }) => op === coreNode);
		const smaller = readSpecimenMassing(this.#prepared.site, this.specimen, true).coreDock;
		const current = record(node?.params).docks;
		const variable = this.specimen.core?.docks.find((dock) => dock.compact)?.id;
		if (!Array.isArray(current) || !variable) return false;
		const dock: unknown = current.find((entry: unknown) => record(entry).id === variable);
		return (
			JSON.stringify(record(dock).columns) ===
			JSON.stringify(smaller?.docks.find(({ id }) => id === variable)?.columns)
		);
	});
	readonly hasStairControls = $derived(this.#stairNode !== undefined);
	readonly #stair = $derived(record(this.#stairNode?.params));
	readonly figure = $derived((this.#stair.figure as ExternalStairFigure) ?? 'straight');
	readonly plinth = $derived(this.#stair.plinth === true);
	readonly rail = $derived(this.#stair.rail === true);

	readonly #view: StudyView = { system: 'stack', suggestions: false, guide: false };
	readonly #geometry = $derived.by(() => {
		const run = this.run;
		if (!run) return undefined;
		return {
			...readStudyGeometry(run.site, run.occupancy, undefined, run.foundations),
			growth: []
		};
	});
	/** Read only by specimens with extra hooks; base specimens never build it. */
	readonly #extraContext = $derived.by((): SpecimenExtraContext | undefined => {
		const { extraDrawables, extraFocusBounds } = this.specimen;
		if (!extraDrawables && !extraFocusBounds) return undefined;
		const { site, occupancy } = this.run ?? this.#prepared;
		return {
			site,
			occupancy,
			bodies: this.#geometry?.bodies ?? readModuleBodies(site, occupancy)
		};
	});
	readonly #extraDrawables = $derived.by((): readonly Drawable[] => {
		const context = this.#extraContext;
		return (context && this.specimen.extraDrawables?.(context)) ?? [];
	});
	readonly drawables = $derived.by((): Drawable[] => {
		const run = this.run;
		const geometry = this.#geometry;
		const extra = this.#extraDrawables;
		if (!run || !geometry || this.specimen.hideBaseMassing) return [...extra];
		const { site, occupancy, placed } = run;
		const state = { occupancy, placed, counter: 1 };
		const view = { ...this.#view, system: this.specimen.system };
		const parts = projectStudy(site, state, view, run, geometry);
		const { massSlots } = this.specimen;
		return [
			...(massSlots ? projectSpecimenMassing(parts, geometry.bodies, massSlots, run.docks) : parts),
			...(run.stair ? projectExternalStair(run.stair, this.specimen.stair?.tone) : []),
			...extra
		];
	});

	#focus: Bounds3 | undefined;
	readonly fit = $derived.by((): ViewFit => {
		const run = this.run;
		const { site, occupancy } = run ?? this.#prepared;
		const hide = this.specimen.hideBaseMassing === true;
		const massing = hide ? undefined : readStudyFocus(site, occupancy, run?.foundations);
		const context = this.#extraContext;
		const extra = context && this.specimen.extraFocusBounds?.(context);
		const next = readSpecimenFocus(this.specimen, massing, hide ? undefined : run, extra);
		if (JSON.stringify(next) !== JSON.stringify(this.#focus)) this.#focus = next;
		const { bearingRad, elevationRad, fill, zoom } = this.specimen.camera;
		return {
			bearing: bearingRad,
			elevation: elevationRad,
			fill,
			zoom,
			...(this.#focus && { focus: this.#focus })
		};
	});

	/** Writes one parameter of the stair node, as the graph inspector does. */
	setStair(key: 'figure' | 'plinth' | 'rail' | 'widthM', value: unknown) {
		const node = this.#stairNode;
		if (node) this.doc = setNodeParameter(this.doc, node.id, key, value);
	}

	/** Switches the authored cantilever reach while keeping its docking socket and other edits. */
	setReach(compact: boolean) {
		const node = this.doc.nodes.find(({ op }) => op === coreNode);
		const alternate = readSpecimenMassing(this.#prepared.site, this.specimen, compact).coreDock;
		const current = record(node?.params).docks;
		if (!node || !alternate || !Array.isArray(current)) return;
		const variable = this.specimen.core?.docks.find((dock) => dock.compact)?.id;
		const mask = alternate.docks.find(({ id }) => id === variable)?.columns;
		if (mask)
			this.doc = setNodeParameter(
				this.doc,
				node.id,
				'docks',
				current.map((entry: unknown) =>
					record(entry).id === variable ? { ...record(entry), columns: mask } : entry
				)
			);
	}

	reset() {
		this.doc = this.canonicalDoc;
	}
}
