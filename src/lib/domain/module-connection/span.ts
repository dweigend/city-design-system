import type { PortRef } from '../module-body';

/** Straight circulation link fitted between two addressed apertures. */
export type SpanParameters = Readonly<{
	mode: 'deck' | 'tube' | 'stair';
	ends: readonly [PortRef, PortRef];
}>;

/** Vertical load member from an actual seat to a named bearing below. */
export type SupportParameters = Readonly<{ seat: PortRef; bearing: PortRef }>;
