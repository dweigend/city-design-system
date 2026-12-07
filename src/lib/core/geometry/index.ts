/** Module: Provides metric vectors, bounds and polygon measurements. */

export {
	/** World coordinates are in meters. X and Y span the ground plane. Z is height. */
	type Vec2,
	/** Three-dimensional world point or vector in the same coordinate system as Vec2. */
	type Vec3,
	/** Inclusive axis-aligned world bounds in meters, with min at or below max on each axis. */
	type Bounds3,
	/** Checks the exact arity and finite components of a dense coordinate tuple. */
	isFiniteVector,
	/** Returns the detached sum of two meter vectors in meters. No mutation or input validation. */
	sum,
	/** Returns the detached difference to − from in meters. No mutation or input validation. */
	displacement,
	/** Returns a detached meter vector multiplied by a unitless factor. No mutation or input validation. */
	scaled,
	/** Returns the scalar dot product of two meter vectors in m². No mutation or input validation. */
	dotProduct,
	/** Returns the dot product of a vector with the displacement from one point to another. */
	measureOffsetDot,
	/** Returns the detached, right-handed cross product of two meter vectors in m². No mutation or validation. */
	crossProduct,
	/** Returns the sum of the oriented triangle cross products about the first vertex. */
	readLoopAreaVector,
	/** Returns a vector's Euclidean length in meters. No mutation or input validation. */
	length,
	/** Returns the Euclidean distance in meters between like-dimensional points. Does not mutate or validate. */
	distance,
	/** Returns the minimum XY distance in meters to the closed segment. A collapsed segment
	 * measures to its start point. Does not mutate or validate the points. */
	measurePointSegmentDistance,
	/** Arithmetic mean of the vertices in input order, in meters. Each vertex has equal weight,
	 * unlike an area centroid. Use before-sum where an existing calculation divides each term
	 * first: that order has different floating-point rounding. For empty input, before-sum
	 * returns the origin and after-sum returns NaN components. */
	readVertexMean,
	/** Returns a detached, unitless direction from a finite meter vector. Throws RangeError at zero. No mutation. */
	unitVector,
	/** Returns a detached linear point in meters at a unitless fraction (0 to 1 on the segment). No mutation or validation. */
	interpolation,
	/** Returns detached bounds of meter points, or undefined for an empty list. No mutation or validation. */
	bounds,
	/** Returns the detached axis extents of valid bounds in meters. No mutation or input validation. */
	size
} from './vectors';

export {
	/** Signed plan area in m² and area centroid in world meters, measured relative to the first
	 * vertex. Z is ignored. Empty rings have no centroid; zero-area rings use the first vertex. */
	measurePolygon,
	/** Tests convexity of a counterclockwise plan ring, allowing collinear points and arithmetic
	 * roundoff in its corner turns. A ring with no positive area is rejected. */
	isConvexCounterclockwise,
	/** Returns the counterclockwise convex hull of world XY points. Collinear boundary points
	 * and duplicate points are omitted. An empty input has an empty hull. */
	convexHull,
	/** Represents finite Float64 values as detached integers in input order with one shared
	 * power-of-two scale. Each original value is exactly its integer times 2 to the exponent. */
	readDyadicIntegers,
	/** Returns the exact sign of the turn through three finite XY points. */
	readOrientation2D,
	/** Tests whether two closed segments with finite XY endpoints meet, including on their ends. */
	isSegmentIntersection,
	/** Tests containment in a simple ring of XY points. Use a segment test for points on its boundary. */
	isPointInsideSimpleRing,
	/** Tests containment of the exact midpoint of finite XY endpoints in a simple ring.
	 * The midpoint must lie off the ring boundary. Does not mutate the inputs. */
	isSegmentMidpointInsideSimpleRing,
	/** Returns whether a validated simple ring has counterclockwise winding using a robust turn.
	 * Does not mutate the ring. */
	isSimpleRingCounterclockwise,
	/** Tests an implicitly closed ring of finite XY points in meters, in either winding.
	 * Permits straight runs. Rejects duplicate vertices, retraced edges and all intersections
	 * except the shared ends of consecutive edges. Does not modify the input. */
	isSimpleRing,
	/** Tests an outer boundary and optional holes in XY meters. Requires every ring to be simple,
	 * every hole to lie strictly inside the outer ring, and all rings to be mutually disjoint and
	 * non-nested with positive remaining area. Does not modify the inputs. */
	isSimplePolygon
} from './polygons';
