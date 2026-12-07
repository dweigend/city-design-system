import type { LatticeVariant } from '../../../lib/domain/city-volume';
import type { townStudy } from './study';

type Study = ReturnType<typeof townStudy>;
export type StudyContext = ReturnType<Study['context']>;
export type StudyResult = ReturnType<Study['build']>;

export type StudyRequest =
	| { kind: 'build'; id: number; lattice: LatticeVariant; wholeTown: boolean }
	| { kind: 'cancel'; id: number };

export type StudyReply =
	| { kind: 'context'; context: StudyContext }
	| { kind: 'stock'; stock: ReturnType<Study['stock']> }
	| { kind: 'result'; id: number; result: StudyResult }
	| { kind: 'error'; id: number; message: string };
