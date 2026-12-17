import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const root = 'exports/studio/';
const directory = root + 'directions/';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const identifier = (value: object) =>
    'retake-' + createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

export function direction(line: number, instruction: string, hypothesis: string) {
    assert([13, 4, 5, 6, 7, 8, 10, 11, 12].includes(line), 'Choose a line from the wager edition');
    for (const value of [instruction, hypothesis])
        assert(typeof value === 'string' && value.trim().length >= 12 && value.length <= 320);
    const request = { line, instruction: instruction.trim(), hypothesis: hypothesis.trim() };
    // Repeating a direction should reuse the take even if the hypothesis is rephrased.
    return { ...request, id: identifier({ line, instruction: request.instruction }) };
}

function loadDirection(id: string) {
    assert(/^retake-[a-f0-9]{16}$/.test(id));
    const saved = read(directory + id + '.json');
    const result = direction(saved.line, saved.instruction, saved.hypothesis);
    assert.equal(result.id, id);
    return result;
}

export function correctiveDirection(line: number, word: string) {
    // Only use a word in the fixed public script. Recognition text cannot direct the actor.
    if (!/^[a-z]{4,18}$/.test(word)) return;
    const text: string = read('studio/coaster.json').lines[line]?.[1] ?? '';
    if (
        !text
            .toLowerCase()
            .split(/[^a-z]+/)
            .includes(word)
    )
        return;
    return direction(
        line,
        'Conversational American English. Say ' +
            word.toUpperCase() +
            ' distinctly with a clear final consonant. A small beat before that word, then finish the thought in one dry breath.',
        'The repeated word ' +
            word +
            ' was lost in recognition. Does one dry reading recover the callback without flattening the joke?',
    );
}

function corrections() {
    const requests = new Map<string, ReturnType<typeof direction>>();
    if (!existsSync(directory)) return requests;
    for (const name of readdirSync(directory).sort()) {
        if (!/^retake-[a-f0-9]{16}\.json$/.test(name)) continue;
        try {
            const prior = loadDirection(name.slice(0, -5));
            const folder = root + 'cycles/' + prior.id + '/';
            if (!existsSync(folder + 'clarity.json') || !existsSync(folder + 'report.json')) continue;
            const report = read(folder + 'report.json');
            const check = read(folder + 'clarity.json');
            if (report.asset !== 'coaster/' + prior.id || check.hash !== report.sha256 || check.asset !== report.asset)
                continue;
            const cue = check.cues.find(
                (item: { text: string }) => item.text === read('studio/coaster.json').lines[prior.line][1],
            );
            if (cue?.repeated?.length !== 1) continue;
            const request = correctiveDirection(prior.line, cue.repeated[0]);
            // The same word always yields the same ID, even if the correction fails.
            if (request && request.id !== prior.id && !existsSync(directory + request.id + '.json'))
                requests.set(request.id, request);
        } catch {
            continue;
        }
    }
    return requests;
}

export function retakeTrials() {
    if (!existsSync(directory)) return [];
    const trials = readdirSync(directory)
        .filter((file) => /^retake-[a-f0-9]{16}\.json$/.test(file))
        .flatMap((file) => {
            try {
                const { id, hypothesis } = loadDirection(file.slice(0, -5));
                return [{ id, hypothesis, asset: 'coaster/' + id, impact: 39, after: 'collect-wager' }];
            } catch {
                return [];
            }
        });
    for (const request of corrections().values()) {
        trials.push({
            id: request.id,
            hypothesis: request.hypothesis,
            asset: 'coaster/' + request.id,
            impact: 39,
            after: 'collect-wager',
        });
    }
    return trials;
}

export function retake(id: string) {
    if (!existsSync(directory + id + '.json')) {
        const generated = corrections().get(id);
        assert(generated);
        writeFileSync(directory + id + '.json', JSON.stringify(generated, null, 2), { flag: 'wx' });
    }
    const request = loadDirection(id);
    const original = read('studio/coaster.json');
    const [role, text, gap] = original.lines[request.line];
    const folder = root + id + '/';
    if (!existsSync(folder + 'takes.json')) {
        mkdirSync(folder, { recursive: true });
        const script = {
            ...original,
            seed: original.seed + request.line,
            lines: [[role, text, gap, request.instruction]],
        };
        writeFileSync(folder + 'script.json', JSON.stringify(script, null, 2));
        execFileSync('tts-server/.venv/Scripts/python.exe', ['studio/perform.py', id], {
            windowsHide: true,
            stdio: 'inherit',
            timeout: 240000,
            env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) },
        });
    }
    const take = read(folder + 'takes.json').takes[0];
    assert.equal(take.text, text);
    assert.equal(take.role, role);
    assert.equal(take.seed, original.seed + request.line);
    assert.equal(take.instruction, original.voices[role][1] + ' ' + request.instruction);
    return { line: request.line, take, folder };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    assert(!existsSync(root + 'STOP'), 'Studio paused');
    const [line, instruction, hypothesis] = process.argv.slice(2);
    const request = direction(Number(line), instruction, hypothesis);
    mkdirSync(directory, { recursive: true });
    const path = directory + request.id + '.json';
    if (!existsSync(path)) writeFileSync(path, JSON.stringify(request, null, 2), { flag: 'wx' });
    console.log(JSON.stringify(loadDirection(request.id)));
}
