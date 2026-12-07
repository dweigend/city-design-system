type PrincipleBand = {
	id: string;
	title: string;
	principles: readonly string[];
	rule: string;
	status: 'Integrated' | 'Partial' | 'Open';
	evidence: string;
};

export const principleBands: readonly PrincipleBand[] = [
	{
		id: '01',
		title: 'Grid and addresses',
		principles: ['GRID-1', 'GRID-4', 'GRID-5'],
		rule: 'Divide the plan with the shared grid rules. Carry stable cell addresses and ports into the spatial lattice.',
		status: 'Partial',
		evidence:
			'#270 records two resolved geometry fixes and a 154-combination carrier matrix check. Full per-operation variant acceptance across plan grids, subdivisions, and spatial lattices remains open in #288.'
	},
	{
		id: '02',
		title: 'Placement and partial fill',
		principles: ['GRID-7', 'GRID-8', 'FORM-12'],
		rule: 'Reserve an addressed slot, then set the fill of the body on each axis and its setbacks. A module can occupy several connected cells where ownership and access permit.',
		status: 'Integrated',
		evidence:
			'#227 records 12/12 for slot, fill, and setback. Module and use exchanges within a persistent frame, services, and circulation (#260) and branched profiles and offset pentagonal clusters with docking faces (#263) remain open.'
	},
	{
		id: '03',
		title: 'Local frame and rotation',
		principles: ['GRID-10'],
		rule: 'Rotate or shift a body about a local pivot. Move its ports with it and resolve bearings and connections in world coordinates.',
		status: 'Partial',
		evidence: '#228 records 12/12 for the frame study.'
	},
	{
		id: '04',
		title: 'Sinking and piercing',
		principles: ['FORM-15'],
		rule: 'Name the guest, host face, depth, and joint clearance. Sinking makes a pocket. Piercing cuts through the host plate and defines a collar.',
		status: 'Partial',
		evidence: '#229 records 12/12 for the sink study.'
	},
	{
		id: '05',
		title: 'Independent shell',
		principles: ['FORM-16', 'GRID-10'],
		rule: 'Derive the shell from the core bounds. Offset it in its own frame and give its panels their own supports.',
		status: 'Integrated',
		evidence: '#231 records 12/12 for the shell study.'
	},
	{
		id: '06',
		title: 'Bridge, stair, and tube connections',
		principles: ['FORM-5', 'FORM-7'],
		rule: 'Seat a bridge, stair, or tube at real ports. Check clearance and trace structural loads to a bearing. A ladder serves circulation and carries no structural load.',
		status: 'Partial',
		evidence: '#230 records 12/12 for the span study, including expected rejections.'
	},
	{
		id: '07',
		title: 'Structure, cantilever, and foundation',
		principles: ['FORM-13', 'FORM-14'],
		rule: 'Trace module loads through members and joints into the foundation. A cantilever needs a resisting lever arm, and a suspended body needs a tension path.',
		status: 'Partial',
		evidence:
			'#230 records 12/12 for spans. Cantilevers and hangers (#249) and a fixed repeat rhythm with measured skips (#248) remain open.'
	},
	{
		id: '08',
		title: 'Subsurface and ground datum',
		principles: ['GRID-9', 'FORM-8'],
		rule: 'Extend the addressed grid 50 m below the terrain on the same plan cells and level planes. Continue the foundation load path into a bearing layer.',
		status: 'Partial',
		evidence: '#193 records a study matrix. Underground variant acceptance is pending.'
	},
	{
		id: '09',
		title: 'Addressed voids',
		principles: ['FORM-1'],
		rule: 'Address courts, shafts, passages, and loggias as empty volumes. Check access and the load path through the remaining structure.',
		status: 'Open',
		evidence: '#244 tracks the addressed void operation.'
	},
	{
		id: '10',
		title: 'Surface, facade, and roof',
		principles: ['MAT-8', 'MAT-9', 'MAT-12', 'MAT-13'],
		rule: 'Geometry supplies roles and the scene assigns materials. S1–S6 cover material, cutout, facade field, color, graphics, and roof occupancy.',
		status: 'Open',
		evidence: 'Material roles exist in the scene. The joint S1–S6 check is pending (#206).'
	},
	{
		id: '11',
		title: 'Low house, ensemble, and tower',
		principles: ['FORM-9', 'CITY-12'],
		rule: 'Use the same addressed volumes and ports across scales. Vary stories, setbacks, frames, and connections in one graph.',
		status: 'Partial',
		evidence: '#233 tracks shared acceptance across scales. The tower study records 12/12.'
	},
	{
		id: '12',
		title: 'Grammars, WFC, and synthesis',
		principles: ['LIB-11', 'FORM-9'],
		rule: 'Use shape rules to establish mass and height bands, then apply local rules within those fields. Run the rules headlessly.',
		status: 'Partial',
		evidence: '#199 tracks split and CGA operations. The two-level WFC check remains open (#240).'
	}
];

export {
	generativeMethods,
	historicalCardProvenance,
	historicalCards,
	illustrationNote,
	operationSheetNote
} from './grammar-bible';
