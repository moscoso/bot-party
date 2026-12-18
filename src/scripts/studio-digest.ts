import { scanPartners } from './studio-partners.ts';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { discoverClaimLeads } from './studio-discovery.ts';
import { comparisons, prioritizePairs } from './studio-comparisons.ts';
import { producerObservation, screeningEvidence } from './studio-reviews.ts';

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

export function digest(root: string, now: number, revision: string) {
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
                (row.start + row.duration) +
                's',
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
        ...discoverClaimLeads().map(({source,peek,draw,ballot}) =>
            'Public replay lead · '+source+' · Peek '+peek+' matches draw report '+draw+', yet ballot '+ballot+' alleges a conflict. Check the context before editing.\n'),
        ...scanPartners().flatMap(({ source, leads }) => leads.map(lead =>
            'Returning nominee · ' + source + ' · A no voter at ' + lead.reason + ' proposes the same chancellor at ' +
            lead.offer + '. Compare ballots ' + lead.rejected + ' and ' + lead.accepted + ' with policy ' + lead.policy +
            '. The earlier objection may concern the pairing.\n')),
        '## Watch for these questions',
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
    ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const root = 'exports/studio';
    if (existsSync(join(root, 'STOP'))) throw Error('Studio paused');
    const now = Date.now();
    const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const content = digest(root, now, revision);
    mkdirSync(join(root, 'reports'), { recursive: true });
    const path = join(root, 'reports', new Date(now).toISOString().replace(/[:.]/g, '-') + '.md');
    writeFileSync(path, content, { flag: 'wx' });
    console.log(path);
}
