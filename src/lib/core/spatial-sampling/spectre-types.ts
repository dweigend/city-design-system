import type { Vec2 } from '../geometry';

export type SpectreBounds = Readonly<{ min: Vec2; max: Vec2 }>;
export type SpectreOptions = Readonly<{ maxDepth?: number }>;
export type SpectreEdge = Readonly<{ start: Vec2; controlA: Vec2; controlB: Vec2; end: Vec2 }>;
export type SpectreTile = Readonly<{
	vertices: readonly Vec2[];
	edges: readonly SpectreEdge[];
	translation: Vec2;
	rotation: number;
}>;
