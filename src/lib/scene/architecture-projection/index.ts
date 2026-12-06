/** Module: Builds the house comparison, massing and construction studies. */
/** Editable fields for the architecture specimens. */
export { architectureSchema } from './inputs';
/** Optional camera angles in radians and town relief from the capture URL. */
export type ArchitectureCapture = Readonly<{
	camera?: Readonly<{ bearing?: number; elevation?: number }>;
	relief?: number;
}>;
export {
	/** House parcel samples, indexed by name. */
	parcelShapes,
	/** A named parcel in the comparison. */
	type ParcelShape
} from './parcels';
export {
	/** Projects one court house with its figures. */
	projectCourtHouse,
	/** Measures a house before cladding or projection. */
	readHouseFigures,
	/** Comparison sheets, indexed by the varied dimension. */
	sheets,
	/** Parcel, style, dimensions, seed and display detail. */
	type HouseSetup
} from './sheets';
export {
	/** Prepares the fixed town site at the selected relief. */
	createTownStage,
	/** Plans the occupancy and framing of the selected blocks. */
	planTownSheet,
	/** Projects the selected blocks and measures their houses. */
	projectTownSheet
} from './town';
export {
	/** Builds the fixed specimen used to compare massing operators. */
	createMassingSpecimen,
	/** Ordered choices for setback and porosity. */
	massingVariants,
	/** Applies a massing operator and projects the occupied storeys. */
	projectMassing,
	/** Projects the assembled, separated or cut storeys. */
	projectMassingCut,
	/** Resolves the selected cut and camera fit points. */
	readMassingCut
} from './massing';
export {
	/** Fixed frame span, stations and host roofs in meters. */
	frameStudy,
	/** Draws the frame, roof hosts and plug-in room. */
	projectFrameStudy
} from './frame-sheet';
export {
	/** Measured canopy corner and edge grips in meters. */
	canopySurvey,
	/** Draws the façade bands, canopy and supports. */
	projectEnvelopeStudy
} from './envelope-sheet';
/** Prepares the elevated walk and the service carried below it. */
export { createTubeProjection } from './tubes-sheet';
export {
	/** Projects docking modules on the selected lattice. */
	projectDockingStudy,
	/** Default framing for the face-docking study. */
	dockingFit,
	/** Cut plane through the face-docking specimen. */
	dockingSection
} from './docking';
export {
	/** Color and finish of the module-study slots. */
	moduleStudySurfaces,
	/** Paints the module-study object, with growth cells kept faint. */
	projectModuleStudyParts,
	/** Draws the boundary of adjacent empty spatial cells as a faint hairline. */
	projectSpatialModuleGrowth,
	/** Draws the module-study grid guide as faint lines. */
	projectModuleGuide
} from './module-surfaces';
export {
	/** Formats the occupancy and dimensions of a court house. */
	readHouseReadings,
	/** Formats the house count, cladding and dimensions of a town sheet. */
	readTownReadings
} from './readings';

/** Draws the spatial module frame as depth-tested strokes. */
export { projectSpatialModuleFrame } from './module-frame';

/** Assigns contrast tones to module bodies with their existing geometry and role surfaces. */
export { paintBodyContrast } from './body-contrast';

export {
	/** Paints an external stair object in its tone. */
	projectExternalStair,
	/** Slot surfaces of the external stair per tone. */
	externalStairSurfaces,
	/** Path, ink or ochre finish of an external stair. */
	type ExternalStairTone
} from './external-stair';

export {
	/** Applies specimen body finishes and draws installed docking collars. */
	projectSpecimenMassing,
	/** Appearance slot of an addressed specimen body. */
	type SpecimenMassSlot
} from './specimen-massing';

export {
	/** Projects accepted body faces and the foundations below them. */
	projectBodyGeometry,
	/** The material slot and boundary loops needed to project one face. */
	type BodyProjectionFace
} from './body-geometry';

export {
	/** Draws layers, underground works and living growth from the integrated study. */ projectSubsurfaceStudy,
	/** Camera framing for the cutaway's two exposed faces. */ subsurfaceStudyFit
} from './subsurface';
