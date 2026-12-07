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
	/** Fits a deck, tube or stair between two ports or returns the rejection reason. */
	fitBodySpan,
	/** Checks that an end ring lies in a port plane and fits its opening. */
	hasSpanPortFit,
	/** Projects a point along the span axis onto a port plane. */
	readSpanEnd,
	/** Fits the horizontal span axis within the stock reach and facing limits. */
	readSpanAxis,
	/** Reads the floor threshold of a span port. */
	readSpanThreshold,
	/** Builds the oriented faces between matching span end rings. */
	readSpanLoft,
	/** Minimum, maximum, default and step for span reach in meters. */
	spanReach,
	/** Supported physical span modes. */
	spanModes,
	/** Dimensions and tolerances for deck, tube and stair span stock. */
	spanStock
} from './span';

export {
	/** Turns fitted span stock into world-space material, clearance and seat geometry. */
	buildSpanStock,
	/** Checks whether two convex solids overlap beyond the span tolerance. */
	hasSpanOverlap
} from './span-stock';
