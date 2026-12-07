import { createSedimentProfile, Valley } from './index';

export const valleyExample = () => Valley.create({ seed: 1201 });

/** Three sediment contacts in a twelve-meter cut through the seeded valley. */
export const sedimentProfileExample = () => createSedimentProfile(1201)(150, -300, 12, 7);
