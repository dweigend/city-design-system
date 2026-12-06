import { defaults } from '../../../config/variant-acceptance';
import {
	bounds,
	crossProduct,
	displacement,
	dotProduct,
	length,
	size,
	unitVector
} from '../../core/geometry';
import type { Measurements } from './context';

const spread = (values: readonly number[]) =>
	values.length ? Math.max(...values) - Math.min(...values) : 0;
const average = (values: readonly number[]) =>
	values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0;

export function spacing({ input, openings }: Measurements) {
	const names = new Map(
		(input.repeatingGroups ?? []).flatMap((group) =>
			typeof group === 'string' ? [] : group.openings.map((id) => [id, group.id] as const)
		)
	);
	const groups = new Map<string, typeof openings>();
	for (const opening of openings) {
		const id = names.get(opening.id) ?? opening.group;
		if (!id) continue;
		const group = groups.get(id) ?? [];
		group.push(opening);
		groups.set(id, group);
	}
	return [...groups].map(([group, members]) => {
		const offsets = members.map(({ center }) => displacement(members[0].center, center));
		const farthest = offsets.reduce((a, b) => (length(b) > length(a) ? b : a));
		if (!length(farthest))
			return {
				group,
				count: members.length,
				spacingSpreadM: /* Exact arithmetic: Coincident projected centers have zero spread. */ 0,
				alignmentSpreadM: /* Exact arithmetic: Coincident projected centers have zero spread. */ 0
			};
		const axis = unitVector(farthest);
		const projected = offsets.map((offset) => dotProduct(offset, axis)).sort((a, b) => a - b);
		return {
			group,
			count: members.length,
			spacingSpreadM: spread(projected.slice(1).map((value, i) => value - projected[i])),
			alignmentSpreadM: Math.max(...offsets.map((offset) => length(crossProduct(offset, axis))))
		};
	});
}

const ratio = (value: number, denominator: number) =>
	denominator > 0 ? value / denominator : null;

export function form(context: Measurements) {
	const { solids, bodyFaces, openings } = context;
	const extent = bounds(solids.flatMap(({ points }) => points));
	const emptyExtent = /* Exact arithmetic: empty bounds have zero extent on all axes. */ 0;
	const [width, depth, height] = extent ? size(extent) : [emptyExtent, emptyExtent, emptyExtent];
	return {
		widthToHeight: ratio(width, height),
		depthToHeight: ratio(depth, height),
		widthToDepth: ratio(width, depth),
		bodyCount: bodyFaces.size,
		openingCount: openings.length,
		pierceCount: openings.filter(({ kind }) => kind === 'pierce').length
	};
}

type Form = ReturnType<typeof form>;

const targets: Readonly<Record<keyof Form, number>> = {
	widthToHeight: defaults.silhouetteHeightStd,
	depthToHeight: defaults.silhouetteHeightStd,
	widthToDepth: defaults.silhouettePlanStd,
	bodyCount: defaults.featureCountStd,
	openingCount: defaults.featureCountStd,
	pierceCount: defaults.featureCountStd
};

export function diversity(forms: readonly Form[]) {
	const metrics = (Object.keys(targets) as (keyof Form)[]).map((name) => {
		const values = forms.flatMap((form) => (form[name] === null ? [] : [form[name]]));
		const center = average(values);
		const standardDeviation = values.length
			? Math.sqrt(average(values.map((value) => (value - center) ** 2)))
			: null;
		const target = targets[name];
		return { name, samples: values.length, standardDeviation, target };
	});
	return {
		score: average(
			metrics.flatMap(({ standardDeviation, target }) =>
				standardDeviation === null ? [] : [Math.min(1, standardDeviation / target)]
			)
		),
		metrics
	};
}
