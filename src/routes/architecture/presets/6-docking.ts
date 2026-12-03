// Room modules dock to faces of the lattice.
// Try: swap antiprism for diagrid or tree.

// 1 Imports
import { keepLatest } from '$lib/core/derive';
import { defineInput } from '$lib/core/params';
import {
	projectDockingStudy,
	fit
} from '$lib/scene/architecture-projection';

// 2 Variables
export const label = 'Face docking';
const stage = { label, fit };
const build = keepLatest(projectDockingStudy);

// 3 Inputs
export const inputs = defineInput({});

// 4 Visualization
export default function draw() {
	// Model and projection
	const result = build('antiprism');

	// Readings
	return {
		stage,
		drawables: result.drawables,
		readings: [
			{
				id: 'docked-modules',
				label: 'Docked modules',
				value: result.docked
			},
			{
				id: 'socket-collars',
				label: 'Socket collars',
				value: result.joints
			}
		]
	};
}
