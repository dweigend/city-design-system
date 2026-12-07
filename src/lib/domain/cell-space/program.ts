/** Construction phase assigned to an addressed storey. */
export type StoreyPhase = 'retained' | 'addition';

/** Use assigned to an addressed storey. */
export type StoreyUse = 'public' | 'workshop' | 'office' | 'housing' | 'city-farm' | 'greenhouse';

/** Construction phase and use assigned to an addressed storey. */
export type StoreyProgram = Readonly<{ phase: StoreyPhase; use: StoreyUse }>;
