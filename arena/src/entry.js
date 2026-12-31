// The opening is its own small script, so the film is on screen before the site's 3D (a hundred times bigger)
// has even been asked for. Everything else is fetched once the film has what it needs.
import './style.css';
import { initWalkout, filmSafe } from './walkout-ui.js';

initWalkout();
filmSafe().then(() => import('./main.js'));
