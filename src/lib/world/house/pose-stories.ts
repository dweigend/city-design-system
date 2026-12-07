import { scaled, sum, type Vec3 } from '../../core/geometry';
import {
	buildFreeBody,
	readPorts,
	worldBodyFrame,
	type BodyPatch,
	type ModuleBody
} from '../../domain/module-body';
import type { PlacedBody } from './body-state';
import { readBodyDirection, readBodyPoint, readRotation, transformModule } from './body-transform';
import { readExposedStoryCap } from './story-surfaces';

const zero = /* Exact arithmetic: base layer receives no pose. */ 0;
const reverse = /* Exact arithmetic: vector subtraction. */ -1;

export const storyPatchPrefix = (story: number) => `story/${story}/`;

function buildStory(
	placed: PlacedBody,
	level: number,
	angle: number,
	setbackM: number
): ModuleBody {
	const { id, stories, dimensions, profile, module } = placed;
	const [width, depth, height] = dimensions;
	const storyHeight = height / stories;
	const inset = level === 0 ? 0 : setbackM;
	const prism = buildFreeBody({
		body: id,
		frame: worldBodyFrame.frame,
		originM: [inset, inset, level * storyHeight],
		sizeM: [width - inset - inset, depth - inset - inset, storyHeight],
		profile,
		bearing: module.physical?.free ?? 'ground'
	});
	const turn = readRotation({ yaw: (level * angle) / (stories - 1) });
	const pivot: Vec3 = [width / 2, depth / 2, zero];
	return transformModule(prism, {
		point: (point) => readBodyPoint(placed, sum(pivot, turn(sum(point, scaled(pivot, reverse))))),
		direction: (direction) => readBodyDirection(placed, turn(direction))
	});
}

function readStoryPatches(levels: readonly ModuleBody[], level: number): BodyPatch[] {
	return levels[level].patches.flatMap((patch) => {
		const addressed = { ...patch, id: `${storyPatchPrefix(level + 1)}${patch.id}` };
		const neighbor =
			patch.id === 'top'
				? levels[level + 1]?.patches[0]
				: patch.id === 'base'
					? levels[level - 1]?.patches[1]
					: undefined;
		return neighbor ? readExposedStoryCap(addressed, neighbor) : [addressed];
	});
}

function readStoryPanels(levels: readonly ModuleBody[]) {
	return levels.flatMap(({ patches, physical }, level) => {
		const envelope = physical?.envelope;
		const prefix = storyPatchPrefix(level + 1);
		return envelope ? [{ skins: patches.map(({ id }) => prefix + id), envelope }] : [];
	});
}

export function poseStories(
	placed: PlacedBody,
	{
		angle = zero,
		setbackM = zero
	}: {
		angle?: number;
		setbackM?: number;
	}
): PlacedBody {
	const { id, stories, module } = placed;
	const levels = Array.from({ length: stories }, (_, level) =>
		buildStory(placed, level, angle, setbackM)
	);
	const patches = levels.flatMap((_, level) => readStoryPatches(levels, level));
	return {
		...placed,
		storyPose: { angle, setbackM },
		module: {
			...module,
			patches,
			ports: readPorts({ id, patches }),
			physical: {
				free: module.physical?.free,
				panels: readStoryPanels(levels),
				pieces: levels.flatMap((level) => level.physical?.pieces ?? [])
			}
		}
	};
}
