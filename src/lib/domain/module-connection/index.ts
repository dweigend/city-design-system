/** Module: Fits an ordered catalog of solid connections to addressed module ports. */

export {
	/** Shared-face connector that can carry passage or load. */
	collar,
	/** Side-to-side passage over one empty gap cell. */
	gangway,
	/** Registered connection types in placement order. */
	connectionTypes
} from './catalog';
export {
	/** Binds one shared port lookup for a batch of fits on the same bodies. */
	createConnectionFitter,
	/** Fits a connection or gives its rejection reason. */
	fitConnection,
	/** Matches, checks, places and prunes connections through the same fitting rules. */
	moduleConnections,
	/** The order-independent identity of a port pair, shared across connection types. */
	readConnectionKey
} from './fit';
export type {
	/** Matching end loops of the lofted connector solid. */
	ConnectionGeometry,
	/** A registered connection type ID. */
	ConnectionKind,
	/** How the connector is used by a passage or load system. */
	ConnectionRole,
	/** Current address space, reservations and module bodies. */
	ConnectionSite,
	/** A placed or suggested connector between two port addresses. */
	ConnectionSpec,
	/** A catalog entry's role, candidate pairs, geometry and clearance. */
	ConnectionType,
	/** Successful geometry and role, or a rejection with its reason. */
	FitResult,
	/** A connection specification paired with a successful fit. */
	FittedConnection,
	/** Two oriented ports in fit order. */
	PortPair
} from './types';

export type {
	/** Straight circulation link fitted between two addressed apertures. */
	SpanParameters,
	/** Vertical load member from an actual seat to a named bearing below. */
	SupportParameters
} from './span';

export {
	fitBodySpan,
	hasSpanPortFit,
	readSpanEnd,
	readSpanLoft,
	spanReach,
	spanStock,
	hasSpanOverlap
} from './span';
