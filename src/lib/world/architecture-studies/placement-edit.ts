import type { GraphDoc } from '../../core/dataflow';
import type { BodyFrameParameters, BodyPlacementParameters } from '../../domain/module-body';
import { createEditedPlacementDoc, readBodyPlacementEdit } from '../architecture-graph';
import { studyPlacementOp } from './study-layout';

export function readStudyPlacementEdit(
	doc: GraphDoc,
	body: string,
	results?: Readonly<Record<string, unknown>>
) {
	return readBodyPlacementEdit(doc, body, results, studyPlacementOp.id);
}

export function createEditedStudyPlacementDoc(
	doc: GraphDoc,
	body: string,
	change: Partial<Omit<BodyPlacementParameters, 'body'>>,
	frame?: BodyFrameParameters,
	results?: Readonly<Record<string, unknown>>
) {
	return createEditedPlacementDoc(doc, body, change, frame, results, studyPlacementOp.id);
}
