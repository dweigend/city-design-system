/** Module: Edits and reads live house scenes through the headless house engine. */
export {
	/** Opens an empty scene or loads a detached document using the supplied site context options. */
	createScene
} from './scene';
export type {
	/** Live scene editor and JSON document owner. */
	SceneHandle,
	/** Detached document and ordered house builds. */
	SceneReading,
	/** Live house editor with build and document reads. */
	HouseHandle,
	/** Live user part editor, optionally narrowed to its kind. */
	PartHandle
} from './types';
