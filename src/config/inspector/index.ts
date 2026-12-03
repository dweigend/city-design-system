import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	codeDebounceMs: {
		value: 350,
		unit: 'ms',
		meaning: 'Time from the last edit to evaluation',
		rationale: 'Groups ordinary typing bursts into one worker evaluation.'
	},
	codeSourceBytes: {
		value: 65_536,
		unit: 'bytes',
		meaning: 'Maximum UTF-8 size of editable preset source',
		rationale: 'Bounds the work before parsing and is ample for single-demo modules.'
	},
	codeLoadTimeoutMs: {
		value: 10_000,
		unit: 'ms',
		meaning: 'Time allowed for a module worker to report readiness',
		rationale: 'Cold asset fetching and startup have a separate budget from evaluation.'
	},
	codeExecutionTimeoutMs: {
		value: 2_000,
		unit: 'ms',
		meaning: 'Time allowed for ready-worker compilation, evaluation and encoding',
		rationale: 'Lets procedural demos finish while recovering promptly from runaway loops.'
	},
	codeDetailTimeoutMs: {
		value: 10_000,
		unit: 'ms',
		meaning: 'Time allowed to finish a preset after its validated preview',
		rationale:
			'The Buildings preset can display occupied blocks before projecting connected shells.'
	},
	codeMaxVertices: {
		value: 1_000_000,
		unit: 'vertices',
		meaning: 'Maximum total mesh vertices per frame',
		rationale: 'Caps the input size of the stage geometry upload.'
	},
	codeMaxTriangles: {
		value: 2_000_000,
		unit: 'triangles',
		meaning: 'Maximum total mesh triangles per frame',
		rationale: 'Caps triangle indices and the stage work derived from them.'
	},
	codeMaxStagePoints: {
		value: 2_048,
		unit: 'points',
		meaning: 'Maximum subject points used to fit a preset camera',
		rationale: 'Fits massing and town sheets while bounding frame metadata.'
	},
	codeMaxPrismPoints: {
		value: 2_048,
		unit: 'vertices',
		meaning: 'Maximum footprint vertices in one editable prism',
		rationale: 'Bounds the work of triangulating a single concave footprint on the stage.'
	},
	codeMaxTextureAxis: {
		value: 2_048,
		unit: 'texels',
		meaning: 'Maximum width or height of a terrain field texture',
		rationale: 'Stays below baseline WebGPU 2D limits and bounds the RGBA field allocation.'
	},
	codeMaxTerrainTexels: {
		value: 4_194_304,
		unit: 'texels',
		meaning: 'Maximum total terrain field texels per frame',
		rationale: 'Caps combined allocation even when a frame includes multiple fields.'
	},
	codeMaxDrawables: {
		value: 10_000,
		unit: 'drawables',
		meaning: 'Maximum drawable count per frame',
		rationale: 'Bounds drawable metadata and stage setup independently of mesh size.'
	},
	codeMaxReadings: {
		value: 100,
		unit: 'readings',
		meaning: 'Maximum measurement count per frame',
		rationale: 'Prevents user output from overwhelming the inspector measurement list.'
	}
});

export const defaults = settingValues(settings);
