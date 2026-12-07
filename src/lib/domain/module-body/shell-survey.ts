import type { PlaceableObject } from '../../core/object';
import { createBandShell, type BandShellSpec } from './shell-bands';
import { createTensileSail, type TensileSailSpec } from './shell-tensile-sail';

/** An ordered frontage survey for a band shell or a cyclic grip survey for a tensile sail. */
export type SurveyedShellSpec =
	| (BandShellSpec & Readonly<{ type: 'band' }>)
	| (TensileSailSpec & Readonly<{ type: 'tensile-sail' }>);

/** Builds a detached placeable shell from the survey for its type. */
export function buildSurveyedShell(spec: SurveyedShellSpec): PlaceableObject {
	switch (spec.type) {
		case 'band':
			return createBandShell(spec);
		case 'tensile-sail':
			return createTensileSail(spec);
	}
}
