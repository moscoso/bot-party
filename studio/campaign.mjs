import { encode } from './encode.mjs';
import { draw, prepare } from '../src/scripts/studio-campaign.ts';

const { path, film } = prepare(process.argv.includes('--teaser'));
await encode(path, film, draw);
