import { identifyStudySiteOp, studySiteOp } from './study-site';
import { studyPresetOp } from './study-preset';
import { carrierShowcaseOp } from './showcase';
import { randomHouseOp } from './random-house';
import { frameRecipe } from './frame-study';
import { sinkRecipe } from './sink-study';
import { spanRecipe } from './span-study';
import { shellRecipe } from './shell-study';
import { pierceRecipe } from './pierce-study';
import { selectSpanPortsOp } from './select-span-ports';
import { gangwayBearingsOp } from './gangway-bearings';
import { studyInsertsOp, studyPlacementOp } from './study-layout';

export const bodyStudyOps = [
	studySiteOp,
	identifyStudySiteOp,
	studyPresetOp,
	carrierShowcaseOp,
	randomHouseOp,
	frameRecipe,
	sinkRecipe,
	spanRecipe,
	shellRecipe,
	pierceRecipe,
	selectSpanPortsOp,
	studyPlacementOp,
	studyInsertsOp,
	gangwayBearingsOp
] as const;
