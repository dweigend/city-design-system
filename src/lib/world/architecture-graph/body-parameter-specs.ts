import {
	bodyFrameRanges,
	bodyInsertRanges,
	bodyPlacementDefaults,
	bodyPlacementRanges,
	bodyShellRanges,
	bodyShellThicknessM,
	worldBodyFrame,
	type BodyPlacementParameters
} from '../../domain/module-body';
import { spanReach, spanModes } from '../../domain/module-connection';
import {
	createChoiceParameter,
	createNumberParameter,
	readShortId,
	type NodeDescription,
	type NodeParameterSpec,
	type Path,
	type Range
} from './parameter-fields';

const versioned = { version: 'body-model/1' } as const;
const profiles = [
	'cell-union',
	'box',
	'faceted-round'
] as const satisfies readonly BodyPlacementParameters['profile'][];
const axes = ['X', 'Y', 'Z'] as const;
export const boxInsertDescription =
	'Sink and pierce anchors need axis-aligned box bodies. Host faces share one frame, and the cut poses the guest into that frame.';

const perAxis = (path: string, label: string, range: Range, unit?: string) =>
	axes.map((axis, index) => createNumberParameter([path, index], `${label} ${axis}`, range, unit));
const yaw = (path: Path, label: string): NodeParameterSpec => {
	const { min, max, step, default: initial } = bodyFrameRanges.yawDeg;
	return {
		path,
		label,
		kind: 'number',
		min,
		max,
		step,
		default: initial,
		unit: '°',
		radians: true
	};
};

const text = (value: unknown) =>
	typeof value === 'string' && value ? readShortId(value) : undefined;
const owner = (value: unknown) =>
	text((value as Readonly<{ module?: unknown }> | undefined)?.module);

const defaultSpanMode = 'deck';

export const bodyNodeSpecs = [
	{ op: 'body-state', label: 'Body state', create: () => undefined, parameters: [] },
	{
		op: 'body-frame',
		label: 'Frame',
		create: () => ({
			...versioned,
			frame: 'frame',
			parent: worldBodyFrame.frame,
			pivotM: worldBodyFrame.originM,
			offsetM: worldBodyFrame.originM,
			yawRad: worldBodyFrame.yawRad
		}),
		parameters: [
			yaw(['yawRad'], 'Yaw'),
			...axes
				.slice(0, -1)
				.map((axis, index) =>
					createNumberParameter(['offsetM', index], `Offset ${axis}`, bodyFrameRanges.offsetM, 'm')
				)
		],
		subject: ({ frame }) => text(frame)
	},
	{
		op: 'body-placement',
		requiresAddresses: true,
		description: 'An occupied slot owns each placed body. This operation requires a slot address.',
		label: 'Body',
		create: () => ({
			...versioned,
			...bodyPlacementDefaults,
			body: '',
			frame: worldBodyFrame.frame
		}),
		parameters: [
			createChoiceParameter(['profile'], 'Profile', profiles, bodyPlacementDefaults.profile),
			createChoiceParameter(['seating'], 'Seating', ['foundation', 'centered']),
			...perAxis('fill', 'Fill', bodyPlacementRanges.fill),
			createNumberParameter(['setbackM'], 'Setback', bodyPlacementRanges.setbackM, 'm')
		],
		subject: ({ body }) => text(body)
	},
	{
		op: 'body-shell',
		requiresAddresses: true,
		label: 'Shell',
		create: () => ({
			...versioned,
			body: 'shell',
			core: [],
			frame: worldBodyFrame.frame,
			offsetM: bodyShellRanges.offsetM.default,
			thicknessM: bodyShellThicknessM,
			facets: bodyShellRanges.facets.default,
			rimM: bodyShellRanges.rimM.default
		}),
		parameters: [
			createNumberParameter(['offsetM'], 'Offset', bodyShellRanges.offsetM, 'm'),
			createNumberParameter(['facets'], 'Facets', bodyShellRanges.facets),
			createNumberParameter(['rimM'], 'Rim', bodyShellRanges.rimM, 'm')
		],
		subject: ({ body }) => text(body)
	},
	{
		op: 'body-insert',
		description: boxInsertDescription,
		requiresAddresses: true,
		label: 'Insert',
		create: () => ({
			...versioned,
			guest: '',
			hosts: [],
			depthM: bodyInsertRanges.depthM.default,
			clearanceM: bodyInsertRanges.clearanceM.default,
			mode: 'sink'
		}),
		parameters: [
			createChoiceParameter(['mode'], 'Mode', ['sink', 'pierce']),
			createNumberParameter(['depthM'], 'Depth', bodyInsertRanges.depthM, 'm'),
			createNumberParameter(['clearanceM'], 'Joint', bodyInsertRanges.clearanceM, 'm')
		],
		subject: ({ guest }) => text(guest)
	},
	{
		op: 'body-span',
		description: 'Each landing cut needs an axis-aligned box in the same local frame as its cut.',
		requiresAddresses: true,
		label: 'Span',
		create: () => ({ ...versioned, mode: defaultSpanMode, ends: [] }),
		parameters: [
			createChoiceParameter(['mode'], 'Mode', spanModes, defaultSpanMode),
			createNumberParameter(['maxSpanM'], 'Reach', spanReach, 'm')
		],
		subject: ({ ends }) =>
			Array.isArray(ends) && ends.length === 2 ? `${owner(ends[0])} – ${owner(ends[1])}` : undefined
	},
	{
		op: 'body-support',
		requiresAddresses: true,
		label: 'Support',
		create: () => versioned,
		parameters: [],
		subject: ({ seat }) => owner(seat)
	},
	{ op: 'placed-site', label: 'Placed site', create: () => undefined, parameters: [] }
] as const satisfies readonly NodeDescription[];
