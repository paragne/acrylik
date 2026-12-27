import './style.css';
import { paints } from './mixing/paints';
import { createPaintList } from './ui/paint-list';

document.querySelector('#paints')!.append(createPaintList(paints));
