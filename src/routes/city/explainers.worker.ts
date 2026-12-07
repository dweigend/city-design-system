import { serveExplainers } from '../_explainers/serve';
import { createCityScenes } from './explainer-scenes';

serveExplainers(createCityScenes());
