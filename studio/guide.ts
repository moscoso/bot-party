import { buildLibrary } from './library.ts';
import { registerAsset } from '../src/scripts/asset-dependencies.ts';

const base = 'http://127.0.0.1:4187';
const command = process.argv[2];
if (command === 'register') {
    const [output,...inputs] = process.argv.slice(3);
    if (!output || !inputs.length) throw Error('npm run studio:register -- OUTPUT INPUT [INPUT ...]');
    const entry = registerAsset(output,inputs);
    console.log('Registered',entry.output.path,'with',entry.dependencies.length,'inputs. Reload the library.');
} else if (command === 'serve') {
    const response = await fetch(base+'/library').catch(()=>null);
    if (!response) {
        console.log('Asset library  '+base+'/library\nScreening room  '+base+'/\nBrowse only. No production worker or voice server started.');
        const server = './server.mjs';
        await import(server);
    } else if (response.ok) {
        console.log('Already running  '+base+'/library   •   Watch  '+base+'/');
    } else {
        console.error('Port 4187 is occupied. Restart the previous studio server to load the new library.');
        process.exitCode = 1;
    }
} else if (command === 'catalog') {
    const items = [...buildLibrary().values()];
    const query = process.argv.slice(3).join(' ').toLowerCase();
    const counts: Record<string,number> = {};
    for (const item of items) counts[item.kind] = (counts[item.kind] ?? 0)+1;
    console.table(counts);
    console.log(items.filter(i=>i.cut?.games.length).length+' linked cuts / '+items.filter(i=>i.cut).length+' screening videos');
    if (query) {
        for (const item of items) {
            if ([item.path,item.title,...item.tags,...item.notes,...(item.cut?.tags ?? [])].join(' ').toLowerCase().includes(query))
                console.log(item.path, '  ', Object.keys(item.links).join(' · '));
        }
    }
    console.log('Browse and tag with npm run studio. No media changed.');
} else {
    console.log(`
BOT PARTY   /   Start here
  npm run studio           Local library + screening room, no production worker
    ${base}/library     Find a game, clip, voice, script or tag
    ${base}/            Watch cuts and compare edits
  npm run studio:catalog   Count local assets and check recording links
  npm run studio:catalog -- word-large    Search without a web server
  npm run studio:register -- OUTPUT INPUT [INPUT ...]   Record inputs of an existing asset

PLAY AND REVIEW   /   Separate game app, default http://localhost:3000
  npm run demo             Fake players, no live model calls
  npm run serve            Real games, replays (#/replays), stats (#/stats), content (#/content)
  npm run dev              Same app with code reload
  npm run play             CLI game   •   npm run batch   Multiple games
  npm run export           Export replay data, not a rendered movie
  Real games and new hosted voices can cost money.

LOCAL VOICE   /   Skip for existing audio and video playback
  npm run tts:setup -- --core   First install with uv, ~8 GB, NVIDIA GPU
  npm run tts:setup             Full install for custom voices, ~17 GB
  npm run tts                   Generate new Qwen speech locally. Keep this terminal
                                open while using the game app. Default port 8765.
  Read tts-server/README.md for models, setup and troubleshooting.

CODE   /   npm run build    TypeScript     npm test    Tests
`);
}
