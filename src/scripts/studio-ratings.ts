import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const directory = 'exports/studio/ratings/';
interface Product {
    answer: string;
    decoys: string[];
    script: string[];
}
interface Take {
    role: string;
    file: string;
    duration: number;
    text: string;
}
interface Review extends Take {
    t: number;
    index: number;
}
interface Round {
    answer: string;
    options: string[];
    t: number;
    lines: Review[];
    reveal: number;
}
interface Film {
    source: string;
    fps: number;
    clock: number;
    mode: string;
    rounds: Round[];
    timeline: Review[];
}
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const config: { seed: number; rounds: Product[] } = read('studio/one-star.json');

export function prepareCast() {
    const model = read(directory + 'improv-' + config.seed + '.json');
    const voices = {
        commuter: ['serena', 'English. A furious commuter. Dry, indignant, precise and funny.'],
        sleeper: [
            'aiden',
            'English. A tired man complaining to customer service, with an increasingly absurd grievance.',
        ],
        guest: ['ryan', 'English. An utterly exasperated hotel guest leaving a formal product review.'],
    };
    const roles = Object.keys(voices);
    const lines = config.rounds.flatMap((product, i) =>
        product.script.map((text, j) => [
            roles[i],
            text,
            0.24,
            ['Start as a serious complaint.', 'Explain with quiet irritation.', 'Deliver the punchline deadpan.'][j],
        ]),
    );
    for (const [index, record] of model.records.slice(3, 6).entries()) {
        assert.equal(record.answer, 'alarm clock');
        lines.push(['sleeper', record.text, 0.24, lines[3 + index][3]]);
    }
    const script = JSON.stringify({ voices, seed: config.seed, lines }, null, 2);
    const path = directory + 'script.json';
    if (existsSync(path)) assert.equal(readFileSync(path, 'utf8'), script);
    else writeFileSync(path, script);
}
