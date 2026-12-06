import type { Vec3 } from '../../core/geometry';
import type {
	ModuleBody,
	CutPortRecord,
	SinkMaterial,
	ResolvedBodyFrame
} from '../../domain/module-body';
import type { PhysicalBearing, StructureSite } from '../architecture-structure';
import type { ResolvedShell } from './shell-state';
import type { ResolvedSpanSupport } from './span-supports';
import type {
	BodyModelGeometry,
	BodyPierceEvidence,
	BodySinkEvidence,
	ResolvedBodySpan
} from './body-model';

export type AuthoredPhysicalBearing = PhysicalBearing &
	Readonly<{
		footprints: readonly [readonly Vec3[], readonly Vec3[]];
		maxRatio?: number;
	}>;

export type BodyState = Readonly<{
	bodies: readonly ModuleBody[];
	placed: readonly string[];
	foundationLevels?: ReadonlyMap<string, number>;
	frames?: ReadonlyMap<string, ResolvedBodyFrame>;
	placementFrames?: ReadonlyMap<string, string>;
	parcels?: ReadonlyMap<string, readonly string[]>;
	rights?: StructureSite['site']['rights'];
	passport?: StructureSite['site']['passport'];
	sinkMaterials?: readonly SinkMaterial[];
	cutPorts?: readonly CutPortRecord[];
	sinks?: readonly BodySinkEvidence[];
	pierces?: readonly BodyPierceEvidence[];
	spans?: readonly ResolvedBodySpan[];
	supports?: readonly (ResolvedSpanSupport & Readonly<{ owner: string }>)[];
	spanRejections?: BodyModelGeometry['spanRejections'];
	openings?: BodyModelGeometry['openings'];
	datums?: BodyModelGeometry['datums'];
	shells?: readonly ResolvedShell[];
	physicalBearings?: readonly AuthoredPhysicalBearing[];
	prismSinks?: ReadonlyMap<string, string>;
	polarFrames?: readonly ResolvedBodyFrame[];
}>;

export const statePort = { name: 'state', kind: 'body-state' };
export const structurePort = { name: 'site', kind: 'structure-site' };
