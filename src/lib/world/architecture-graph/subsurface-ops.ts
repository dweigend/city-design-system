import { defaults } from '../../../config/organic-growth';
import type { Op } from '../../core/dataflow';
import type { Part } from '../../core/object';
import { Random } from '../../core/random';
import type { VolumePassportRegister } from '../../domain/volume-passport';
import type { StructureSite } from '../architecture-structure';
import { buildSubsurfaceSite, type SubsurfaceSiteSpec } from '../subsurface-site';
import { readFoundedSubsurfaceSpec } from './subsurface-foundations';
import { readSurveyOverhead, readSurveyUtilities, type SurveyUtility } from './subsurface-services';

type SiteResult = ReturnType<typeof buildSubsurfaceSite>;
type SiteParams = Omit<SubsurfaceSiteSpec, 'utilities'> &
	Readonly<{
		version: 'subsurface/1';
		utilities?: readonly SurveyUtility[];
		footingPressureKpa?: number;
		loadsByFooting?: Readonly<Record<string, number>>;
	}>;
type SiteOutput = Readonly<{
	site: SiteResult;
	parts: SiteResult['parts'];
	passports: VolumePassportRegister;
}>;

type SiteInput = Readonly<{ structure?: StructureSite; foundations?: readonly Part[] }>;

function readSurveySpec(params: SiteParams, structure?: StructureSite): SubsurfaceSiteSpec {
	const overhead = structure && params.lightWells?.length ? readSurveyOverhead(structure) : [];
	return {
		...params,
		utilities: readSurveyUtilities(params.utilities, structure),
		overhead: [...(params.overhead ?? []), ...overhead]
	};
}

function readSite(
	{ structure, foundations }: SiteInput,
	params: SiteParams,
	random: Random
): SiteOutput {
	if (params?.version !== 'subsurface/1') throw new RangeError('Expected subsurface/1 parameters');
	if (structure && !foundations)
		throw new RangeError('Connect the foundations published by the bearing operation');
	const spec = readFoundedSubsurfaceSpec(
		readSurveySpec(params, structure),
		structure,
		foundations ?? [],
		params.footingPressureKpa ?? defaults.organicFootingPressureKpa,
		params.loadsByFooting
	);
	const site = buildSubsurfaceSite(spec, random);
	return { site, parts: site.parts, passports: site.passports };
}

export const subsurfaceSiteOp = {
	id: 'subsurface-site' as const,
	version: '1',
	ports: { inputs: ['structure', 'foundations'], outputs: ['site', 'parts', 'passports'] },
	portSpecs: {
		inputs: [
			{ name: 'structure', kind: 'structure-site', optional: true },
			{ name: 'foundations', kind: 'parts', optional: true }
		],
		outputs: [
			{ name: 'site', kind: 'subsurface-site' },
			{ name: 'parts', kind: 'parts' },
			{ name: 'passports', kind: 'volume-passports' }
		]
	},
	run: (input, params) => ({ ok: true, value: readSite(input, params, Random.create()) }),
	runWithContext: (input, params, context) => ({
		ok: true,
		value: readSite(input, params, context.deriveRandom(params.address))
	})
} satisfies Op<SiteInput, SiteOutput, SiteParams>;
