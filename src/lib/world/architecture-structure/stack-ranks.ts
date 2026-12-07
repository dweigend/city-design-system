/** Shortest bearing hops from grounded bodies, independent of body order or naming. */
function readGroundDistance(
	rests: readonly (readonly [string, string])[],
	grounded: ReadonlySet<string>
) {
	const above = Map.groupBy(rests, ([, lower]) => lower);
	const distance = new Map<string, number>();
	const queue = [...grounded];
	for (const body of queue)
		distance.set(body, /* Exact arithmetic: grounded bodies start at zero hops. */ 0);
	for (const lower of queue) {
		const next = (distance.get(lower) as number) + 1;
		for (const [upper] of above.get(lower) ?? []) {
			if (distance.has(upper)) continue;
			distance.set(upper, next);
			queue.push(upper);
		}
	}
	return distance;
}

function canReach(
	below: ReadonlyMap<string, readonly (readonly [string, string])[]>,
	start: string,
	target: string
) {
	const seen = new Set([start]);
	const queue = [start];
	for (const current of queue) {
		for (const [, next] of below.get(current) ?? []) {
			if (next === target) return true;
			if (seen.has(next)) continue;
			seen.add(next);
			queue.push(next);
		}
	}
	return false;
}

/** Depth of every body in the chain of bodies it rests on; mutual cycles orient toward ground. */
export function readRanks(
	bodies: readonly string[],
	rests: readonly (readonly [string, string])[],
	grounded: ReadonlySet<string>,
	freeRanks: ReadonlyMap<string, number>
) {
	const allBelow = Map.groupBy(rests, ([upper]) => upper);
	const distance = readGroundDistance(rests, grounded);
	const dagRests = rests.filter(([upper, lower]) => {
		if (!canReach(allBelow, lower, upper)) return true;
		return (distance.get(lower) ?? Infinity) < (distance.get(upper) ?? Infinity);
	});
	const below = Map.groupBy(dagRests, ([upper]) => upper);
	const ranks = new Map<string, number>();
	const visiting = new Set<string>();
	const rank = (body: string): number => {
		if (ranks.has(body)) return ranks.get(body) as number;
		if (visiting.has(body)) return 0;
		visiting.add(body);
		const depth = Math.max(
			freeRanks.get(body) ?? 0,
			...(below.get(body) ?? []).map(([, lower]) => rank(lower) + 1)
		);
		visiting.delete(body);
		ranks.set(body, depth);
		return depth;
	};
	for (const body of bodies) rank(body);
	return ranks;
}
