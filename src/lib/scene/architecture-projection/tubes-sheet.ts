import { defaults, tubeSupports, walkwayLine } from '../../../config/architecture-study';
import type { Vec3 } from '../../core/geometry';
import { paintServicePipe, projectServicePipe, projectWalkableTube } from '../paths-projection';
import type { MaterialDisplay } from '../surface';
import { box, studyStock } from './study-parts';

const [offsetY, offsetZ] = defaults.tubeServiceOffsetM;
const service: readonly Vec3[] = walkwayLine.map(([x, y, z]) => [x, y - offsetY, z - offsetZ]);

export function createTubeProjection() {
	const walkway = projectWalkableTube('walkway', walkwayLine, {
		jointIndices: [defaults.tubeJointIndex]
	});
	const pipe = projectServicePipe('water-main', service, 'water', {
		jointIndices: [defaults.tubeJointIndex]
	});
	const stock = studyStock(
		'tube-supports',
		tubeSupports.map(([id, center, size]) => box(id, center, size)),
		{ color: '--model-grey', finish: 'matte' }
	);

	return (display: MaterialDisplay) => ({
		drawables: [...stock, ...walkway.drawables, ...paintServicePipe(pipe, display)],
		measurements: [
			{
				id: 'walkway-span',
				label: 'Walkway span',
				value: walkwayLine[walkwayLine.length - 1][0] - walkwayLine[0][0],
				unit: 'm'
			},
			{
				id: 'water-service',
				label: 'Water service',
				value: display === 'normal' ? 'Concealed' : 'Visible',
				unit: ''
			}
		]
	});
}
