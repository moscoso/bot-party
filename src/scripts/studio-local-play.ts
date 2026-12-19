import { latePayoffs } from './studio-delayed.ts';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRng } from '../engine/rng.ts';
import { makeBoard, hiddenWords, clueProblem, other, reveal, remaining } from '../games/codenames/rules.ts';
import { winningCallback, type RaceScene } from './studio-winning-clue.ts';
import { STANDARD_WORDS } from '../games/codenames/words.ts';
import { publicRetries } from './studio-retries.ts';

const seed = Number(process.argv[2]);
if (!Number.isSafeInteger(seed) || seed < 1) throw Error('Supply a positive integer seed');
const root = 'exports/studio/';
const lock = root + 'worker.lock';
const directory = root + 'local-play/' + seed;
const selector = createHash('sha256').update(readFileSync('src/scripts/studio-targets.ts')).digest('hex');
const model = 'Qwen2.5-1.5B-Instruct';
const board = makeBoard(STANDARD_WORDS, createRng(seed));
const events: Array<{seq:number; type:string; visibility:{scope:string}; data:Record<string,unknown>}> = [];
const emit = (type:string, data:Record<string,unknown>) =>
    events.push({seq:events.length+1, type, visibility:{scope:'public'}, data});
const delayedSelector = createHash('sha256').update(readFileSync('src/scripts/studio-delayed.ts')).digest('hex');
const settings = {delayedSelector, seed, model, selector, variant:'one target and one guess per turn', constrainedGuess:true, temperature:0.7, topP:0.9};
if (existsSync(root + 'STOP') || existsSync(directory)) throw Error('Paused or existing run');
writeFileSync(lock,String(process.pid),{flag:'wx'});
try {
    mkdirSync(directory,{recursive:true});
    const save = (key:string, data:unknown) =>
        writeFileSync(directory + '/' + key + '.json',JSON.stringify(data,null,2));
    const winningSelector = createHash('sha256').update(readFileSync('src/scripts/studio-winning-clue.ts')).digest('hex');
    const scenes: RaceScene[] = [];
    save('plan',{...settings, winningSelector});
    const child = spawn('tts-server/.venv/Scripts/python.exe',['-u','studio/local-play.py'],
        {windowsHide:true,stdio:['pipe','pipe','inherit'],timeout:240000});
    const replies = createInterface({input:child.stdout})[Symbol.asyncIterator]();
    let calls = 0, tokens = 0;
    async function ask(prompt:string, options?:string[]):Promise<string> {
        if (existsSync(root+'STOP') || calls >= 90 || tokens > 18000) throw Error('Inference limit');
        child.stdin.write(JSON.stringify({prompt,options,seed:seed+(++calls)})+'\n');
        const response = await replies.next();
        if (response.done) throw Error('Local inference exited');
        const reply = JSON.parse(response.value);
        tokens += reply.tokens;
        return reply.answer.trim().toUpperCase();
    }
    const constrainedClues: number[] = [];
    try {
        let team = board.first;
        const clues: string[] = [];
        emit('board.words',{words:hiddenWords(board)});
        for (let round=1; round<=25; round++) {
            const options = hiddenWords(board);
            const targets = board.cards.filter(card => !card.revealed && card.color === team).map(card=>card.word);
            const target = await ask('Pick one word for your teammate to guess. Choose the easiest word to describe with a single clue. Options: ' +
                targets.join(', ') + '. Reply with the word alone.', targets);
            if (!targets.includes(target)) throw Error('Unrecognized target');
            let clue = '';
            const rejected = new Set<string>([...options,...clues]);
            for (let attempt=0; attempt<6; attempt++) {
                if (attempt === 5) {
                    // Keep the last try model-selected but limit decoding to legal vocabulary.
                    const legal = STANDARD_WORDS.filter(word => !rejected.has(word) && !clueProblem(word, board));
                    const choice = await ask('Give one associated English word for ' + target + '. Output the word alone.',legal);
                    if (legal.includes(choice)) {
                        clue = choice;
                        constrainedClues.push(round);
                    }
                    break;
                }
                const answer = await ask('Give one English word related to ' + target +
                    '. It must be different from these forbidden words: ' + [...rejected].join(', ') +
                    '. Reply with one word only. Your clue for ' + target + ' is:');
                const candidate = answer.match(/^[A-Z]+/)?.[0];
                if (!candidate) continue;
                if (!rejected.has(candidate) && !clueProblem(candidate,board)) {
                    clue = candidate;
                    break;
                }
                rejected.add(candidate);
            }
            if (!clue) throw Error('No legal clue at turn '+round);
            clues.push(clue);
            let guess = '';
            for (let attempt=0; attempt<3; attempt++) {
                const answer = await ask('Which ONE word in this list is most related to '+clue+'? '+
                    options.join(', ')+'. Reply with just the chosen word from the list.', options);
                const word = answer.match(/[A-Z]+/)?.[0];
                if (word && options.includes(word)) {guess=word; break;}
            }
            if (!guess) throw Error('No legal guess at turn '+round);
            const result = reveal(board,guess,team);
            emit('codenames.turn',{team,clue,intended:[target],guess,outcome:result.outcome});
            // Only event order matters for detection. No production timeline exists yet.
            scenes.push({seq:events.length, team, clue, intended:[target], guess, outcome:result.outcome,
                start:0, after:{red:remaining(board,'red'), blue:remaining(board,'blue')}});
            if (result.winner) emit('codenames.result',{winner:result.winner,reason:result.reason});
            save('game',{...settings,events,calls,tokens,constrainedClues});
            console.log('turn',round,'calls',calls);
            if (result.winner) break;
            team = other(team);
        }
        const ranked = publicRetries(events as unknown as Parameters<typeof publicRetries>[0]);
        const delayed = latePayoffs(events as unknown as Parameters<typeof latePayoffs>[0]);
        const winning = winningCallback(scenes);
        save('ranking',{selector,ranked,calls,tokens,delayedSelector,delayed,winningSelector,
            winningEvents:winning ? [winning.miss.seq, winning.win.seq] : []});
        console.log({ranked,calls,tokens});
    } catch (error) {
        save('failure',{calls,tokens,constrainedClues,reason:error instanceof Error ? error.message : 'Inference failed'});
        throw error;
    } finally {
        child.stdin.end();
        child.kill();
    }
} finally {
    unlinkSync(lock);
}
