// The lineup's ten pictures, taken ahead of time by tools/bake_pictures.py from the real 3D stage.
import stamp from './pictures/stamp.json';
const files = import.meta.glob('./pictures/*.webp', { eager: true, query: '?url', import: 'default' });
export const TEAM_PICTURES = Object.keys(files).sort().map((k) => files[k]);
// taken of these same teams? A new name or a newly confirmed duo needs new pictures
export const picturesFit = (teams) => TEAM_PICTURES.length === teams.length && stamp.teams === JSON.stringify(teams);
