import type { GraphDoc, GraphNode } from '../../core/dataflow';
import { encodeKey } from '../../core/ref';
import {
	bodyPlacementDefaults,
	type BodyFrameParameters,
	type BodyPlacementParameters
} from '../../domain/module-body';
import {
	createEditedPlacementDoc,
	readFrameSharing,
	readBodyPlacementEdit,
	readPlacementChain,
	readPlacementInput
} from '../architecture-graph';
import { studyPlacementOp, type StudyPlacementEdits } from './study-layout';
import type { StudyLayout } from './study-recipe';

function layoutEdits(node?: GraphNode): Required<StudyPlacementEdits> {
	const params = node?.params as StudyPlacementEdits | undefined;
	return {
		placements: Array.isArray(params?.placements)
			? params.placements.filter(
					(entry: Pick<BodyPlacementParameters, 'body'>) => typeof entry?.body === 'string'
				)
			: [],
		frames: Array.isArray(params?.frames)
			? params.frames.filter((entry: BodyFrameParameters) => typeof entry?.frame === 'string')
			: []
	};
}

function readLayout(doc: GraphDoc, results?: Readonly<Record<string, unknown>>) {
	const { chain } = readPlacementChain(doc);
	const node = chain.find(({ op }) => op === studyPlacementOp.id);
	const layout = node && readPlacementInput<StudyLayout>(doc, node, 'layout', results);
	return { node, layout, edits: layoutEdits(node) };
}

export function readStudyPlacementEdit(
	doc: GraphDoc,
	body: string,
	results?: Readonly<Record<string, unknown>>
) {
	const explicit = readBodyPlacementEdit(doc, body);
	const { layout, edits } = readLayout(doc, results);
	const edit = edits.placements.find((entry) => entry.body === body);
	const placement = {
		...bodyPlacementDefaults,
		...layout?.placements.find((entry) => entry.body === body),
		...(edit && { seating: 'foundation' as const, ...edit }),
		...explicit.explicit,
		body
	};
	return {
		placement,
		frame:
			readBodyPlacementEdit(doc, body, placement.frame).frame ??
			edits.frames.find(({ frame }) => frame === placement.frame) ??
			layout?.frames?.find(({ frame }) => frame === placement.frame)
	};
}

function replaceByKey<T>(entries: readonly T[], next: T, matches: (entry: T) => boolean) {
	return entries.some(matches)
		? entries.map((entry) => (matches(entry) ? next : entry))
		: [...entries, next];
}

function readStudyFrameForEdit(
	doc: GraphDoc,
	body: string,
	frame: BodyFrameParameters,
	layout: StudyLayout | undefined,
	edits: Required<StudyPlacementEdits>,
	results?: Readonly<Record<string, unknown>>
) {
	const id = frame.frame;
	const shared =
		readFrameSharing(doc, body, id, results) ||
		[...(layout?.frames ?? []), ...edits.frames].some(({ parent }) => parent === id) ||
		[...(layout?.placements ?? []), ...edits.placements].some(
			(entry) => entry.body !== body && entry.frame === id
		);
	return shared ? { ...frame, frame: encodeKey([id, 'body-edit', body]) } : frame;
}

export function createEditedStudyPlacementDoc(
	doc: GraphDoc,
	body: string,
	change: Partial<Omit<BodyPlacementParameters, 'body'>>,
	frame?: BodyFrameParameters,
	results?: Readonly<Record<string, unknown>>
) {
	const { node, layout, edits } = readLayout(doc, results);
	const ownFrame = frame && readStudyFrameForEdit(doc, body, frame, layout, edits, results);
	if (ownFrame !== frame) change = { ...change, frame: ownFrame?.frame };
	frame = ownFrame;
	if (!node || readBodyPlacementEdit(doc, body).explicit)
		return createEditedPlacementDoc(doc, body, change, frame, results);

	const matches = (entry: { body: string }) => entry.body === body;
	const next = {
		seating: 'foundation' as const,
		...edits.placements.find(matches),
		...change,
		body
	};
	return {
		...doc,
		nodes: doc.nodes.map((entry) =>
			entry === node
				? {
						...node,
						params: {
							...(node.params as object | undefined),
							placements: replaceByKey(edits.placements, next, matches),
							...(frame && {
								frames: replaceByKey(edits.frames, frame, (entry) => entry.frame === frame.frame)
							})
						}
					}
				: entry
		)
	};
}
