import type { Vec3 } from '$lib/core/geometry';
import { projectFocus, type Display, type View, type ViewFit } from '$lib/scene/stage';
import type { Frame } from '../_inspector/types';
import type { ArchitectureInput } from './descriptor';
import { dissectMassing, massingSheet, massingSpecimen, massingVariants } from './massing';
import type { readQuery } from './query';
import { measureHouse, sheets, single } from './sheets';
import { readStudy, type StudyPainter } from './studies';
import { townSheet, townStage } from './town';

type StageProps = {
	display: Display;
	fit: ViewFit;
	points?: readonly Vec3[];
	landscape?: boolean;
	label: string;
};

type ArchitectureFrame = Frame & { stage: StageProps };

const houseLabel =
	'Court houses of one cell rule in neutral, Memphis, Archigram and organic styles';
const houseReadings = (figures: ReturnType<typeof measureHouse>) => [
	{
		id: 'cells',
		label: 'Cells built / void',
		value: `${figures.builtCells} / ${figures.voidCells}`
	},
	{ id: 'floor', label: 'Floor area', value: figures.floorAreaM2, precision: 0, unit: 'm²' },
	{ id: 'court', label: 'Court', value: figures.courtAreaM2, precision: 0, unit: 'm²' },
	{ id: 'storeys', label: 'Storeys', value: figures.storeys }
];

export function architectureStage(frame: Frame, view: View) {
	const stage = 'stage' in frame ? (frame as ArchitectureFrame).stage : undefined;
	if (!stage) return { display: 'normal', label: houseLabel, landscape: false } as const;
	const { fit, points, ...props } = stage;
	return { ...props, fit: points ? { ...fit, subject: projectFocus(view, fit, points) } : fit };
}

export function createArchitectureProducer(
	initial: ReturnType<typeof readQuery>,
	query: Pick<URLSearchParams, 'get' | 'has'>
) {
	const fit = {
		bearing: (initial.bearing * Math.PI) / 180,
		elevation: (initial.elevation * Math.PI) / 180
	};
	const massingFit = {
		...fit,
		bearing: query.has('bearing') ? fit.bearing : (328 * Math.PI) / 180
	};
	const studies = new Map<string, Promise<StudyPainter>>();
	let town: ReturnType<typeof townStage> | undefined;
	let massing:
		| {
				specimenKey: string;
				specimen: ReturnType<typeof massingSpecimen>;
				variant: ArchitectureInput['variant'];
				model: ReturnType<typeof massingSheet>;
		  }
		| undefined;

	function showMassing(input: ArchitectureInput): ArchitectureFrame {
		const { shape, style, seed, variant, dissection } = input;
		const specimenKey = JSON.stringify([shape, style, seed]);
		const choice = massingVariants.find(({ value }) => value === variant) ?? massingVariants[0];
		if (massing?.specimenKey !== specimenKey || massing.variant !== variant) {
			const specimen =
				massing?.specimenKey === specimenKey
					? massing.specimen
					: massingSpecimen(shape, style, seed);
			massing = { specimenKey, specimen, variant, model: massingSheet(specimen, choice) };
		}
		const { specimen, model } = massing;
		const gapM = dissection === 'exploded' ? input.gap : 0;
		const cutY =
			dissection === 'section'
				? specimen.minY + ((specimen.maxY - specimen.minY) * input.cut) / 100
				: undefined;
		const lift = (specimen.storeys - 1) * gapM;
		const points = lift
			? specimen.points.map(
					([x, y, z]) => [x, y, z === specimen.space.baseZ ? z : z + lift] as const
				)
			: specimen.points;
		return {
			kind: 'frame',
			input,
			drawables: dissectMassing(model, { gapM, cutY }),
			readings: model.measurements,
			stage: {
				display: input.massingFill,
				fit: massingFit,
				points,
				label: `Massing operators · ${choice.label}`
			}
		};
	}

	function showHouse(input: ArchitectureInput): ArchitectureFrame {
		if (input.sheet === 'town') {
			town ??= townStage(initial.relief);
			const result = townSheet(town, input.block, input, input.styles, input.detail);
			return {
				kind: 'frame',
				input,
				drawables: result.drawables,
				readings: [
					{ id: 'houses', label: 'Houses', value: result.count },
					...(result.unbuildable.length
						? [
								{
									id: 'unbuildable',
									label: 'Unbuildable parcels',
									value: result.unbuildable.length
								}
							]
						: []),
					{ id: 'cladding', label: 'Cladding', value: result.triangles, unit: 'triangles' },
					...houseReadings(result.figures)
				],
				stage: {
					display: 'normal',
					landscape: true,
					fit: { ...fit, fill: 0.64 },
					points: result.points,
					label: 'Parcel houses and their lanes in the default town'
				}
			};
		}
		const draw = Object.hasOwn(sheets, input.sheet)
			? sheets[input.sheet as keyof typeof sheets]
			: undefined;
		const { drawables, figures } = draw
			? { drawables: draw(input), figures: measureHouse(input) }
			: single(input);
		return {
			kind: 'frame',
			input,
			drawables,
			readings: houseReadings(figures),
			stage: { display: 'normal', fit, label: houseLabel }
		};
	}

	function studyStage(
		input: ArchitectureInput,
		study: NonNullable<ReturnType<typeof readStudy>>
	): StageProps {
		return {
			label: study.label,
			display: input.sheet === 'tubes' ? input.tubeFill : 'normal',
			fit: {
				...study.fit,
				...(query.has('bearing') ? { bearing: fit.bearing } : {}),
				...(query.has('elevation') ? { elevation: fit.elevation } : {})
			}
		};
	}

	function showStudy(input: ArchitectureInput, study: NonNullable<ReturnType<typeof readStudy>>) {
		let painter = studies.get(input.sheet);
		if (!painter) {
			painter = study.load().catch((error: unknown) => {
				studies.delete(input.sheet);
				throw error;
			});
			studies.set(input.sheet, painter);
		}
		const stage = studyStage(input, study);
		return painter.then((draw): ArchitectureFrame => {
			const result = draw(stage.display, input.sag);
			return {
				kind: 'frame',
				input,
				drawables: result.drawables,
				readings: result.measurements,
				stage
			};
		});
	}

	function initialFrame(input: ArchitectureInput): ArchitectureFrame {
		const study = readStudy(input.sheet);
		if (study)
			return { kind: 'frame', input, drawables: [], readings: [], stage: studyStage(input, study) };
		return input.sheet === 'massing' ? showMassing(input) : showHouse(input);
	}

	function produce(input: ArchitectureInput) {
		const study = readStudy(input.sheet);
		return study ? showStudy(input, study) : initialFrame(input);
	}

	return { initialFrame, produce };
}
