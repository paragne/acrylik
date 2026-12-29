import { buildTable } from '../mixing/mixer';
import { createShapesHandler, type ShapesRequest } from './shapes-handler';

const handle = createShapesHandler(buildTable(), reply => self.postMessage(reply));

self.onmessage = ({ data }: MessageEvent<ShapesRequest>) => handle(data);
