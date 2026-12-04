import { required } from '../../../lib/core/invariant';
import { architectureGraph } from '../../../lib/world/architecture-graph';
import type { ConnectionInput } from '../../../lib/world/architecture-connections';

const connect = required(architectureGraph.get('connect'), 'connect operation');

/** Resolves study placements and suggestions through the architecture graph's connect operation. */
export function readStudyConnections(input: ConnectionInput, suggestions = false) {
	return connect.run(input, { suggestions }).value;
}
