import { registerPreview } from './studio-previews.ts';
import { constants, copyFileSync, existsSync, readFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';
import assert from 'node:assert/strict';

const root = 'exports/studio/';
const endings = process.argv.includes('--endings');
const cuts = endings
    ? [
          ['target-quiet/ending', 'target-quiet'],
          ['target-objection/ending', 'target-objection'],
      ]
    : [
          ['target-late/labeled', 'target-stage'],
          ['target-late/knock', 'target-knock'],
      ];
for (const [input, name] of cuts) {
    for (const extension of ['.mp4', '.json']) {
        const file = root + input + extension;
        const archive = root + 'archive/' + name + extension;
        if (existsSync(archive)) assert(readFileSync(file).equals(readFileSync(archive)));
        else copyFileSync(file, archive, constants.COPYFILE_EXCL);
    }
    registerPreview(name);
}

if (endings) {
    const frames = (name: string) => JSON.parse(readFileSync(root + name + '/acting.json', 'utf8'));
    const quiet = frames('target-quiet');
    const objection = frames('target-objection');
    assert.equal(quiet.length, 58);
    assert.equal(objection.length, quiet.length);
    for (let i = 0; i < quiet.length; i++) {
        const { blue, objection: amount, out, ...common } = objection[i];
        assert.deepEqual(quiet[i], { ...common, blue: quiet[i].blue, objection: 0, out: false });
        if (i < 18) assert.deepEqual(quiet[i].blue, blue);
    }
    assert(objection.some((frame: { out: boolean; objection: number }) => frame.out && frame.objection > 0.9));
    ff(
        '-ss',
        '23',
        '-i',
        root + 'archive/target-quiet.mp4',
        '-ss',
        '23',
        '-i',
        root + 'archive/target-objection.mp4',
        '-filter_complex',
        '[0:v]crop=960:366:0:0[a];[1:v]crop=960:366:0:0[b];[a][b]vstack[out]',
        '-map',
        '[out]',
        '-map',
        '0:a',
        '-t',
        '7.2',
        root + 'target-objection/comparison.mp4',
    );
}
