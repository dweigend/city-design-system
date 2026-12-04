import { architectureGraph } from './index';

export function example() {
	return architectureGraph.get('address-space')?.run(
		{
			kind: 'carrier',
			grid: {
				variant: 'square',
				seed: 1,
				parameters: { cellSize: 5 },
				site: { origin: [0, 0], bearing: 0, length: 20, width: 20 },
				heightAt: () => 0
			},
			levels: 2
		},
		{ lattice: 'box', sizing: { datumZ: 0, levelHeightM: 3 } }
	);
}
