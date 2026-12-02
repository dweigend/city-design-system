export type ValleyProjectionStage =
	| 'reachFrame'
	| 'terrainField'
	| 'waterUnion'
	| 'sectionCuts'
	| 'groundMesh'
	| 'earthSides'
	| 'tributaryStrokes'
	| 'PlaceableObject.create';

export type RecordTiming = (stage: ValleyProjectionStage, milliseconds: number) => void;

export function time<T>(
	record: RecordTiming | undefined,
	stage: ValleyProjectionStage,
	run: () => T
) {
	if (!record) return run();
	const start = performance.now();
	const result = run();
	record(stage, performance.now() - start);
	return result;
}
