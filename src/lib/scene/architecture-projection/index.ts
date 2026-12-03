/** Module: Builds the house comparison, massing and construction studies. */
export {
	/** Editable fields for the architecture sheets. */
	architectureSchema,
	/** The chapter's ordered sheet menu. */
	sheetItems
} from './inputs';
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
	fit,
	/** Cut plane through the face-docking specimen. */
	section
} from './docking';
export {
	/** Formats the occupancy and dimensions of a court house. */
	readHouseReadings,
	/** Formats the house count, cladding and dimensions of a town sheet. */
	readTownReadings
} from './readings';
