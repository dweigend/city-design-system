import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { checkNestSeeds } from './check-nest';

const { values } = parseArgs({ options: { out: { type: 'string' } } });
const json = JSON.stringify(checkNestSeeds(), null, 2) + '\n';
if (values.out) writeFileSync(values.out, json);
else process.stdout.write(json);
