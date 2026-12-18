import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { ff } from './studio-claims.ts';

const root = 'exports/studio/';
const parent = 'seer-216836d8-seats';
const base = root + 'archive/' + parent;
const read = (path: string) => JSON.parse(readFileSync(path + '.json', 'utf8'));
export function contradictionEdit(outline = false) {
    const baseline = read(base);
    const report = read(root + 'cycles/' + parent + '/report');
    assert.equal(
        createHash('sha256')
            .update(readFileSync(base + '.mp4'))
            .digest('hex'),
        report.sha256,
    );
    assert.equal(baseline.source, report.source);
    const game = read('data/games/' + report.source);
    const event = (seq: number, type: string) => {
        const row = game.events.find((e: { seq: number }) => e.seq === seq);
        assert(row?.visibility.scope === 'public' && row.type === type);
        return row.data;
    };
    const deck = event(18, 'board.status').entries.find((entry: { key: string }) => entry.key === 'deck').value;
    assert.deepEqual(
        deck.split(', ').filter((role: string) => role.startsWith('Seer')),
        ['Seer'],
    );
    const claim = event(196, 'player.spoke');
    assert.equal(claim.playerId, 'Claude-3');
    assert(claim.text.includes("I'M the Seer. I checked center cards 2 and 3: Seer and Insomniac."));
    const vote = event(561, 'vote.cast');
    assert.equal(vote.voterId, 'GPT-4');
    assert.equal(vote.choice, 'Claude-1');
    assert(vote.reason.includes('Claude-3’s center Seer result'));
    return {
        ...baseline,
        contradiction: {
            ...(outline ? { outline } : {}),
            parent,
            sha256: report.sha256,
            review: 'seer-216836d8-ballot',
            events: [18, 196, 561],
            mode: 'Illustrate two claims without assigning either center slot. Identical audio.',
        },
    };
}

export function renderContradiction(asset: string) {
    const outline = asset.endsWith('-outline');
    const edit = contradictionEdit(outline);

    const filters: string[] = [];
    function plate(
        start: number,
        end: number,
        x: number,
        y: number,
        width: number,
        height: number,
        text: string,
        color: string,
        size: number,
    ) {
        const when = ":enable='between(t," + start + ',' + end + ")'";
        filters.push(
            'drawbox=x=' + x + ':y=' + y + ':w=' + width + ':h=' + height + ':color=0x071320:t=fill' + when,
            "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='" +
                text +
                "':fontcolor=0x" +
                color +
                ':fontsize=' +
                size +
                ':x=' +
                (x + width / 2) +
                '-tw/2:y=' +
                (y + height / 2) +
                '-th/2' +
                when,
        );
    }
    if (outline) {
        // Both slots stay face down. The recording gives the pair, not which one is which.
        filters.push(
            "drawbox=x=445:y=288:w=117:h=47:color=0xffcb65:t=4:enable='between(t,10.2,12.22)'",
            "drawbox=x=310:y=149:w=87:h=66:color=0xffcb65:t=3:enable='between(t,10.2,12.22)'",
        );
        plate(10.2, 12.22, 100, 335, 760, 39, 'ONE SEER CARD. CLAUDE-3 NEEDS TWO.', 'ffcb65', 25);
        plate(26.94, 29.99, 60, 327, 840, 48, 'CLAUDE-3 CLAIMED SEER BOTH IN HAND AND IN THE CENTER', 'ffce74', 22);
        plate(30, 32.24, 60, 327, 840, 48, 'SO GPT-4 VOTED OUT... CLAUDE-1.', 'ffce74', 25);
    } else {
        plate(10.2, 12.22, 430, 290, 169, 39, 'SEER HERE TOO?', 'ffcb65', 18);
        plate(10.2, 12.22, 130, 333, 700, 37, 'CLAUDE-3 CLAIMS THE ONLY SEER TWICE', 'ffcb65', 23);
        plate(27.1, 29.95, 100, 329, 760, 42, 'CLAUDE-3 CLAIMED SEER AT HIS SEAT AND IN THE CENTER', 'ffce74', 21);
        plate(29.96, 32.2, 100, 329, 760, 42, 'GPT-4 USED THAT CLAIM AGAINST CLAUDE-1', 'ffce74', 23);
    }
    const output = root + asset;
    ff('-i', base + '.mp4', '-vf', filters.join(','), '-c:v', 'libx264', '-crf', '16', '-c:a', 'copy', output + '.mp4');
    const audio = (path: string) => ff('-i', path + '.mp4', '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
    assert(audio(base).equals(audio(output)));
    writeFileSync(output + '.json', JSON.stringify(edit, null, 2));
}
