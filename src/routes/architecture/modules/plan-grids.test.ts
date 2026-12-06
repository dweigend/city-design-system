import { expect, test } from 'bun:test';
import { encodeGraphDoc, readGraphDoc, type GraphDoc } from '../../../lib/core/dataflow';
import { required } from '../../../lib/core/invariant';
import { createAddressSpace } from '../../../lib/domain/address-space';
import { readModuleBodies, readPorts } from '../../../lib/domain/module-body';
import { readLoadPath } from '../../../lib/world/architecture-structure';
import { createArchitecturePipelineDoc } from '../../../lib/world/architecture-graph';
import type { ArchitectureSite, PlanInput } from '../../../lib/world/architecture-site';
import {
	createArchitectureNode,
	createEditedNode,
	readArchitectureStudyGraph
} from '../../../lib/world/architecture-studies';
import { setStudyParameter } from './study-graph';
import { createSite, createStudyPlan, readStudySite, studySizing } from './study-site';

test.each(['box', 'antiprism', 'bcc', 'hex-prism'] as const)(
	'%s runs all three new plan inputs through the same saved graph',
	(lattice) => {
		const sizing = { ...studySizing, levelHeightM: 4 };
		const pipeline = createArchitecturePipelineDoc({
			addressSpace: { lattice, sizing, storeys: 2 },
			suggestions: false,
			system: 'frame'
		});

		for (const grid of ['townscaper-quad', 'polygon-block', 'cartesian']) {
			const node = required(createArchitectureNode('study-site', 'study-plan'), 'study-site node');
			const plan = createEditedNode(node, 'grid', grid);
			const doc: GraphDoc = {
				...pipeline,
				nodes: [...pipeline.nodes, plan],
				inputs: pipeline.inputs?.filter(({ id }) => id !== 'plan'),
				edges: [
					...pipeline.edges,
					{
						id: 'study-plan-address',
						from: { node: plan.id, port: 'plan' },
						to: { node: 'address-space', port: 'plan' }
					}
				]
			};
			const encoded = encodeGraphDoc(doc);
			const saved = readGraphDoc(JSON.parse(encoded));
			if (!saved.ok) throw new Error(saved.message);
			expect(encodeGraphDoc(saved.value)).toBe(encoded);
			expect(saved.value.nodes.find(({ id }) => id === plan.id)?.params).toMatchObject({ grid });
			const siteDoc = {
				...saved.value,
				outputs: { site: saved.value.outputs.site, plan: { node: plan.id, port: 'plan' } }
			};
			// Evaluate just the saved plan and address operations before choosing an occupied cell.
			const addressed = readArchitectureStudyGraph({
				...siteDoc,
				nodes: siteDoc.nodes.filter(({ id }) => id === plan.id || id === 'address-space'),
				edges: siteDoc.edges.filter(({ to }) => to.node === 'address-space'),
				inputs: []
			});
			if (!addressed.ok) throw new Error(addressed.message);
			// The two output ports are typed by the registered address-space and study-site operations.
			const site = readStudySite(
				addressed.value.outputs.site as ArchitectureSite,
				addressed.value.outputs.plan as PlanInput,
				lattice
			);
			expect(new Set([...site.parcelsByPlanCell.values()].flat())).toEqual(new Set(['site']));
			expect(site.rights).toEqual([['site']]);
			if (grid === 'cartesian' && lattice === 'box') {
				const { corners } = site.columns[0];
				expect(corners[1].position[0] - corners[0].position[0]).toBe(5);
				expect(corners[2].position[1] - corners[1].position[1]).toBeCloseTo(8, 12);
				expect(new Set(site.lattice.nodes.map(({ position }) => position[2]))).toEqual(
					new Set([0, 4, 8])
				);
			}
			const { space } = site;
			expect(
				space.cells.every(({ parcels }) => parcels.length === 1 && parcels[0] === 'site')
			).toBe(true);
			const provenance = new Map(
				space.cells.map(({ id, planCells, parcels }) => [id, { planCells, parcels }])
			);
			const recreated = createAddressSpace(site.lattice, provenance);
			if (!recreated.ok) throw new Error(recreated.message);
			expect(recreated.value.cells.map(({ id }) => id)).toEqual(space.cells.map(({ id }) => id));

			const grounded = required(
				space.cells.find(
					({ groundJoints, faces }) =>
						groundJoints.length > 0 && faces.some(({ across }) => across !== null)
				),
				'grounded cell with a neighboring face'
			);
			const occupancy = new Map([[grounded.id, 'body']]);
			const bodies = readModuleBodies(site, occupancy);
			expect(bodies).toHaveLength(1);
			expect(readPorts(bodies[0]).length).toBeGreaterThan(0);
			const bindings = {
				occupancy: { revision: grid, value: occupancy },
				placed: { revision: 'empty', value: [] }
			};
			for (const system of ['frame', 'stack']) {
				const run = readArchitectureStudyGraph(setStudyParameter(saved.value, 'system', system), {
					inputs: bindings
				});
				if (!run.ok) throw new Error(run.message);
				const direct = readLoadPath(system, { site, occupancy, bodies }, []);
				expect(run.value.outputs.gravity).toEqual(direct.gravity);
				expect(direct.gravity.appliedKN).toBeGreaterThan(0);
				expect(direct.gravity.reactedKN).toBeCloseTo(direct.gravity.appliedKN, 8);
				expect(direct.unsupported.size).toBe(0);
			}
		}
	},
	60_000
);

test('the explicit polygon preset keeps its direct topology and plinth with a subdivision selected', () => {
	expect(createStudyPlan('polygon-block', undefined, 'corner-quad')).toEqual(
		createStudyPlan('polygon-block')
	);
	const site = createSite('polygon-block', 'box', undefined, 'corner-quad');
	expect(site.kind).toBe('carrier');
	expect(site.parcels.map(({ id }) => id)).toEqual(['site']);
	expect(new Set([...site.parcelsByPlanCell.values()].flat())).toEqual(new Set(['site']));
});
