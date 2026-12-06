import { defaults } from '../../../config/valley-evolution';
import type { DrainageLake, HeightGrid, Valley } from '../../domain/valley';
import type { EvolvedCourse } from './course';
import type { ValleyEvolutionYear } from './columns';
import type { createTerrain } from './terrain';

function readGrid(base: HeightGrid, sampleTerrain: Valley['sampleTerrain']): HeightGrid {
	const [west, north] = base.origin;
	const { side, cellSize } = base;
	const heights: number[] = [];
	const waterHeights: number[] = [];
	for (let row = 0; row < side; row++) {
		for (let column = 0; column < side; column++) {
			const sample = sampleTerrain(west + column * cellSize, north - row * cellSize);
			heights.push(sample.height);
			waterHeights.push(sample.water);
		}
	}
	return Object.freeze({
		...base,
		heights: Object.freeze(heights),
		waterHeights: Object.freeze(waterHeights)
	});
}

export function createValleyYear(
	base: Valley,
	course: EvolvedCourse,
	lakes: readonly DrainageLake[],
	terrain: ReturnType<typeof createTerrain>,
	readColumn: ValleyEvolutionYear['readColumn']
): ValleyEvolutionYear {
	const sampleTerrain = (x: number, y: number) => terrain.sampleTerrain(x, y);
	let grid: HeightGrid | undefined;
	const probe = defaults.groundSlopeProbeM;
	return Object.freeze({
		seed: base.seed,
		revision: base.revision,
		parameters: base.parameters,
		bands: base.bands,
		checkDrainage: () => base.checkDrainage(),
		course: course.course,
		reaches: course.reaches,
		lakes,
		sampleTerrain,
		readColumn,
		get grid() {
			return (grid ??= readGrid(base.grid, sampleTerrain));
		},
		heightAt(x: number, y: number) {
			base.heightAt(x, y);
			return sampleTerrain(x, y).height;
		},
		lowerTerraceFrame(...args: Parameters<Valley['lowerTerraceFrame']>) {
			const frame = base.lowerTerraceFrame(...args);
			const [x, y] = frame.position;
			return Object.freeze({
				...frame,
				position: Object.freeze([x, y, sampleTerrain(x, y).height] as const)
			});
		},
		sampleGround(x: number, y: number) {
			const { height, water, bank } = sampleTerrain(x, y);
			return { height, water, bank };
		},
		readGround(x: number, y: number) {
			const { height, water, bank, waterKind } = sampleTerrain(x, y);
			let slope: number | undefined;
			return Object.freeze({
				height,
				water,
				bank,
				waterKind,
				cover: waterKind === null ? 'dry' : waterKind === 'lake' ? 'lake' : 'river',
				get slope() {
					if (slope !== undefined) return slope;
					const east = x + probe;
					const north = y + probe;
					try {
						const dx =
							(sampleTerrain(east, y).height - sampleTerrain(x - probe, y).height) / (2 * probe);
						const dy =
							(sampleTerrain(x, north).height - sampleTerrain(x, y - probe).height) / (2 * probe);
						return (slope = Math.sqrt(dx * dx + dy * dy));
					} catch (error) {
						if (!(error instanceof RangeError)) throw error;
						return (slope = base.readGround(x, y).slope);
					}
				}
			});
		}
	});
}
