import { serveExplainers } from '../_explainers/serve';
import { createLandscapeScenes } from './explainer-scenes';

serveExplainers(createLandscapeScenes());
