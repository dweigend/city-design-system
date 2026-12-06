/** Module: Stores a moving band's cell departures and erosion chronology. */
export {
	/** Owns a private chronological raster writer and produces frozen records. */
	SweepRecorder,
	/** Rebuilds the same raster chronology from the ordered band steps. */
	createSweepRecord,
	/** Reads the last visit whose departure is at or before the requested year. */
	readSweep
} from './record';

export type {
	/** Frozen compressed sparse row chronology with detached buffers on access. */
	SweepRecord
} from './buffers';

export type {
	/** Row-major grid with a lower-left world origin and a bearing in radians. */
	SweepGrid,
	/** One departure with the minimum cut elevation reached through this visit. */
	SweepVisit,
	/** Signed cell distances in meters and cut levels for one sampled time. */
	SweepStep,
	/** Overrides the departure time and describes a cell left by a discrete event. */
	SweepEvent
} from './types';
