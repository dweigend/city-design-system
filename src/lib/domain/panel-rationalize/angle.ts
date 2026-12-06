import type { Vec2 } from '../../core/geometry';

const quarterTurnRad = Math.PI / /* Exact arithmetic: half-turn to quarter-turn divisor. */ 2;
const fullTurnRad = /* Exact arithmetic: quarters per full turn. */ 4 * quarterTurnRad;

export function cross2([ax, ay]: Vec2, [bx, by]: Vec2) {
	return ax * by - ay * bx;
}

export function dot2([ax, ay]: Vec2, [bx, by]: Vec2) {
	return ax * bx + ay * by;
}

/** Absolute difference of signed exterior turns, including differences above π. */
export function angleDifference(a: Vec2, b: Vec2): Vec2 {
	const cross = cross2(a, b);
	const pastHalfTurn = (Math.sign(b[1]) - Math.sign(a[1])) * cross < 0;
	return [dot2(a, b), pastHalfTurn ? -Math.abs(cross) : Math.abs(cross)];
}

function quadrant([x, y]: Vec2) {
	if (y >= 0) return x >= 0 ? 0 : 1;
	return x < 0
		? /* Exact arithmetic: third quadrant, zero-based. */ 2
		: /* Exact arithmetic: fourth quadrant, zero-based. */ 3;
}

export function compareAngles(a: Vec2, b: Vec2) {
	return quadrant(a) - quadrant(b) || -cross2(a, b);
}

export function reportedAngle([x, y]: Vec2) {
	return Math.atan2(y, x) + (y < 0 ? fullTurnRad : 0);
}

export function angleLimit(toleranceRad: number): Vec2 | undefined {
	if (toleranceRad >= fullTurnRad) return undefined;
	const quarters = Math.round(toleranceRad / quarterTurnRad);
	const offset = toleranceRad - quarters * quarterTurnRad;
	const [cosine, sine] = quarterOffset(offset);
	// The basis vectors rotate the small polynomial result by an exact quarter-turn multiple.
	const axes: readonly Vec2[] = /* Exact arithmetic: the four orthogonal basis directions. */ [
		[1, 0],
		[0, 1],
		[-1, 0],
		[0, -1]
	];
	const [x, y] = axes[quarters % axes.length];
	return [x * cosine - y * sine, y * cosine + x * sine];
}

function quarterOffset(offset: number): Vec2 {
	const square = -offset * offset;
	let cosineTerm = 1;
	let sineTerm = offset;
	let cosine = cosineTerm;
	let sine = sineTerm;
	// Nine Taylor terms on |offset| ≤ π/4. The cosine remainder is below 2.1e-18
	// and the sine remainder below 9e-20, before ordinary Float64 rounding.
	const terms = /* Exact arithmetic: Taylor truncation bound on [-π/4, π/4]. */ 9;
	for (let i = 1; i < terms; i++) {
		const degree = 2 * i;
		cosineTerm *= square / ((degree - 1) * degree);
		sineTerm *= square / (degree * (degree + 1));
		cosine += cosineTerm;
		sine += sineTerm;
	}
	return [cosine, sine];
}
