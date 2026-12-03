/** Module: Creates, bounds and moves objects with role slots, metric footprints and anchors. */
export {
	/** Placeable geometry with ordered slots, parts and anchors. */
	PlaceableObject,
	/** Returns detached world bounds of the parts in meters. */
	bounds,
	/** Checks whether a mesh came from a validated placeable object. */
	hasMeshBuffers,
	/** Rotates about the world Z axis in radians, then translates in meters. */
	move,
	/** Copies metric mesh coordinates and triangle indices into detached transfer buffers. */
	readMeshBuffers
} from './object';
export type {
	/** A named metric attachment with a unit normal and an optional unit transverse. */
	Anchor,
	/** Ground dimensions in meters along the object's local axes. */
	Footprint,
	/** One shape with an object-local identity and a named slot. */
	Part,
	/** Metric geometry in XY ground and Z up. */
	Shape
} from './object';

/** Creates the fixed house fixture in meters, with detached parts and anchors. */
export { example as houseExample } from './house-example';
/** Resolves the planar ring and heights used to extrude a box or prism. */
export { resolveExtrusionProfile } from './extrusion';

export {
	createObjectPort,
	objectPortVersion,
	moveObjectPort,
	readPortPoint,
	type ObjectPort,
	type PortFrame
} from './port';
