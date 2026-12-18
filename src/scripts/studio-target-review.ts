import { registerPreview } from './studio-previews.ts';
import { constants, copyFileSync, existsSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const root = 'exports/studio/';
for (const [input, name] of [
    ['labeled', 'target-stage'],
    ['knock', 'target-knock'],
]) {
    for (const extension of ['.mp4', '.json']) {
        const file = root + 'target-late/' + input + extension;
        const archive = root + 'archive/' + name + extension;
        if (existsSync(archive)) assert(readFileSync(file).equals(readFileSync(archive)));
        else copyFileSync(file, archive, constants.COPYFILE_EXCL);
    }
    registerPreview(name);
}
