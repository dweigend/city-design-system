import type { Family, SurfaceLevel } from '../../domain/material';

export const familyLabels: Record<Family, string> = {
	board: 'Painted board',
	card: 'Grey board',
	cork: 'Cork',
	stripe: 'Stripe laminate',
	perforated: 'Perforated sheet',
	acrylic: 'Lit acrylic',
	ground: 'Ground'
};
export const levelLabels: Record<SurfaceLevel, string> = {
	near: 'Near',
	mid: 'Mid',
	far: 'Far',
	plain: 'Plain',
	pencil: 'Pencil'
};
