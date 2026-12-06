import { bounds } from '$lib/core/geometry';
import type { GraphDoc } from '$lib/core/dataflow';
import { readLoopCenter } from '$lib/domain/address-space';
import { readBodyFramePoint, worldBodyFrame } from '$lib/domain/module-body';
import type { BodyState } from '$lib/world/architecture-graph';
import { structuralSystems } from '$lib/world/architecture-structure';
import { createStudyRunner } from '$lib/world/architecture-studies';
import { latticeChoices, type PlanInput } from '$lib/world/architecture-site';
import type { Drawable } from '$lib/scene/surface';
import { clickConnection, clickModule } from './interaction';
import { pickStudy } from './pick';
import { projectStudy } from './projection';
import { readAddressFitElevation, readStudyFit, readStudyFocus } from './study-camera';
import { readStudyDiagnostic } from './study-editor';
import { readStudyParameters, setEditorParameter } from './study-graph';
import { applyLimitedChange, limitNumberEdit } from './study-limits';
import { initialParameters, studyInputs } from './study-defaults';
import { ModuleStudy } from './study-session';
import { readStudySite } from './study-site';
import type {
	StudyAction,
	StudyCheckpoint,
	StudyDisplay,
	StudyLimitEdit,
	StudyRequest,
	StudyReply,
	StudySessionRequest,
	StudySnapshot
} from './study-wire';

type Execution =
	| (Omit<Extract<StudyReply, { ok: true }>, 'drawList'> & { drawables: readonly Drawable[] })
	| Omit<Extract<StudyReply, { ok: false }>, 'drawList'>;

const radiansPerDegree = Math.PI / 180;
const inputKinds = new Map(studyInputs.map(({ id, kind }) => [id, kind]));
function validateLimit({ startValue, targetValue, step }: StudyLimitEdit) {
	if (
		!Number.isFinite(startValue) ||
		!Number.isFinite(targetValue) ||
		!(Number.isFinite(step) && step > 0) ||
		Math.abs(targetValue - startValue) / step > Number.MAX_SAFE_INTEGER
	)
		throw new RangeError('The transform needs finite bounds and a positive step.');
}

type BuildEdit = { from: number; build: (value: number) => GraphDoc };

function readEdit(study: ModuleStudy, { target }: StudyLimitEdit): BuildEdit | undefined {
	if (study.bodyId !== target.nodeId) return;
	const { fill, setbackM } = study.bodyShape;
	const { offsetM = worldBodyFrame.originM, yawRad = worldBodyFrame.yawRad } =
		study.bodyFrame ?? {};
	switch (target.parameterId) {
		case 'setbackM':
			return { from: setbackM, build: (value) => study.readShapeDoc({ fill, setbackM: value }) };
		case 'yaw':
			return {
				from: yawRad / radiansPerDegree,
				build: (value) => study.readFrameDoc({ yawRad: value * radiansPerDegree })
			};
		case 'fill/0':
		case 'fill/1':
		case 'fill/2': {
			const axis = Number(target.parameterId.at(-1));
			return {
				from: fill[axis],
				build(value) {
					const next: [number, number, number] = [...fill];
					next[axis] = value;
					return study.readShapeDoc({ setbackM, fill: next });
				}
			};
		}
		case 'offset/0':
		case 'offset/1': {
			const axis = Number(target.parameterId.at(-1));
			return {
				from: offsetM[axis],
				build(value) {
					const next: [number, number, number] = [...offsetM];
					next[axis] = value;
					return study.readFrameDoc({ offsetM: next });
				}
			};
		}
	}
}

function apply(study: ModuleStudy, action: StudyAction) {
	switch (action.kind) {
		case 'house':
			study.generateHouse(action.seed);
			break;
		case 'limit': {
			const { edit } = action;
			validateLimit(edit);
			const setting = readEdit(study, edit);
			if (setting)
				return study.setLimited(setting.from, edit.targetValue, edit.step, setting.build);
			break;
		}
		case 'graph-edit':
			study.setDoc(
				applyLimitedChange(
					study.effectiveDoc,
					action.change,
					inputKinds,
					(candidate) => study.isValid(candidate),
					study.graphNodes
				)
			);
			break;
		case 'doc':
			study.setDoc(action.doc);
			break;
		case 'pick': {
			const {
				site,
				current,
				geometry: { bodies, growth }
			} = study;
			const connecting = action.tool === 'connection';
			const hit = pickStudy(action.ray, bodies, connecting ? [] : growth, connecting);
			study.setSession(
				connecting ? clickConnection(site, current, hit) : clickModule(site, current, hit)
			);
			break;
		}
		case 'grid':
			study.setGrid(action.value);
			break;
		case 'subdivision':
			study.setSubdivision(action.value);
			break;
		case 'lattice':
			study.setLattice(action.value);
			break;
		case 'storeys':
			study.setStoreys(action.value);
			break;
		case 'growth':
			study.setGrowth(action.value);
			break;
		case 'parameter':
			study.setParameter(action.key, action.value);
			break;
		case 'reset':
			study.reset();
			break;
	}
}

function project(study: ModuleStudy, { guide, tool }: StudyDisplay) {
	const { site, run, geometry, current, markedBodyId, system, parameters } = study;
	return run
		? projectStudy(
				site,
				run,
				{
					system,
					guide,
					connecting: tool === 'connection',
					generated: parameters.steps > 0,
					envelope: true,
					selected: markedBodyId,
					picked: current.picked,
					rejected: current.rejected
				},
				geometry
			)
		: [];
}

function readPreview(study: ModuleStudy, drawables: readonly Drawable[]): StudySnapshot['preview'] {
	const { bodyId, bodyFrame } = study;
	const body = study.geometry.bodies.find(({ id }) => id === bodyId);
	if (!body) return;
	const extent = bounds(body.patches.flatMap(({ inset }) => inset));
	if (!extent) return;
	const parent = bodyFrame
		? (Object.values(study.graphNodes ?? {}).find((result) =>
				(result as BodyState | undefined)?.frames?.has(bodyFrame.parent)
			) as BodyState | undefined)
		: undefined;
	const frame = (bodyFrame && parent?.frames?.get(bodyFrame.parent)) ?? worldBodyFrame;
	const pivot = bodyFrame
		? readBodyFramePoint(frame, [
				bodyFrame.pivotM[0] + bodyFrame.offsetM[0],
				bodyFrame.pivotM[1] + bodyFrame.offsetM[1],
				bodyFrame.pivotM[2] + bodyFrame.offsetM[2]
			])
		: readLoopCenter(body.patches.flatMap(({ loop }) => loop));
	return {
		bounds: extent,
		pivot,
		parentYaw: frame.yawRad,
		bodyYaw: frame.yawRad + (bodyFrame?.yawRad ?? 0),
		ids: drawables
			.filter(({ id }) => id === `module/${body.id}` || id === `basement/${body.id}`)
			.map(({ id }) => id)
	};
}

function readEditorResults(results: ModuleStudy['graphNodes']) {
	if (!results) return;
	// Only recipe choices are rendered in the editor. Other outputs can contain address APIs.
	return Object.fromEntries(
		Object.entries(results).flatMap(([node, result]) => {
			if (!result || typeof result !== 'object') return [];
			const { choices, core, selection } = result as Record<string, unknown>;
			return choices !== undefined || core !== undefined || selection !== undefined
				? [[node, { choices, core, selection }]]
				: [];
		})
	);
}

function readDrawState(study: ModuleStudy, view: StudyDisplay) {
	const { site, geometry, run, bodyId, bodyFrame, current } = study;
	const key = [
		site,
		geometry,
		run,
		view.guide,
		view.tool,
		bodyId,
		bodyFrame,
		study.markedBodyId,
		current.selected,
		current.picked,
		current.rejected,
		study.system,
		study.parameters.steps > 0
	];
	return { site, geometry, key };
}

function sameDrawKey(a: readonly unknown[], b?: readonly unknown[]) {
	return b !== undefined && a.every((value, i) => value === b[i]);
}

/** One executor owns graph revisions and session state. It runs in the worker or in fallback. */
export function createStudyExecutor() {
	const study = new ModuleStudy();
	const runner = createStudyRunner();
	let appliedActionId = 0;
	let drawRevision = 0;
	let drawKey: readonly unknown[] | undefined;
	let currentView: StudyDisplay | undefined;
	let cached:
		| {
				key: readonly unknown[];
				drawables: readonly Drawable[];
				preview: StudySnapshot['preview'];
				fit: StudySnapshot['fit'];
		  }
		| undefined;

	function checkpoint(view: StudyDisplay): StudyCheckpoint {
		return { state: study.readState(), view, appliedActionId, drawRevision };
	}

	function reviseDraw(key: readonly unknown[]) {
		if (!sameDrawKey(key, drawKey)) drawRevision++;
		drawKey = key;
	}

	function readSession({ revision, session }: StudySessionRequest) {
		const { actions, view, restore } = session;
		if (!currentView && restore) {
			study.restore(restore.state);
			({ view: currentView, appliedActionId, drawRevision } = restore);
			drawKey = readDrawState(study, currentView).key;
		}
		currentView = view;
		let limitedValue: number | undefined;
		for (const { id, action } of actions) {
			if (id <= appliedActionId) continue;
			if (action.kind === 'pick') {
				// Earlier actions in this request may already have changed the hit geometry.
				reviseDraw(readDrawState(study, view).key);
				if (action.displayedRevision === drawRevision && action.tool === view.tool)
					apply(study, action);
			} else {
				limitedValue = apply(study, action);
			}
			appliedActionId = id;
		}
		const { site, geometry, key } = readDrawState(study, view);
		reviseDraw(key);
		if (!cached || !sameDrawKey(key, cached.key)) {
			const drawables = project(study, view);
			const focus = readStudyFocus(site, geometry, view.guide, true);
			cached = {
				key,
				drawables,
				preview: readPreview(study, drawables),
				fit: readStudyFit(focus, readAddressFitElevation(focus, geometry, view.guide))
			};
		}
		const retainDrawList = session.drawRevision === drawRevision ? (true as const) : undefined;
		const snapshot: StudySnapshot = {
			drawRevision,
			doc: study.doc,
			effectiveDoc: study.effectiveDoc,
			canonicalDoc: study.canonicalDoc,
			grid: study.grid,
			subdivision: study.subdivision,
			canSubdivide: study.canSubdivide,
			parameters: study.parameters,
			storeyCap: study.storeyCap,
			bodyId: study.bodyId,
			bodyShape: study.bodyShape,
			bodyFrame: study.bodyFrame,
			preview: cached.preview,
			graphNodes: readEditorResults(study.graphNodes),
			appliedSeed: study.appliedSeed,
			fit: cached.fit
		};
		return {
			revision,
			appliedActionId,
			checkpoint: checkpoint(view),
			ok: true as const,
			drawables: retainDrawList ? [] : cached.drawables,
			retainDrawList,
			limitedValue,
			diagnostic: study.diagnostics[0] ?? null,
			snapshot
		};
	}

	return (request: StudyRequest): Execution => {
		try {
			if (request.intent === 'session') return readSession(request);
			if (request.intent === 'house') {
				return readSession({
					revision: request.revision,
					intent: 'session',
					session: {
						actions: [{ id: appliedActionId + 1, action: { kind: 'house', seed: request.seed } }],
						view: { guide: false, tool: 'module' }
					}
				});
			}
			const { bindings, revision } = request;
			let doc = request.doc;
			let limitedValue: number | undefined;
			if (request.intent === 'limit') {
				const { edit } = request;
				validateLimit(edit);
				const candidate = (value: number) =>
					setEditorParameter(doc, edit.target.nodeId, edit.target.parameterId, value);
				limitedValue = runner.readRun(doc, bindings).ok
					? limitNumberEdit(
							edit.startValue,
							edit.targetValue,
							edit.step,
							(value) => runner.readRun(candidate(value), bindings).ok
						)
					: edit.targetValue;
				doc = candidate(limitedValue);
			}
			const run = runner.readRun(doc, bindings);
			if (!run.ok)
				return { revision, appliedActionId, ok: false, diagnostic: readStudyDiagnostic(run) };
			const plan = bindings.plan.value as PlanInput;
			const settings = readStudyParameters(doc, initialParameters, {
				lattices: latticeChoices,
				systems: structuralSystems.ids
			});
			const addressed = runner.readSite(doc, bindings.plan);
			if (!addressed.ok)
				return { revision, appliedActionId, ok: false, diagnostic: readStudyDiagnostic(addressed) };
			const site = readStudySite(addressed.value, plan, settings.lattice);
			const drawables = projectStudy(site, run.value, {
				system: settings.system,
				guide: false,
				generated: settings.steps > 0
			});
			return { revision, appliedActionId, ok: true, drawables, limitedValue, diagnostic: null };
		} catch (error) {
			// A partial batch may have changed the session without publishing its new geometry.
			drawKey = undefined;
			drawRevision++;
			return {
				revision: request.revision,
				appliedActionId,
				checkpoint: currentView && checkpoint(currentView),
				ok: false as const,
				diagnostic: {
					code: 'study-execution',
					message: error instanceof Error ? error.message : String(error)
				}
			};
		}
	};
}
