import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const root = 'exports/studio/';
const read = (path: string) => JSON.parse(readFileSync(root + path, 'utf8'));
const template = read('cycles/pact-linear/wolf-recall.json');
const controls = [
    ['Claude One', 'THE WOLF WAS CLAUDE ONE'],
    ['GPT One', 'THE WOLF WAS GPT ONE'],
    ['Not established', 'THE VILLAGE WINS A WEREWOLF WAS KILLED'],
    ['Not established', 'GPT ONE SAID CLAUDE ONE WAS THE WOLF BUT CLAUDE ONE ACCUSED GPT ONE NO ROLES WERE REVEALED'],
];
const prompts = controls.flatMap(([, text]) =>
    template.trials.map((trial: { prompt: { content: string }[] }) =>
        trial.prompt.map((message) => ({ ...message, content: message.content.replace(template.ending, text) })),
    ),
);
const answers = JSON.parse(
    execFileSync('tts-server/.venv/Scripts/python.exe', ['studio/recall.py'], {
        input: JSON.stringify(prompts),
        encoding: 'utf8',
        timeout: 300000,
        windowsHide: true,
    }),
);
const options = ['Claude One', 'GPT One', 'Not established'];
const results = controls.map(([expected, text], index) => {
    const trials = template.trials.map(({ order }: { order: number[] }, i: number) => {
        const response = answers[index * 6 + i];
        const position = response.logits.indexOf(Math.max(...response.logits));
        return { order, position, answer: options[order[position]], ...response };
    });
    return { expected, text, trials, correct: trials.filter((t: { answer: string }) => t.answer === expected).length };
});
const passed = results.every((r) => r.correct === 6);
const report = {
    utc: new Date().toISOString(),
    model: template.model,
    revision: template.revision,
    critic: template.critic,
    settings: template.settings,
    implementation: createHash('sha256').update(readFileSync('studio/recall.py')).digest('hex'),
    inputs: 'Synthetic positive, swapped, absent and disputed controls. All six permutations must pass each.',
    prompts,
    results,
    passed,
};
writeFileSync(root + 'recall-controls-v1.json', JSON.stringify(report, null, 2));
console.log(
    results.map((r) => [r.expected, r.correct]),
    { passed },
);
