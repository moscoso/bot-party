import { latePayoffs } from './studio-delayed.ts';
import { featured } from './studio-featured.ts';
import { actingQueue, episodeMotion } from './studio-episode-motion.ts';
import { scanAdvice } from './studio-advice.ts';
import { scanWolfVotes } from './studio-wolf-votes.ts';
import { scanRetries } from './studio-retries.ts';
import {scanSplits} from './studio-model-split.ts';
import {scanTestimony} from './studio-testimony.ts';
import {scanReplies,shortlist} from './studio-reply-scan.ts';
import { scanPartners } from './studio-partners.ts';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { discoverClaimLeads } from './studio-discovery.ts';
import { comparisons, prioritizePairs } from './studio-comparisons.ts';
import { listeningProgress, producerObservation, screeningEvidence } from './studio-reviews.ts';

export function inWindow(value: string, now: number) {
    const age = now - Date.parse(value);
    return age >= 0 && age < 86400000;
}

// Quotes from reviewers and viewer feedback stay plain text, including any embedded Markdown.
function literal(value: unknown) {
    return String(value)
        .replace(/\s+/g, ' ')
        .slice(0, 500)
        .replace(/[\\*_`<>\[\]()#|]/g, '\\$&');
}

export function digest(root: string, now: number, revision: string, replies?:ReturnType<typeof scanReplies>) {
    const episodes = new Map<string,string>();
    const recent = (value: string) => inWindow(value, now);
    const links = new Map<string, string>();
    const films: string[] = [],
        failures: string[] = [],
        producerNotes: string[] = [],
        sceneNotes: string[] = [],
        listeningChecks: string[] = [],
        reviews: string[] = [];
    let seconds = 0,
        worker = 0,
        cost = 0,
        missingCost = 0,
        audio = 0,
        visual = 0;
    for (const id of readdirSync(join(root, 'cycles')).sort()) {
        if (!/^[a-z0-9-]+$/.test(id)) continue;
        const dir = join(root, 'cycles', id);
        for (const stage of ['report', 'failed']) {
            const file = join(dir, stage + '.json');
            if (!existsSync(file)) continue;
            const trial = JSON.parse(readFileSync(file, 'utf8'));
            const current = recent(trial.finished ?? trial.started);
            if (current) {
                if (Number.isFinite(trial.costUSD)) cost += trial.costUSD;
                else missingCost++;
            }
            if (stage === 'failed') {
                if (current)
                    failures.push(
                        '- ' +
                            id +
                            ' · ' +
                            (/-t NaN/.test(trial.reason) ? 'Invalid audio duration' : 'See local failure record') +
                            (existsSync(join(dir, 'report.json')) ? ' · later rendered' : ''),
                    );
                continue;
            }
            if (!/^[a-z]+\/[a-z0-9-]+$/.test(trial.asset)) continue;
            const link = existsSync(join(root, trial.asset + '.mp4'))
                ? '[' + id + '](../' + trial.asset + '.mp4)'
                : id + ' (film missing)';
            links.set(id, link);
            const title = featured.get(trial.asset);
            if (title && existsSync(join(root,trial.asset+'.mp4')) && trial.seconds > 0) {
                const duration = Math.round(trial.seconds);
                const time = Math.floor(duration/60)+'m '+String(duration%60).padStart(2,'0')+'s';
                const reviewed = screeningEvidence(dir,trial,root).review;
                episodes.set(trial.asset,'- ['+literal(title)+'](../'+trial.asset+'.mp4) · '+time+
                    ' · '+(reviewed ? 'Independent listening review recorded' : listeningProgress(root,id,trial)));
            }
            if (!current) continue;
            const evidence = screeningEvidence(dir, trial, root);
            const checkPath = join(dir, 'clarity.json');
            if (existsSync(checkPath)) {
                const check = JSON.parse(readFileSync(checkPath, 'utf8'));
                if (
                    check.hash === trial.sha256 &&
                    check.asset === trial.asset &&
                    check.probe === 'speech-agreement-v1'
                ) {
                    const issues = check.cues.filter((cue: { flags: string[] }) => cue.flags.length);
                    for (const cue of issues) {
                        listeningChecks.push(
                            '- ' +
                                link +
                                ' · ' +
                                cue.at +
                                's · ' +
                                literal(cue.flags.join(', ')) +
                                ' · Script “' +
                                literal(cue.text) +
                                '” · Recognition “' +
                                literal(cue.heard) +
                                '”',
                        );
                    }
                }
            }
            if (evidence.producer) {
                producerNotes.push('- ' + link + ' · ' + literal(evidence.producer.verdict));
            }
            if (!evidence.producer) {
                const note = producerObservation(dir, trial, root);
                if (note) sceneNotes.push('- ' + link + ' · ' + note.windows.join(', ') + ' s · ' +
                    literal(note.verdict) + ' · ' + literal(note.limitations));
            }
            if (evidence.review) audio++;
            else if (evidence.visualReview) visual++;
            const assessment = evidence.review ?? evidence.visualReview;
            if (assessment)
                reviews.push(
                    '- ' +
                        link +
                        ' · ' +
                        (assessment.legacy ? 'legacy visual' : assessment.visual ? 'visual' : 'audiovisual') +
                        (assessment.priorExposure === true ? ' (prior exposure)' : '') +
                        ' · ' +
                        literal(assessment.verdict),
                );
            seconds += trial.seconds ?? 0;
            worker += trial.workerSeconds ?? 0;
            films.push('- ' + link + ' · ' + Math.round(trial.seconds) + 's · ' + literal(trial.hypothesis));
        }
    }
    const votes: string[] = [],
        watch: string[] = [];
    const pairs = comparisons(root);
    const pending = prioritizePairs(pairs, '');
    const preview = pending.slice(0, 10);
    const queuedAudio = pending.filter(row => row.requiresAudio);
    const passes = pairs.flatMap(row => row.votes);
    const cleanReversals = pairs.filter(row =>
        row.votes.length === 2 && row.votes.every(vote => !vote.priorExposure));
    for (const row of pairs) {
        if (!row.votes.some((v) => recent(v.utc))) continue;
        const seen = row.votes.some((v) => v.priorExposure);
        const same = row.votes.length === 2 && row.votes[0].selected === row.votes[1].selected;
        const status = row.votes.length === 1 ? 'One pass' : same ? 'Same choice in both orders' : 'Disagreement';
        votes.push(
            '### ' + row.ids.map((id) => links.get(id) ?? id).join(' vs '),
            '',
            status +
                (seen ? ' · prior exposure disclosed' : ' · no prior exposure reported') +
                ' · ' +
                row.start +
                '–' +
                (row.start + row.duration) + 's' +
                (row.secondDuration ? ' and ' + row.start + '–' + (row.start + row.secondDuration) + 's' : ''),
            '',
        );
        for (const vote of row.votes) {
            const modality = vote.listening ? 'audio and sampled frames' : 'sampled frames only';
            votes.push('- ' + literal(vote.model) + ' chose ' + vote.selected + ' · ' + modality + ' · ' + literal(vote.recommendation));
        }
        votes.push('');
        if (!seen && (same || row.votes.length === 1) && row.votes[0].selected !== 'neither')
            watch.push('- ' + links.get(row.votes[0].selected) + ' · ' + literal(row.question));
    }
    const feedback = join(root, 'feedback.jsonl');
    const notes = existsSync(feedback)
        ? readFileSync(feedback, 'utf8')
              .split(/\r?\n/)
              .filter(Boolean)
              .map((line) => JSON.parse(line))
              .filter((note) => recent(note.at))
              .map(
                  (note) =>
                      '- ' +
                      literal(note.kind) +
                      ' · ' +
                      literal(note.pair) +
                      ' · ' +
                      literal(note.choice) +
                      ' · ' +
                      literal(note.note),
              )
        : [];
    return [
        '# Bot Party · 24-hour screening report',
        '',
        'Through ' + new Date(now).toISOString() + ' · [Open the studio](http://127.0.0.1:4187/)',
        '',
        '## Full 3D matches',
        '',
        ...(episodes.size ? [...featured.keys()].flatMap(asset=>episodes.get(asset) ?? []) : ['No featured match available.']),
        '',
        'Development previews with synthetic voices and staged animation. The research log below covers all experiments.',
        '',
        films.length +
            ' completed edits · ' +
            (seconds / 60).toFixed(1) +
            ' minutes including alternatives · ' +
            failures.length +
            ' failed attempts.',
        '',
        'Of these edits, ' +
            audio +
            ' have independent audio review evidence and ' +
            visual +
            ' have only visual reviews, including legacy records. Short comparisons are separate.',
        '',
        'Comparison backlog across all editions · ' + pairs.filter(row => !row.votes.length).length +
            ' pairs await a first pass and ' + pairs.filter(row => row.votes.length === 1).length +
            ' await the reverse order. Of ' + passes.length + ' accepted passes, ' +
            passes.filter(vote => vote.listening).length + ' include audio. ' + cleanReversals.length +
            ' pairs have both orders reviewed without reported prior exposure.',
        '',
        queuedAudio.length + ' pending pairs require listening. The first ' + preview.length +
            ' queue entries cover ' + new Set(preview.map(row => row.source)).size +
            ' distinct source sets. A double feature counts as one set.',
        ...(queuedAudio.length && !passes.some(vote => vote.listening)
            ? ['No paired listening verdict has been recorded. Full-film listening and generated playback files do not establish an A/B preference.']
            : []),
        '',
        'Recorded API cost $' +
            cost.toFixed(2) +
            ' · ' +
            missingCost +
            ' missing cost entries · ' +
            (worker / 60).toFixed(1) +
            ' successful worker minutes. Separately generated voices and research time are excluded.',
        '',
        '<details><summary>Internal research log and earlier edits</summary>',
        '',
        ...discoverClaimLeads().map(({source,peek,draw,ballot}) =>
            'Public replay lead · '+source+' · Peek '+peek+' matches draw report '+draw+', yet ballot '+ballot+' alleges a conflict. Check the context before editing.\n'),
        ...scanPartners().flatMap(({ source, leads }) => leads.map(lead =>
            'Returning nominee · ' + source + ' · A no voter at ' + lead.reason + ' proposes the same chancellor at ' +
            lead.offer + '. Compare ballots ' + lead.rejected + ' and ' + lead.accepted + ' with policy ' + lead.policy +
            '. The earlier objection may concern the pairing.\n')),
        ...(replies ? [
            '## Public replies to check in the edit',
            '',
            'Scanned '+replies.length+' edits with source references. One cached lead per game. Missing citations can reflect incomplete edit logs. Check the setup and the film before using a line.',
            '',
            ...shortlist(replies).map(lead=>'- '+(links.get(lead.id)??literal(lead.id))+' · '+lead.setup+' → '+lead.seq+' · '+literal(lead.playerId)+' · '+literal(lead.text)),
            '',
        ] : []),
        '## Internal comparison findings',
        '',
        'Selections from visual screenings without reported prior exposure. Single passes remain provisional. No audience performance is inferred.',
        '',
        ...(watch.length ? watch : ['No qualifying selections.']),
        '',
        '## Producer screenings with sound',
        '',
        'Full listening passes for recent edits. Excluded from independent counts.',
        '',
        ...(producerNotes.length ? producerNotes : ['No recorded full passes.']),
        '',
        '## Other producer observations',
        '',
        'Selected windows or notes without a sound score. These do not count as independent or complete listening reviews.',
        '',
        ...(sceneNotes.length ? sceneNotes : ['No additional notes.']),
        '',
        '## Lines to check by ear',
        '',
        'Local speech recognition can confuse names and accents. These are listening prompts, excluded from review counts.',
        '',
        ...(listeningChecks.length ? listeningChecks : ['No flagged lines available.']),
        '',
        '## Viewer feedback',
        '',
        ...(notes.length ? notes : ['No feedback recorded in this window.']),
        '',
        '## Visual comparisons updated',
        '',
        ...(votes.length ? votes : ['No new decisions.']),
        '',
        '## Film reviews for recent edits',
        '',
        ...(reviews.length ? reviews : ['No film reviews available.']),
        '',
        '## Failures',
        '',
        ...(failures.length ? failures : ['None recorded.']),
        '',
        '## Completed edits',
        '',
        ...films,
        '',
        'Workspace ' + literal(process.cwd()) + ' · revision ' + revision,
        '',
        '</details>',
        '',
    ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const root = 'exports/studio';
    if (existsSync(join(root, 'STOP'))) throw Error('Studio paused');
    const now = Date.now();
    const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    let replies:ReturnType<typeof scanReplies>|undefined;
    try{
        replies=scanReplies(root);
        mkdirSync(join(root,'reply-scans'),{recursive:true});
        writeFileSync(join(root,'reply-scans',now+'.json'),JSON.stringify({revision,now,selector:'addressed-replies-v1',replies},null,2),{flag:'wx'});
    }catch(error){
        console.warn('Reply scan unavailable',error);
    }
    let content = digest(root, now, revision,replies);
    content += '\n<details><summary>Internal replay discovery and offline tests</summary>\n\n';
    content += '## Full episode acting checks\n\nLowest four-second picture change within each film’s dialogue. Check with sound. A held expression may be intentional.\n\n';
    for (const [asset,title] of featured) {
        if (existsSync(join(root,'STOP'))) throw Error('Studio paused');
        try {
            const scan = episodeMotion(root,asset);
            const queue = actingQueue(root,scan);
            const lead = queue.pending[0];
            for (const note of queue.noted) {
                content += '- Producer '+note.verdict+' · '+literal(title)+' · '+note.window.start.toFixed(1)+
                    's · '+literal(note.reason)+'\n';
            }
            if (!lead) {
                content += '- '+literal(title)+' · No unreviewed eligible speech window.\n';
                continue;
            }
            const url = 'http://127.0.0.1:4187/'+asset+'.mp4#t='+Math.max(0,Math.floor(lead.start)-2);
            content += '- ['+literal(title)+']('+url+') · '+literal(lead.role)+' at '+lead.start.toFixed(1)+
                '–'+lead.end.toFixed(1)+'s · events '+lead.refs.join(', ')+' · '+scan.passages.length+
                ' sustained low-change intervals. Inspect the listener before editing.\n';
        } catch {
            content += '- '+literal(title)+' · Motion evidence unavailable.\n';
        }
    }
    try {
        const rows = scanTestimony('data/games');
        const directory = join(root,'testimony');
        mkdirSync(directory,{recursive:true});
        writeFileSync(join(directory,now+'.json'),JSON.stringify({revision,now,selector:'targeted-witness-v1',rows},null,2),{flag:'wx'});
        content += '\n\n## Targeted witnesses\n\nPublic mentions to check. Simultaneous votes do not establish order. A mention may be a defense.\n';
        for (const {source,leads} of rows) {
            const best = leads[0];
            if (!best?.confirmed || !(best.shot || best.vote)) continue;
            content += '\n- '+source+' · '+best.witness+' named '+best.suspect+' at '+best.statement+
                (best.shot?' and was eliminated at ':' and drew a vote at ')+best.target+'. Check reveal '+best.reveal+'.';
        }
    } catch (error) {
        console.warn('Witness scan unavailable',error);
    }
    try {
        const rows = scanSplits('data/games');
        const directory = join(root,'model-splits');
        mkdirSync(directory,{recursive:true});
        writeFileSync(join(directory,now+'.json'),JSON.stringify({revision,now,selector:'model-split-v1',rows},null,2),{flag:'wx'});
        content += '\n\n## Split ballots by model\n\nThese are individual votes in role-based games. They cannot establish general model preferences.\n';
        for (const {source,leads} of rows) {
            for (const lead of leads) content += '\n- '+source+' · event '+lead.election+' · '+literal(lead.yes)+' voted yes ('+lead.ja.length+'), '+literal(lead.no)+' voted no ('+lead.nein.length+').'+(lead.comeback?' Check the later elimination at '+lead.comeback+'.':'');
        }
    } catch (error) {
        console.warn('Model split scan unavailable',error);
    }
    try {
        const scan = scanRetries('data/games');
        const directory = join(root, 'word-retries');
        mkdirSync(directory, { recursive: true });
        writeFileSync(join(directory, now + '.json'), JSON.stringify({revision, now, ...scan}, null, 2), {flag:'wx'});
        content += '\n\n## Repeated word targets\n';
        const candidates = scan.rows.filter(row => !row.development);
        if (!candidates.length) content += '\nNo additional recorded matches available for validation.';
        for (const row of scan.rows) {
            const best = row.ranked?.[0];
            content += '\n- ' + row.source + (row.development ? ' (development)' : ' (verify prior exposure)') +
                ' · ' + (best ? literal(best.word) + ' at events ' + best.references.join(', ') :
                    row.ranked ? 'No repeat' : 'Incomplete public evidence');
        }
    } catch (error) {
        console.warn('Word retry scan unavailable', error);
    }
    try {
        const scan = scanWolfVotes('data/games');
        const directory = join(root, 'wolf-votes');
        mkdirSync(directory, { recursive: true });
        writeFileSync(join(directory, now + '.json'), JSON.stringify({revision, now, ...scan}, null, 2), {flag:'wx'});
        content += '\n\n## Wolves voting against villagers\n\nPublic leads only. A final role cannot establish what the player knew.\n';
        for (const row of scan.rows) {
            const lead = row.leads[0];
            if (!lead) {
                content += '\n- ' + row.source + ' · No matching speech and ballot.';
                continue;
            }
            const scope = lead.sameSentence ? 'Same sentence' : 'Separate sentences, check context';
            content += '\n- ' + row.source + ' · ' + literal(lead.voterId) + ' mentioned ' + literal(lead.choice) +
                ' at ' + lead.statement + ' and voted against them at ' + lead.vote + '. ' + scope +
                '. Check reveals ' + lead.actorReveal + ' and ' + lead.targetReveal + '.';
        }
    } catch (error) {
        console.warn('Wolf ballot scan unavailable', error);
    }
    try {
        const scan = scanAdvice('data/games');
        const directory = join(root, 'advice');
        mkdirSync(directory, { recursive: true });
        writeFileSync(join(directory, now + '.json'), JSON.stringify({revision, now, ...scan}, null, 2), {flag:'wx'});
        content += '\n\n## Voting advice and reversals\n\nCheck wording and scope before editing. Ties do not prove a particular pair split.\n';
        for (const row of scan.rows) {
            const lead = row.leads?.[0];
            content += '\n- ' + row.source + ' · ' + (lead ?
                literal(lead.speaker) + ' at ' + lead.statement + ' suggested ' + literal(lead.advice) +
                '. Top vote count ' + lead.peak + ' for ' + literal(lead.leaders.join(', ')) + ' at ' + lead.tally + '.' :
                row.leads ? 'No qualifying reversal.' : 'Incomplete or inconsistent public ballot.');
            for (const split of row.splits) {
                content += '\n  - At '+split.statement+', '+literal(split.voter)+' asked '+literal(split.partner)+
                    ' to vote together. Ballots '+split.ballots.join(', ')+' eliminated '+literal(split.actual.eliminated.join(' and '))+
                    '. Had '+literal(split.voter)+' matched '+literal(split.partner)+' with all other votes fixed, out would be '+
                    literal(split.ifMatched.eliminated.join(' and ') || 'nobody')+'. Hindsight only. Votes were simultaneous.';
            }
        }
    } catch (error) {
        console.warn('Voting advice unavailable', error);
    }
    const localPlay = join(root, 'local-play');
    if (existsSync(localPlay)) {
        content += '\n\n## Offline self-play · one guess per turn\n\nSeparate Qwen experiments. These are not frontier model matches.\n';
        for (const seed of readdirSync(localPlay).filter(name => /^\d+$/.test(name))) {
            const ranking = join(localPlay, seed, 'ranking.json');
            content += '\n- Seed ' + seed + ' · ';
            if (!existsSync(ranking)) {
                const failure = join(localPlay, seed, 'failure.json');
                content += existsSync(failure) ? 'Match stopped before ranking. See the local failure record.' :
                    'No completed ranking.';
                continue;
            }
            try {
                const result = JSON.parse(readFileSync(ranking, 'utf8'));
                const production = join(localPlay, seed, 'production.json');
                if (existsSync(production)) {
                    const decision = JSON.parse(readFileSync(production, 'utf8'));
                    const id = 'local-' + seed + '-story';
                    if (decision.state === 'screening' && decision.media === id &&
                        existsSync(join(root, 'cycles', id, 'report.json'))) {
                        content += '[Watch selected match](http://127.0.0.1:4187/archive/' + id + '.mp4) · ';
                    } else if (decision.state === 'abstained') {
                        content += 'Completed without a qualifying story · ';
                    } else {
                        content += 'Production incomplete · ';
                    }
                }
                const best = result.ranked?.[0];
                content += result.calls + ' calls · ' + result.tokens + ' tokens · ' +
                    (best ? literal(best.word) + ' via ' + literal(best.clues.join(', ')) :
                        Array.isArray(result.ranked) ? 'No recurring targets.' : 'Incomplete evidence.');
                const game = JSON.parse(readFileSync(join(localPlay,seed,'game.json'),'utf8'));
                if (Array.isArray(result.winningEvents)) {
                    const finished = game.events.at(-1)?.type === 'codenames.result';
                    content += !finished ? ' Winning clue check incomplete.' :
                        result.winningEvents.length === 0 ? ' No winning clue callback.' :
                        ' Earlier miss and winning clue at events ' + result.winningEvents.join(' and ') + '.';
                }
                for (const hit of latePayoffs(game.events)) {
                    content += ' Later hit ' + literal(hit.word) + ' on ' + literal(hit.actualClue) +
                        ' at ' + hit.hit + ' after attempts ' + hit.references.join(', ') + '.';
                }
            } catch {
                content += 'Unreadable ranking.';
            }
        }
    }
    content += '\n\n</details>\n';
    mkdirSync(join(root, 'reports'), { recursive: true });
    const path = join(root, 'reports', new Date(now).toISOString().replace(/[:.]/g, '-') + '.md');
    writeFileSync(path, content, { flag: 'wx' });
    console.log(path);
}
