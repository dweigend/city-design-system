import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	nodeCacheRevisions: {
		value: 4,
		unit: 'entries per node',
		meaning: 'Recent successful input revisions retained by one graph node',
		rationale:
			'Keeps a short sequence of parameter choices available for revisits while bounding the cache.'
	}
});

export const defaults = settingValues(settings);
