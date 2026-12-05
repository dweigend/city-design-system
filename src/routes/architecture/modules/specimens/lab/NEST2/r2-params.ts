import type { Drawable } from '../../../../../../lib/scene/surface';
import { nest2Defaults, type Nest2Params } from './config';
import type { SolidLook } from './insert';
import type { Nest2Core, PlacedVolume2, ShellProbe } from './nest-core';

/** R2 parameters per the NEST2 Regelblatt: style constants plus the free parameters. */
export type R2Params = Nest2Params &
	Readonly<{
		facetCount: number;
		shellYawRad: number;
		/** Depth of re-entrant notches as a share of the side they cut into. */
		reentrantDepthRatio: number;
		/** Upper-band cantilever as a share of the shorter core side. */
		overhangRatio: number;
		/** Height legs fold from, as a share of the core height. */
		skirtRatio: number;
		seed: number;
		/** Closes the shell with a lid at the rim, so +z volumes cut framed openings in it. */
		lidded?: boolean;
		/** Collar width around an opening and its reach to each side of the wall. */
		collarM: number;
		collarDepthM: number;
	}>;

/** Regelblatt style constants (wallThicknessM 0.12, insert 0.04, opening 0.03, skirt 0.24). */
export const r2Style = {
	wallThicknessM: 0.12,
	seamClearanceM: 0.04,
	cutClearanceM: 0.03,
	skirtRatio: 0.24,
	collarM: 0.07,
	collarDepthM: 0.16
} as const;

export const r2Base: R2Params = {
	...nest2Defaults,
	...r2Style,
	facetCount: 4,
	shellYawRad: 0,
	reentrantDepthRatio: 0.16,
	overhangRatio: 0.14,
	seed: 12
};

/** Higher-contrast collar acrylic framing every opening. */
export const collarLook: SolidLook = {
	color: '--nest-acrylic-collar',
	finish: 'glass',
	opacity: '--alpha-nest-acrylic-collar-r2',
	stroke: { color: '--nest-acrylic-cut', width: 2.2, opacity: 1, hidden: 0.55, recede: 0.15 }
};

/** A shell rule: given a core and parameters, a probe for placement and, once volumes are
 * placed, the shell, its openings, collars and ground frame. */
export type R2ShellRule = (
	core: Nest2Core,
	p: R2Params
) => Readonly<{ probe: ShellProbe; build: (placed: readonly PlacedVolume2[]) => Drawable[] }>;
