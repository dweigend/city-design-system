/** Shared display modes for the same geometry. Model uses the normal display. */
export type Display = 'normal' | 'drawing' | 'transparency';

/** Displays that resolve model family colors. Drawing detail is authored through cladding levels. */
export type MaterialDisplay = Exclude<Display, 'drawing'>;
