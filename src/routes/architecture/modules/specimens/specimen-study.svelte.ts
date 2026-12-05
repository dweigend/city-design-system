import type { GraphDoc } from '../../../../lib/core/dataflow';
import { bounds, type Bounds3 } from '../../../../lib/core/geometry';
import { projectExternalStair } from '../../../../lib/scene/architecture-projection';
import type { ViewFit } from '../../../../lib/scene/stage';
import type { Drawable } from '../../../../lib/scene/surface';
import type { ExternalStairFigure } from '../../../../lib/world/architecture-graph';
import { projectStudy, readStudyGeometry, type StudyView } from '../projection';
import { readStudyFocus } from '../study-camera';
import { readStudyDiagnostic } from '../study-editor';
import { setNodeParameter } from '../study-graph';
import { finishSpecimenDrawables } from './finish';
import { prepareSpecimen, type SpecimenRun } from './run';
import type { StudySpecimen } from './specimen';

const stairNode = 'external-stair';

function record(value: unknown): Readonly<Record<string, unknown>> {
	return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

/** The camera frames the massing and the whole stair, with the specimen's margin. */
function readSpecimenFocus(
	specimen: StudySpecimen,
	massing: Bounds3 | undefined,
	run: SpecimenRun | undefined
): Bounds3 | undefined {
	const { focus } = specimen.camera;
	if (focus) return { min: [focus.min[0], focus.min[1], focus.min[2]], max: [focus.max[0], focus.max[1], focus.max[2]] };
	const pad = specimen.camera.marginM;
	const stair = run?.route && bounds(run.route);
	const all = [massing, stair].filter((box): box is Bounds3 => box !== undefined);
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
	readonly hasStairControls = $derived(this.#stairNode !== undefined);
	readonly #stair = $derived(record(this.#stairNode?.params));
	readonly figure = $derived((this.#stair.figure as ExternalStairFigure) ?? 'straight');
	readonly plinth = $derived(this.#stair.plinth === true);
	readonly rail = $derived(this.#stair.rail === true);

	readonly #view: StudyView = { system: 'stack', suggestions: false, guide: false };
	readonly drawables = $derived.by((): Drawable[] => {
		const run = this.run;
		if (!run) return [];
		const { site, occupancy, placed } = run;
		const geometry = {
			...readStudyGeometry(site, occupancy, undefined, run.foundations),
			growth: []
		};
		const state = { occupancy, placed, counter: 1 };
		const view = { ...this.#view, system: this.specimen.system };
		return [
			...finishSpecimenDrawables(projectStudy(site, state, view, run, geometry), this.specimen),
			...(run.stair ? projectExternalStair(run.stair, this.specimen.stair?.tone) : [])
		];
	});

	#focus: Bounds3 | undefined;
	readonly fit = $derived.by((): ViewFit => {
		const run = this.run;
		const { site, occupancy } = run ?? this.#prepared;
		const massing = readStudyFocus(site, occupancy, run?.foundations);
		const next = readSpecimenFocus(this.specimen, massing, run);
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

	reset() {
		this.doc = this.canonicalDoc;
	}
}
