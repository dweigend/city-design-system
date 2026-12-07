import { restoreAddressSpace } from '../../domain/address-space';
import { readPhysicalVolume } from '../../domain/module-body';
import { hasSpanOverlap } from '../../domain/module-connection';
import {
	createFrameBarReader,
	nominalMaterialLoadKNM3,
	readLatticeBarSolids,
	readSupplementedLoadCase,
	structuralSystems,
	type DeadLoad,
	type FrameBar,
	type StructureSite
} from '../architecture-structure';
import { readOccupiedBody, readSiteCellSections } from './body-cells';
import type { runBodyPhase } from './body-phase';
import type {
	BodyId,
	HouseBuildContext,
	HouseDocument,
	HouseShellGeometry,
	PartReading
} from './contract';
import { readPartFit, readPipelinePart } from './pipeline-order';
import { isResolvedTarget, readAnyStatus, readBodyStatus, resolveAnyTargets } from './targets';

type BodyPhaseResult = ReturnType<typeof runBodyPhase>;

function readStructureSite(
	context: HouseBuildContext,
	phase: BodyPhaseResult,
	system: HouseDocument['structure']
): StructureSite {
	const { addressSpace, lattice, rights, siteCells } = context;
	const selected = new Set(siteCells);
	const space =
		siteCells.length === addressSpace.cells.length
			? addressSpace
			: restoreAddressSpace(addressSpace.cells.filter(({ id }) => selected.has(id)));
	const sections = system === 'frame' ? readSiteCellSections(space.cells) : [];
	const bodies = phase.bodies.map((body) =>
		system === 'frame' ? readOccupiedBody(body, sections) : body.module
	);
	const occupancy = new Map(
		bodies.flatMap(({ id, cells }) => cells.map((cell) => [cell, id] as const))
	);
	return {
		site: { space, lattice, rights: rights ?? [] },
		occupancy,
		bodies,
		cutPorts: phase.cutPorts,
		physicalBearings: phase.physicalBearings,
		reportUnsupportedFreeBodies: true,
		spanBearings: phase.spanContacts.map(({ id, contacts, seats, from, to }) => ({
			id,
			contacts,
			seats,
			hosts: [from, to]
		}))
	};
}

function readFrameParts(
	{ entries, remainingParts }: BodyPhaseResult,
	readBars: ReturnType<typeof createFrameBarReader>
) {
	const frameBars: FrameBar[] = [];
	const parts: PartReading[] = [];
	for (const { key, source } of remainingParts) {
		if (source.kind !== 'frame') continue;
		const targets = resolveAnyTargets(entries, source.options.on);
		const part = readPipelinePart(source, { draw: targets.some(isResolvedTarget) });
		if (part.kind !== 'frame') throw new TypeError('Expected resolved frame part');
		const fit = readPartFit(part);
		const bodies = targets.map((target) => {
			if (!isResolvedTarget(target)) return readBodyStatus(target.body, target.reason);
			if (fit) return readBodyStatus(target.body, fit);
			const { type, bayM, offsetM } = part.options;
			try {
				for (const bar of readBars({ id: key, type, bayM, offsetM, body: target.placed.module }))
					frameBars.push(bar);
			} catch (error) {
				if (error instanceof RangeError) return readBodyStatus(target.body, 'no-fit');
				throw error;
			}
			return readBodyStatus(target.body);
		});
		parts.push({ part, ...readAnyStatus(bodies) });
	}
	return { frameBars, parts };
}

export function readHouseBearings(
	document: HouseDocument,
	context: HouseBuildContext,
	phase: BodyPhaseResult
) {
	const system = document.structure;
	const site = readStructureSite(context, phase, system);
	const layout = structuralSystems.layoutBearings(system, site);
	const base = structuralSystems.resolveStructure(system, layout, [], site);
	// The supplemented case uses physical material weights in place of nominal cell loads.
	const fitted = readSupplementedLoadCase(site, layout, { ...base, loads: [] });
	if (!fitted.ok) throw new RangeError(fitted.message);
	return { site, layout, loadCase: fitted.value.loadCase };
}

function readBearingShells(
	{ shells, parts }: BodyPhaseResult,
	frames: ReturnType<typeof readLatticeBarSolids>
) {
	const fitted: HouseShellGeometry[] = [];
	const deadLoads: DeadLoad[] = [];
	const collisions = new Map<PartReading['part'], Set<BodyId>>();
	for (const { part, geometry, material } of shells) {
		if (material.some((piece) => frames.some((bar) => hasSpanOverlap(piece, bar)))) {
			const targets = collisions.get(part) ?? new Set<BodyId>();
			targets.add(geometry.body);
			collisions.set(part, targets);
			continue;
		}
		const volumeM3 = material.reduce((sum, piece) => sum + Math.abs(readPhysicalVolume(piece)), 0);
		fitted.push(geometry);
		deadLoads.push({ body: geometry.body, forceKN: volumeM3 * nominalMaterialLoadKNM3 });
	}
	const bodyParts = parts.map((reading) => {
		const affected = collisions.get(reading.part);
		if (!affected) return reading;
		const bodies = reading.bodies.map((target) =>
			affected.has(target.body) ? readBodyStatus(target.body, 'collision') : target
		);
		return { ...reading, ...readAnyStatus(bodies) };
	});
	return { shells: fitted, bodyParts, deadLoads };
}

export function runBearPhase(
	document: HouseDocument,
	context: HouseBuildContext,
	phase: BodyPhaseResult
) {
	const bearings = readHouseBearings(document, context, phase);
	const graph = document.structure === 'frame' ? bearings.loadCase.graph : undefined;
	const frame = readFrameParts(phase, createFrameBarReader(graph));
	const latticeBars =
		graph && phase.shells.length ? readLatticeBarSolids(bearings.site.site.lattice, graph) : [];
	const shells = readBearingShells(phase, latticeBars);
	return { ...bearings, ...shells, ...frame };
}
