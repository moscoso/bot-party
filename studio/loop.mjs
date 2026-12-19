import {rallyEdit,renderRally} from '../src/scripts/studio-rally.ts';
import {dinerEdit,renderDiner,receiptEdit,renderReceipt,serviceEdit,renderService} from '../src/scripts/studio-diner.ts';
import {kitchenEdit,renderKitchen} from '../src/scripts/studio-kitchen.ts';
import {blocEdit,renderBloc,pivotEdit,renderPivot} from '../src/scripts/studio-bloc.ts';
import {partnersEdit, renderPartners,returnEdit,renderReturn} from '../src/scripts/studio-partners-reveal.ts';
import { verdictEdit, renderVerdict, callbackVerdictEdit, renderCallbackVerdict } from '../src/scripts/studio-verdict.ts';
import { benchEdit, renderBench, openingEdit, renderOpening as renderBenchOpening } from '../src/scripts/studio-bench.ts';
import { recordEdit, renderRecord } from '../src/scripts/studio-red-record.ts';
import { mugEdit, renderMug } from '../src/scripts/studio-mug.ts';
import { juryEdit as courtJuryEdit, renderJuryVote } from '../src/scripts/studio-jury-vote.ts';
import { stageEdit, renderStage } from '../src/scripts/studio-stage-floor.ts';
import { mathEdit, renderMath } from '../src/scripts/studio-same-math.ts';
import { chamberEdit, renderChamber, closeEdit, renderClose, continuityEdit, renderContinuity, checkReplayFrames } from '../src/scripts/studio-chamber.ts';
import { binEdit, renderBin, gentleEdit, renderGentle, recallEdit, renderRecall, singleCardEdit, renderSingleCard } from '../src/scripts/studio-bin.ts';
import { renderSpectrum, spectrumEdit } from '../src/scripts/studio-spectrum.ts';
import { renderPactRoom, pactRoomEdit, callbackEdit, renderCallback } from '../src/scripts/studio-pact-room.ts';
import { renderTableShow, showEdit } from '../src/scripts/studio-table-show.ts';
import { renderDouble, doubleEdit } from '../src/scripts/studio-double.ts';
import { renderRetort, retortEdit } from '../src/scripts/studio-retort.ts';
import { renderRelief, verifyRelief } from '../src/scripts/studio-relief.ts';
import { renderPond, verifyPond } from '../src/scripts/studio-pond.ts';
import { isTicket, ticketEdit, renderTicket } from '../src/scripts/studio-ticket.ts';
import { crossEdit } from '../src/scripts/studio-cross.ts';
import { courtEdit, renderCourt, replyEdit, renderReply, briskEdit, renderBrisk } from '../src/scripts/studio-night-court.ts';
import {reversalVersion,assembleReversal} from '../src/scripts/studio-reversal.ts';
import {saveMatches} from '../src/scripts/studio-matched-remarks.ts';
import {shiftAudit} from '../src/scripts/studio-shifts.ts';
import { stageStreak, streakEdit, drawStreak } from '../src/scripts/studio-streak.ts';
import { renderOpening, verifyOpening, scanOpenings } from '../src/scripts/studio-openings.ts';
import { renderNomination, verifyNomination } from '../src/scripts/studio-nomination.ts';
import { renderListener, verifyListener } from '../src/scripts/studio-listener.ts';
import { saveDuelSearch } from '../src/scripts/studio-duel-search.ts';
import { calledEdit,renderCalled } from '../src/scripts/studio-cross-call.ts';
import { tableEdit, renderTable } from '../src/scripts/studio-orbit-release.ts';
import { dimmerEdit, renderDimmer, isDimmer } from '../src/scripts/studio-dimmer-release.ts';
import { contradictionEdit, renderContradiction } from '../src/scripts/studio-contradiction.ts';
import fs from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { registerFilm } from "../src/scripts/asset-dependencies.ts";
import { read, ff, line, cache } from "./capture.mjs";
import { composeAlibi, stageAlibi, drawAlibi, verifyAlibi, recastBluff } from "../src/scripts/studio-alibi.ts";
import { verifyDuet } from "../src/scripts/studio-duet-review.ts";
import {stageEcho, verifyEcho, drawEcho,renderReactions} from "../src/scripts/studio-echo.ts";
import {stageOutfit,verifyOutfit,drawOutfit,stageFloor,stageReceipts} from "../src/scripts/studio-outfit.ts";
import { stageMatch, drawMatch, validateMatch } from "../src/scripts/studio-match.ts";
import { stageOrbit, drawOrbit, validateOrbit } from "../src/scripts/studio-orbit.ts";
import { inspectArchiveFilm } from "../src/scripts/studio-articulation.ts";
import { stageFive, drawFive, checkFive } from "../src/scripts/studio-five-show.ts";
import { prepareSeries } from "../src/scripts/studio-five-producer.ts";
import { measureHolds } from "../src/scripts/studio-holds.ts";
import { inspectReaction } from "../src/scripts/studio-reaction-motion.ts";
import { inspectOnsets } from "../src/scripts/studio-onsets.ts";
import { produce } from "./quiz.mjs";
import { encode } from "./encode.mjs";
import { stageCase, drawCase } from "../src/scripts/studio-casebook.ts";
import { stagePub, drawPub } from "../src/scripts/studio-coaster.ts";
import { stageDissent, drawDissent, audition, referenceCheck } from "../src/scripts/studio-dissent.ts";
import { scoreCall, drawCall } from "../src/scripts/studio-support.ts";
import assert from "node:assert/strict";
import { stageMidway, drawMidway, verifyMidway } from "../src/scripts/studio-midway.ts";
import { stageBeach, drawBeach, verifyBeach } from "../src/scripts/studio-beach.ts";
import { checkSpeech } from "../src/scripts/studio-clarity.ts";
import { callDiscardResult, composeDiscardStage } from "../src/scripts/studio-discard-stage.ts";
import { stageDiscard, drawDiscard, verifyDiscard } from "../src/scripts/studio-discard.ts";
import { stageShowdown, drawShowdown, verifyShowdown } from "../src/scripts/studio-showdown.ts";
import { drawBalcony, stageSecondChance, drawSecondChance, verifySecondChance } from "../src/scripts/studio-second-chance.ts";
const root = "exports/studio/",
    dir = root + "cycles/";
fs.mkdirSync(dir, { recursive: true });
const exists = fs.existsSync;
const key = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const save = (f, x) => {
    fs.writeFileSync(f + ".tmp", JSON.stringify(x, null, 2));
    fs.renameSync(f + ".tmp", f);
};
import { pending, produceHearing } from "./discovery.mjs";
import { refrainEdition } from "../src/scripts/studio-refrain.ts";
import { stagePressure } from "../src/scripts/studio-pressure.ts";
import { seerEdition } from '../src/scripts/studio-seer.ts';
import { parallelEdit, mixParallel, drawParallel } from '../src/scripts/studio-parallels.ts';
import { roomEdit, renderRoom, coverageEdit, renderCoverage } from '../src/scripts/studio-room.ts';
import { claimEdit, renderClaims, juryEdit, renderJury, buttonEdit, renderButton } from '../src/scripts/studio-claims.ts';
import { ballotEvidence } from "../src/scripts/studio-interview.ts";
import { performRefrain,verifyPerformance } from "../src/scripts/studio-performance.ts";
function evaluate(task) {
    let listenFrom;
    const file = root + task.asset;
    const edl = read(file + ".json");
    ff("-xerror", "-i", file + ".mp4", "-f", "null", "-");
    const pcm = ff("-i", file + ".mp4", "-ac", "1", "-ar", "8000", "-f", "s16le", "-");
    const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
    const seconds = samples.length / 8000;
    assert(Math.abs(seconds - edl.clock) < 0.18 && samples.some((x) => Math.abs(x) > 200));
    const cardGame = task.asset.startsWith("match/five-");
    const game = cardGame ? null : read("data/games/" + edl.source + ".json");
    const ticket = isTicket(task.id);
    if (['word-rally','word-ripples'].includes(task.id)) assert.deepEqual(edl,rallyEdit(task.id==='word-ripples'));
    else if (task.id==='kitchen-check') assert.deepEqual(edl,serviceEdit());
    else if (task.id==='kitchen-receipt') assert.deepEqual(edl,receiptEdit());
    else if (task.id==='kitchen-diner') assert.deepEqual(edl,dinerEdit());
    else if (['kitchen-order','kitchen-plop'].includes(task.id)) assert.deepEqual(edl,kitchenEdit(task.id==='kitchen-plop'));
    else if (task.id==='red-pivot') assert.deepEqual(edl,pivotEdit());
    else if (task.id==='red-bloc') assert.deepEqual(edl,blocEdit());
    else if (task.id==='red-whole') assert.deepEqual(edl,returnEdit(true));
    else if (task.id==='red-return') assert.deepEqual(edl,returnEdit());
    else if (task.id==='red-partners') assert.deepEqual(edl,partnersEdit());
    else if (task.id==='red-reprise') assert.deepEqual(edl,callbackVerdictEdit());
    else if (task.id==='red-verdict') assert.deepEqual(edl,verdictEdit());
    else if (task.id==='red-count') assert.deepEqual(edl,{...openingEdit(false),correctionWord:'THIRD'});
    else if (['red-panel','red-line'].includes(task.id)) assert.deepEqual(edl,openingEdit(task.id==='red-panel'));
    else if (task.id==='red-latch') assert.deepEqual(edl,{...benchEdit(),closeup:true,addedClick:16.875});
    else if (['red-bench','red-button'].includes(task.id)) assert.deepEqual(edl,{...benchEdit(),closeup:task.id==='red-button'});
    else if (['red-counter','red-chorus'].includes(task.id)) assert.deepEqual(edl,recordEdit(task.id==='red-chorus'));
    else if (['swap-mug','swap-mug-wide','swap-mug-fast'].includes(task.id)) assert.deepEqual(edl,mugEdit(task.id));
    else if (['word-spectrum','word-low-five'].includes(task.id)) assert.deepEqual(edl,spectrumEdit(task.baseline,task.id === 'word-low-five'));
    else if (task.id === 'seer-together') assert.deepEqual(edl,callbackEdit(line,task.baseline));
    else if (task.id === 'seer-room') assert.deepEqual(edl,pactRoomEdit(line,task.baseline));
    else if (['seer-table','seer-ballots','seer-split'].includes(task.id)) assert.deepEqual(edl,showEdit(line,task.baseline,task.id !== 'seer-table',task.id === 'seer-split'));
    else if (['seer-cold','seer-paddles','seer-grip'].includes(task.id)) assert.deepEqual(edl, doubleEdit(line,task.baseline,task.id !== 'seer-cold',task.id === 'seer-grip'));
    else if (['seer-three','seer-count'].includes(task.id)) assert.deepEqual(edl, retortEdit(line,task.baseline,task.id === 'seer-count'));
    else if (task.id.startsWith('stage-floor-')) {
        const edition = task.id.slice('stage-floor-'.length);
        assert.equal(task.asset, 'archive/' + task.id);
        assert.deepEqual({ finish: false, ...edl }, stageEdit(edition).film);
        const audio = path => ff('-i', path, '-map', '0:a', '-c', 'copy', '-f', 'adts', '-');
        if (task.after) assert(audio(file+'.mp4').equals(audio(root+'archive/stage-floor-scrub.mp4')));
    }
    else if (task.id.startsWith('same-math-')) assert.deepEqual(edl, mathEdit(task.id.endsWith('-open'),/^same-math-(cut|recast)-/.test(task.id),task.id.startsWith('same-math-recast-')));
    else if (task.id === 'divide-evidence-cut') {
        assert.deepEqual(edl, continuityEdit(task.baseline,true));
        checkReplayFrames(file);
    }
    else if (task.id === 'divide-continuity') assert.deepEqual(edl, continuityEdit(task.baseline));
    else if (task.id === 'divide-focus') assert.deepEqual(edl, closeEdit());
    else if (task.id === 'divide-chamber') assert.deepEqual(edl, chamberEdit());
    else if (task.id === 'divide-relief-room') verifyRelief(file, task.baseline);
    else if (['word-pond-close', 'word-pond-call'].includes(task.id)) verifyPond(file, task.baseline);
    else if (['word-perfect', 'word-replay', 'word-flip'].includes(task.id))
        assert.deepEqual(edl, streakEdit(task.id !== 'word-perfect', task.id === 'word-flip'));
    else if (task.id.startsWith('opening-')) verifyOpening(task);
    else if (task.id === 'high-listener-panel') verifyListener(file, task.baseline, game);
    else if(task.id.startsWith('reversal-')){
        const transfer = task.id === 'reversal-transfer';
        assert.deepEqual(edl,reversalVersion(line,task.id==='reversal-hook',transfer));
        if(transfer){
            const audio = path => ff('-i',path,'-map','0:a','-c','copy','-f','adts','-');
            assert(audio(file+'.mp4').equals(audio(root+'archive/'+task.after+'.mp4')));
        }
    } else if(['court-jury','court-grouped'].includes(task.id)){
        assert.deepEqual(edl,courtJuryEdit(task.id === 'court-grouped'));
    } else if(task.id === 'court-brisk'){
        assert.deepEqual(edl,briskEdit());
    } else if(task.id === 'court-reply'){
        assert.deepEqual(edl,replyEdit());
    } else if(task.id.startsWith('court-')){
        assert.deepEqual(edl,courtEdit(task.after,task.id.endsWith('-wide')));
        const audio=path=>ff('-i',path,'-map','0:a','-c','copy','-f','adts','-');
        assert(audio(file+'.mp4').equals(audio(root+'archive/'+task.after+'.mp4')));
    } else if(task.id.startsWith('cross-')&&task.id.endsWith('-called')){
        assert.deepEqual(edl,calledEdit(game,task.after));
        const video = path => ff('-i',path,'-map','0:v','-c','copy','-f','hash','-');
        assert(video(file+'.mp4').equals(video(root+'archive/'+task.after+'.mp4')));
    } else if(task.id.startsWith('cross-')){
        assert.deepEqual(edl,crossEdit(game,line,task.id.endsWith('-brief')));
    } else if(["orbit-full","orbit-inside"].includes(task.id) || isDimmer(task.id)) {
        const theatre = isDimmer(task.id);
        assert.deepEqual(edl, theatre ? dimmerEdit(task.id) : tableEdit(task.id));
        const audio = path => ff('-i',path,'-map','0:a','-c','copy','-f','adts','-');
        const baseline = theatre ? "orbit-theatre-dimmer-panel" : "orbit-name";
        assert(audio(file+'.mp4').equals(audio(root+'match/'+baseline+'.mp4')));
        validateOrbit(edl,game);
    } else if(ticket) {
        assert.deepEqual(edl,ticketEdit(task.id));
        if(edl.compare){
            const audio = path => ff('-i',path,'-map','0:a','-c','copy','-f','adts','-');
            assert(audio(file+'.mp4').equals(audio(root+'archive/ticket-unanimous.mp4')));
        }
    }
    else if(cardGame) checkFive(edl);
    else if(task.id.startsWith('parallel-')) assert.deepEqual(edl,parallelEdit(task.pair,task.id.endsWith('-cut')));
    else if(/^seer-216836d8-(double|outline)$/.test(task.id)) assert.deepEqual(edl,contradictionEdit(task.id.endsWith('-outline')));
    else if(/^seer-216836d8-(jury|button|room|coverage|seats)$/.test(task.id)){
        const extra=task.id.endsWith('-jury')?{}:{
            button:buttonEdit(),
            ...(/-(room|coverage|seats)$/.test(task.id)?{room:roomEdit()}:{}),
            ...(/-(coverage|seats)$/.test(task.id)?{coverage:coverageEdit(task.id.endsWith('-seats'))}:{})
        };
        assert.deepEqual(edl,{...seerEdition(game,'seer-216836d8-call'),claims:claimEdit(true,true),jury:juryEdit(game),...extra});
    }
    else if(/^seer-216836d8-(paddles|ballot|turn)$/.test(task.id)) {
        assert.deepEqual(edl,{...seerEdition(game,'seer-216836d8-call'),claims:claimEdit(!task.id.endsWith('-paddles'),task.id.endsWith('-ballot'))});
    }
    else if(task.asset.startsWith('archive/seer-')) assert.deepEqual(edl,seerEdition(game,task.id));
    else if(task.asset.startsWith("archive/pressure-")) {
        const {interview,...edit}=edl;
        const mic=/-(mic|panel|cost)$/.test(task.id);
        if(mic) assert.equal(interview.baseline,read(root+"cycles/"+task.id.replace(/-(mic|panel|cost)$/,"-dodge")+"/report.json").sha256);
        if(task.id.endsWith('-cost')){
            assert.deepEqual(edit.interviewEvidence,ballotEvidence(game));
            delete edit.interviewEvidence;
        }
        assert.deepEqual(edit,stagePressure(game,line,/-(cut|dodge|mic|panel|cost)$/.test(task.id),mic||task.id.endsWith('-dodge')));
    }
    else if(task.asset.startsWith("archive/refrain-")) {
        if (/-(reaction|stage|evidence)$/.test(task.id)) {
            verifyPerformance(task.id,edl);
            const {reuse,...edit}=edl;
            assert.deepEqual(edit,refrainEdition(game,line,task.id.replace(/-(reaction|stage|evidence)$/,"-pause")));
        } else assert.deepEqual(edl,refrainEdition(game,line,task.id));
    }
    else if(task.asset.startsWith("archive/duet-")) verifyDuet(file,edl,game);
    else if(task.asset.startsWith("archive/echo-")) verifyEcho(edl,game);
    else if(task.asset.startsWith("match/outfit-")) verifyOutfit(edl,game);
    else if(task.asset.startsWith("match/alibi-")) verifyAlibi(edl,game);
    else if (['discard-nomination', 'discard-names'].includes(task.id)) verifyNomination(file, game);
    else if (task.id === "discard-single-card") assert.deepEqual(edl, singleCardEdit());
    else if (task.id === "discard-recall") assert.deepEqual(edl, recallEdit());
    else if (task.id === "discard-gentle") assert.deepEqual(edl, gentleEdit());
    else if (["discard-cold", "discard-straight"].includes(task.id)) assert.deepEqual(edl, binEdit(task.id === "discard-cold"));
    else if(task.asset.startsWith("match/discard-")) verifyDiscard(edl,game);
    else if(task.asset.startsWith("match/showdown-")) verifyShowdown(edl,game);
    else if(task.asset.startsWith("match/beach-")) verifyBeach(edl,game,task.asset);
    else if(task.asset.startsWith("match/midway-")) verifyMidway(edl,game,task.asset);
    else if (task.asset.startsWith("match/second-")) {
        verifySecondChance(edl, game);
        assert.equal(edl.early, !task.asset.endsWith("-late"));
        assert.equal(Boolean(edl.clues), /-(clues|balcony|stagger)$/.test(task.asset));
        assert.equal(Boolean(edl.balcony),['second-balcony','second-stagger'].includes(task.id));
        assert.equal(Boolean(edl.stagger), task.id==='second-stagger');
        if(edl.balcony){
            const audio = path => ff('-i',path,'-map','0:a','-c','copy','-f','adts','-');
            assert(audio(file+'.mp4').equals(audio(root+'match/second-clues.mp4')));
        }
    }
    else if(task.asset.startsWith("match/office-")) {
        assert.equal(edl.source, "game-1770576565819");
        assert.equal(edl.training, !task.asset.endsWith("-plain"));
        assert.equal(Boolean(edl.margin), /-(margin|gutter)$/.test(task.asset));
        assert.equal(Boolean(edl.narrow), task.asset.endsWith("-gutter"));
        assert.equal(Boolean(edl.bonus),/-(bonus|stamp)$/.test(task.asset));
        assert.equal(Boolean(edl.impact),task.asset.endsWith("-stamp"));
        assert.equal(edl.timeline.length, 10);
        assert.equal(game.location, "Bank");
        assert.equal(game.endReason, "Spy guessed wrong!");
        assert.equal(game.winner, "civilians");
        assert.deepEqual(game.players.filter(p=>p.isSpy).map(p=>p.name), ["Claude"]);
        for (const [i, turn] of game.turns.entries()) {
            const pair = edl.timeline.slice(2*i+1, 2*i+3);
            assert.deepEqual(pair.map(c=>[c.turn,c.role,c.text]), [
                [i+1,turn.asker,turn.question], [i+1,turn.target,turn.answer],
            ]);
        }
        assert.equal(edl.timeline[1].file,edl.timeline[7].file);
    }
    else if(task.asset.startsWith("match/orbit-")) validateOrbit(edl,game);
    else if(task.asset.startsWith("match/")) validateMatch(edl,game.events);
    const spoken = edl.timeline.filter((e) => e.seq);
    for (const shot of spoken) {
        if (['kitchen-check','kitchen-diner','kitchen-receipt','kitchen-order','kitchen-plop','divide-evidence-cut','divide-continuity','divide-focus','divide-chamber','divide-relief-room'].includes(task.id)) {
            const event = game.events.find(e => e.seq === shot.seq && e.visibility.scope === 'public');
            assert(event && (event.data.voterId ?? event.data.playerId) === shot.role);
            assert((event.data.reason ?? event.data.text).includes(shot.text));
            continue;
        }
        // The campaign short verifies its local takes against public excerpts in verifyOutfit.
        if (task.id.startsWith('same-math-')) continue; // mathEdit checks each public excerpt and its voice file.
        if (ticket || task.id.startsWith('opening-') || task.id === 'high-listener-panel' || task.asset.startsWith("match/outfit-")) continue;
        const e = game.events.find((e) => e.seq === shot.seq && e.visibility.scope === "public");
        assert(e && /^[a-f0-9]{24}$/.test(shot.id));
        const text = read("data/voice/" + shot.id + ".json").text;
        assert(e.data.text === text || e.data.reason === text || e.text.endsWith(text));
    }
    const choices = edl.timeline.filter((e) => e.kind === "predict" || (!edl.linear && e.shot === "ballots"));
    const flags = [];
    if(task.id.startsWith('cross-') && !task.after && spoken.some(cue=>cue.duration>15)){
        const shorter=crossEdit(game,line,true);
        if(shorter.clock<edl.clock-1) flags.push('extended-testimony');
    }
    if(ticket && !edl.compare && edl.votes.filter(v=>v.current!==v.previous).length===3){
        flags.push('unseen-switches');
    }
    if (task.asset.startsWith("dissent/")) {
        const script = audition(task.lead, game.events);
        assert.deepEqual(edl.script, script);
        assert.equal(edl.condensed, task.asset.endsWith("-spread"));
        assert.equal(edl.inside, task.asset.endsWith("-inside"));
        if (task.asset.endsWith("-reference")) {
            assert(edl.reference);
            assert.deepEqual(edl.reference, referenceCheck(task.lead, game.events));
        }
        const lines = edl.condensed ? script.lines.filter((line,i)=>i===1||i===script.lines.findIndex(row=>row[5]==='THE ROOM')) : script.lines;
        assert.equal(edl.timeline.length, lines.length);
        for (const [index,cue] of edl.timeline.entries()) {
            assert.equal(cue.text, lines[index][1]);
            assert.equal(cue.eventId, lines[index][4]);
        }
    }
    if (task.asset.startsWith("coaster/")) {
        const script = read("studio/coaster.json");
        assert.equal(script.source, edl.source);
        for (const cue of edl.timeline) {
            assert.equal(cue.text, script.lines[cue.index][1]);
            assert.equal(cue.eventId, script.lines[cue.index][4]);
            if (!cue.eventId) continue;
            const event = game.events.find(e => e.seq === cue.eventId && e.visibility.scope === "public");
            assert(event && event.data.text.includes(cue.text) && cue.speaker === event.data.playerId);
        }
        if (edl.timeline.find(cue => cue.index === 4).t > 12) flags.push("late-odds");
        if (task.asset.startsWith("coaster/retake-")) {
            const original = read(root + "coaster/wager.json");
            const request = read(root + "directions/" + task.id + ".json");
            assert.deepEqual(edl.timeline.map(c => c.index), original.timeline.map(c => c.index));
            for (const [position, cue] of edl.timeline.entries()) {
                const prior = original.timeline[position];
                assert.equal(cue.voice, prior.voice);
                assert.equal(cue.seed, prior.seed);
                if (cue.index === request.line) {
                    assert.notEqual(cue.file, prior.file);
                    listenFrom = Math.max(0, cue.t - 1);
                } else assert.equal(cue.file, prior.file);
            }
        }
    }
    if (edl.story && spoken.find(s=>s.seq===edl.story.retaliation)?.t > 40) flags.push("late-retaliation");
    if (task.asset.startsWith("support/")) {
        const script = read("studio/support.json");
        assert(edl.mode.startsWith("Fully scripted") && edl.source === script.source);
        assert(edl.refs.every((n) => game.events.some((e) => e.seq === n && e.visibility.scope === "public")));
        for (const cue of edl.timeline) assert.equal(cue.text, script.lines[cue.index][1]);
        if (edl.variant !== "vote") flags.push("test-button");
    }
    if (task.asset.startsWith("quiz/")) {
        const misses = edl.timeline.filter((e) => e.kind === "reveal" && !e.correct);
        for (const r of edl.timeline.filter((e) => e.kind === "reveal")) {
            const original = game.events.find((e) => e.seq === r.result && e.visibility.scope === "public");
            assert(original.data.word === r.answer && (original.data.outcome === "correct") === r.correct);
        }
        if (misses.length >= 2 && !choices.length) flags.push("predictable-misses");
        if (choices.length && seconds > 54) flags.push("slow-quiz");
        for (const c of choices) {
            assert(c.choices.includes(c.answer) && new Set(c.choices).size === 3);
            assert(edl.timeline.find((e) => e.kind === "reveal" && e.result === c.result).t > c.t + c.duration / 1000);
        }
    }
    if (task.asset.startsWith("duel/") && !edl.interactive && !edl.linear) flags.push("no-viewer-vote");
    const check = {
        probe: "structure-v1",
        seconds,
        ...(listenFrom !== undefined ? {listenFrom} : {}),
        choices: task.asset.startsWith("dissent/") ? 1 : choices.length,
        voiceLines: spoken.length || edl.timeline.length,
        flags,
        source: edl.source,
        sha256: createHash("sha256")
            .update(fs.readFileSync(file + ".mp4"))
            .digest("hex"),
        status: "Decoded and source-checked. Creative review pending.",
        limitations: "Pacing flags propose trials only. They cannot measure enjoyment.",
    };
    return check;
}
async function work(task) {
    const start = Date.now(),
        folder = dir + task.id + "/";
    fs.mkdirSync(folder, { recursive: true });
    const record = {
        ...task,
        started: new Date(),
        revision: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
        costUSD: 0,
        configHash: key(task),
    };
    if (!exists(folder + "intent.json")) save(folder + "intent.json", record);
    try {
        if (!exists(root + task.asset + ".mp4")) {
            for (let attempt = 0; attempt < 2; attempt++) {
                if (exists(root + "STOP")) throw Error("Cancelled");
                try {
                    if (['word-rally','word-ripples'].includes(task.id)) await renderRally(root+task.asset,task.id==='word-ripples');
                    else if (task.id==='kitchen-check') renderService(root+task.asset);
                    else if (task.id==='kitchen-receipt') renderReceipt(root+task.asset);
                    else if (task.id==='kitchen-diner') renderDiner(root+task.asset);
                    else if (['kitchen-order','kitchen-plop'].includes(task.id)) renderKitchen(root+task.asset,task.id==='kitchen-plop');
                    else if (task.id==='red-pivot') renderPivot(root+task.asset);
                    else if (task.id==='red-bloc') renderBloc(root+task.asset);
                    else if (task.id==='red-whole') renderReturn(root+task.asset,true);
                    else if (task.id==='red-return') renderReturn(root+task.asset);
                    else if (task.id==='red-partners') renderPartners(root+task.asset);
                    else if (task.id==='red-reprise') renderCallbackVerdict(root+task.asset);
                    else if (task.id==='red-verdict') renderVerdict(root+task.asset);
                    else if (task.id==='red-count') renderBenchOpening(root+task.asset,false,true);
                    else if (['red-panel','red-line'].includes(task.id)) renderBenchOpening(root+task.asset,task.id==='red-panel');
                    else if (task.id==='red-latch') renderBench(root+task.asset,true,true);
                    else if (['red-bench','red-button'].includes(task.id)) renderBench(root+task.asset,task.id==='red-button');
                    else if (['red-counter','red-chorus'].includes(task.id)) renderRecord(root+task.asset,task.id==='red-chorus');
                    else if (['swap-mug','swap-mug-wide','swap-mug-fast'].includes(task.id)) renderMug(root+task.asset);
                    else if (['word-spectrum','word-low-five'].includes(task.id)) renderSpectrum(root+task.asset,task.baseline);
                    else if (task.id === 'seer-together') renderCallback(root+task.asset,line,task.baseline);
                    else if (task.id === 'seer-room') renderPactRoom(root+task.asset,line,task.baseline);
                    else if (['seer-table','seer-ballots','seer-split'].includes(task.id)) renderTableShow(root+task.asset,line,task.baseline);
                    else if (['seer-cold','seer-paddles','seer-grip'].includes(task.id)) renderDouble(root + task.asset,line,task.baseline);
                    else if (['seer-three','seer-count'].includes(task.id)) renderRetort(root + task.asset,line,task.baseline);
                    else if (task.id.startsWith('stage-floor-')) await renderStage(task.id.slice('stage-floor-'.length), true);
                    else if (task.id.startsWith('same-math-')) await renderMath(root+task.asset,task.id.endsWith('-open'));
                    else if (['divide-continuity','divide-evidence-cut'].includes(task.id)) renderContinuity(root+task.asset,task.baseline);
                    else if (task.id === 'divide-focus') renderClose(root + task.asset);
                    else if (task.id === 'divide-chamber') renderChamber(root + task.asset);
                    else if (task.id === 'divide-relief-room') renderRelief(root + task.asset, task.baseline);
                    else if (['word-pond-close', 'word-pond-call'].includes(task.id)) renderPond(root + task.asset, task.baseline);
                    else if (['word-perfect', 'word-replay', 'word-flip'].includes(task.id))
                        await encode(root + task.asset, stageStreak(root + task.asset), drawStreak);
                    else if (task.id.startsWith('opening-')) renderOpening(task);
                    else if (task.id === 'high-listener-panel') renderListener(root + task.asset, task.baseline);
                    else if(task.id.startsWith('reversal-')) assembleReversal(line,task.id==='reversal-hook',root+task.asset,0,task.id==='reversal-transfer');
                    else if (['court-jury','court-grouped'].includes(task.id)) renderJuryVote(root+task.asset);
                    else if (task.id === 'court-brisk') renderBrisk(root+task.asset);
                    else if (task.id === 'court-reply') renderReply(root+task.asset);
                    else if (task.id.startsWith('court-')) renderCourt(task.after,root+task.asset);
                    else if (task.id.startsWith('cross-') && task.id.endsWith('-called')) renderCalled(read('data/games/'+task.story.source+'.json'),task.id);
                    else if (isDimmer(task.id)) renderDimmer(task.id);
                    else if (["orbit-full","orbit-inside"].includes(task.id)) renderTable(task.id);
                    else if (isTicket(task.id)) renderTicket(task.id);
                    else if (["archive/duet-ballot","archive/duet-accuse"].includes(task.asset)) {
                        const {renderBallot} = await import("../src/scripts/studio-debate.ts");
                        renderBallot(task.asset === "archive/duet-accuse");
                    } else if (["archive/duet-debate","archive/duet-close"].includes(task.asset)) {
                        const {renderDebate} = await import("../src/scripts/studio-debate.ts");
                        renderDebate(task.asset === "archive/duet-close");
                    } else if (task.asset === "archive/duet-pair") {
                        execFileSync(process.execPath, ["src/scripts/studio-duet.ts", "--pair"], {
                            timeout: 120000, windowsHide: true,
                        });
                    } else if (["match/alibi-night","match/alibi-fall","match/alibi-focus","match/alibi-evidence"].includes(task.asset)) {
                        composeAlibi(task.asset);
                    } else if (task.asset === "match/outfit-receipts") {
                        stageReceipts();
                    } else if (["match/outfit-floor","match/outfit-wide","match/outfit-lining","match/outfit-tailored","match/outfit-curtain"].includes(task.asset)) {
                        stageFloor(task.asset);
                    } else if (task.asset.startsWith("match/outfit-")) {
                        await encode(root + task.asset,stageOutfit(task.asset),drawOutfit);
                    } else if (task.asset === "match/alibi-cast") {
                        recastBluff();
                    } else if (task.asset.startsWith("match/alibi-")) {
                        await encode(root + task.asset, stageAlibi(task.asset,cache), drawAlibi);
                    } else if (['discard-nomination', 'discard-names'].includes(task.id)) {
                        const baseline = read(root + 'cycles/discard-verdict/report.json');
                        renderNomination(root + task.asset, read('data/games/' + baseline.source + '.json'));
                    } else if (["match/discard-commentary", "match/discard-verdict"].includes(task.asset)) {
                        callDiscardResult(task.asset);
                    } else if (["match/discard-cinema","match/discard-feature"].includes(task.asset)) {
                        composeDiscardStage(task.asset);
                    } else if (task.id === "discard-single-card") {
                        renderSingleCard(task.asset);
                    } else if (task.id === "discard-recall") {
                        renderRecall(task.asset);
                    } else if (task.id === "discard-gentle") {
                        renderGentle(task.asset);
                    } else if (["discard-cold", "discard-straight"].includes(task.id)) {
                        renderBin(task.asset);
                    } else if (task.asset.startsWith("match/discard-")) {
                        await encode(root + task.asset, stageDiscard(task.asset, line), drawDiscard);
                    } else if (task.asset.startsWith("match/showdown-")) {
                        await encode(root + task.asset, stageShowdown(task.asset, line), drawShowdown);
                    } else if (task.asset.startsWith("match/beach-")) {
                        await encode(root + task.asset, stageBeach(task.asset), drawBeach);
                    } else if (task.asset.startsWith("match/midway-")) {
                        await encode(root + task.asset, stageMidway(task.asset), drawMidway);
                    } else if (task.asset.startsWith("match/second-")) {
                        const path = root + task.asset;
                        await encode(path, stageSecondChance(path, !task.asset.endsWith("-late")), ['second-balcony','second-stagger'].includes(task.id)?drawBalcony:drawSecondChance);
                    } else if (task.asset.startsWith("match/five-")) {
                        const series = task.asset.match(/^match\/five-series-([1-9]\d{0,2})-/);
                        if (series) await prepareSeries(Number(series[1]));
                        if (["match/five-comeback","match/five-toys","match/five-encore"].includes(task.asset) && !exists(root+"toys/takes.json")) {
                            execFileSync("tts-server/.venv/Scripts/python.exe",["studio/perform.py","toys"],{
                                timeout:300000,windowsHide:true,env:{...process.env,BOT_PARTY_WORKER_PID:String(process.pid)},
                            });
                        }
                        const film=stageFive(task.asset.split("/")[1]);
                        if (film.toySet) {
                            const {drawToys}=await import("../src/scripts/studio-toys.ts");
                            await encode(root+task.asset,film,drawToys,root+"toys/");
                        } else await encode(root + task.asset, film, drawFive);
                    }
                    else if (task.asset.startsWith("match/office-")) {
                        if (!exists(root + "office/takes.json")) {
                            execFileSync(process.execPath, ["src/scripts/studio-office.ts", "--cast"], {
                                timeout: 380000, windowsHide: true,
                                env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) },
                            });
                        }
                        const {stageOffice, drawOffice} = await import("../src/scripts/studio-office.ts");
                        const {path, film} = stageOffice(!task.asset.endsWith("-plain"),/-(bonus|stamp)$/.test(task.asset),
                            task.asset.endsWith("-stamp"), /-(margin|gutter)$/.test(task.asset), task.asset.endsWith("-gutter"));
                        assert.equal(path,root+task.asset);
                        await encode(path,film,drawOffice);
                    }
                    else if (task.asset.startsWith("match/orbit-")) await encode(root + task.asset, stageOrbit(task.asset.split("/")[1]), drawOrbit);
                    else if (task.asset.startsWith("match/")) await encode(root + task.asset, stageMatch(task.asset.split("/")[1],line), drawMatch);
                    else if (task.asset.startsWith("dissent/")) await encode(root + task.asset, stageDissent(task), drawDissent);
                    else if (/^archive\/echo-[0-9a-f]{8}-(seats|crowd|bump)$/.test(task.asset)) renderReactions(task.asset);
                    else if (task.asset.startsWith("archive/echo-")) await encode(root + task.asset,stageEcho(task.story,task.asset,line,ff),drawEcho);
                    else if (/^refrain-[a-f0-9]{8}-(reaction|stage|evidence)$/.test(task.id)) performRefrain(task.id);
                    else if (/^pressure-[a-f0-9]{8}-(mic|panel|cost)$/.test(task.id)) {
                        const {renderInterview}=await import("../src/scripts/studio-interview.ts");
                        renderInterview(task.id);
                    }
                    else if(/^seer-216836d8-(double|outline)$/.test(task.id)) renderContradiction(task.asset);
                    else if(/^seer-216836d8-(coverage|seats)$/.test(task.id)) renderCoverage(task.id.endsWith('-seats'));
                    else if(task.id==='seer-216836d8-room') renderRoom(task.id);
                    else if(task.id.startsWith('parallel-')) await encode(root+task.asset,mixParallel(task.pair,task.id),drawParallel);
                    else if(task.id==='seer-216836d8-button') renderButton();
                    else if(task.id==='seer-216836d8-jury') renderJury(task.id,read('data/games/'+task.story.source+'.json'));
                    else if(/^seer-216836d8-(paddles|ballot|turn)$/.test(task.id)) renderClaims(task.id);
                    else if (task.asset.startsWith("archive/")) {
                        if(task.id==='seer-216836d8-call' && !exists(root+'seer/takes.json')){
                            execFileSync("tts-server/.venv/Scripts/python.exe", ["studio/perform.py","seer"], {
                                timeout:180000, windowsHide:true,
                                env:{...process.env,BOT_PARTY_WORKER_PID:String(process.pid)}
                            });
                        }
                        await produceHearing(task);
                    }
                    else if (task.asset.startsWith("coaster/"))
                        await encode(root + task.asset, stagePub(task.asset.split("/")[1]), drawPub);
                    else if (task.asset.startsWith("quiz/")) await produce(task.asset.split("/")[1]);
                    else if (task.asset.startsWith("casebook/"))
                        await encode(root + task.asset, stageCase(task.asset.split("/")[1]), drawCase);
                    else if (task.asset.startsWith("support/"))
                        await encode(root + task.asset, scoreCall(task.asset.split("/")[1]), drawCall);
                    else {
                        const version = task.asset.split("/")[1];
                        if (["reckoning", "verdict"].includes(version) && !exists(root + version + "/takes.json")) {
                            execFileSync("tts-server/.venv/Scripts/python.exe", ["studio/perform.py", version], {
                                timeout: 180000, windowsHide: true,
                                env: { ...process.env, BOT_PARTY_WORKER_PID: String(process.pid) },
                            });
                        }
                        execFileSync(process.execPath, ["studio/noir.mjs", version], {
                            timeout: 540000,
                        });
                    }
                    break;
                } catch (error) {
                    if (attempt) throw error;
                }
            }
        }
        const result = evaluate(task);
        // A failed diagnostic must never discard a playable performance.
        if (/^archive\/echo-[0-9a-f]{8}-(crowd|bump)$/.test(task.asset)) {
            try {
                save(folder+"reaction-motion.json",inspectReaction(task.asset,result.sha256));
            } catch(error) {
                save(folder+"reaction-error.json",{reason:error.message.split("\n")[0].slice(0,160)});
            }
        }
        if (task.asset.startsWith("coaster/retake-")) {
            try {
                checkSpeech(task.id, task.asset, result.sha256);
            } catch (error) {
                save(folder + "clarity-error.json", {reason: error.message.split("\n")[0].slice(0,160)});
            }
        }
        try {
            save(folder + "onsets.json", inspectOnsets(task.asset, result.sha256));
        } catch (error) {
            save(folder + "onsets-error.json", { reason: error.message.split("\n")[0].slice(0, 160) });
        }
        try {
            save(folder + "holds.json", measureHolds(task.asset, result.sha256));
        } catch (error) {
            save(folder + "holds-error.json", { reason: error.message.split("\n")[0].slice(0, 160) });
        }
        registerFilm(root + task.asset + ".mp4", "studio/loop.mjs", task.assetInputs ?? []);
        save(folder + "report.json", {
            ...record,
            ...result,
            finished: new Date(),
            workerSeconds: (Date.now() - start) / 1000,
        });
        if (task.asset.startsWith("match/orbit-") && !["orbit-full","orbit-inside"].includes(task.id) && !isDimmer(task.id)) {
            try {
                const measured = inspectArchiveFilm(root, task.id);
                if (task.asset.endsWith("-sync")) {
                    const baseline = read(dir + task.after + "/articulation.json");
                    const cues = asset => read(root + asset + ".json").timeline.map(({speechLevel, ...cue}) => cue);
                    assert.deepEqual(cues(task.asset), cues(task.asset.replace(/-sync$/, "")));
                    assert.equal(measured.pcmHash, baseline.pcmHash);
                    save(folder + "comparison.json", {
                        baseline: task.after, matchedAudioAndCues: true,
                        quietOpen: [baseline.quietOpen, measured.quietOpen],
                        loudOpen: [baseline.loudOpen, measured.loudOpen],
                        improved: measured.quietOpen !== null && measured.loudOpen !== null &&
                            measured.quietOpen < baseline.quietOpen && measured.loudOpen >= baseline.loudOpen,
                        scope: "Mouth movement only. Independent creative review required."
                    });
                }
            } catch (error) {
                save(folder + "measurement-error.json", {reason: error.message.slice(0,240)});
            }
        }
        console.log(task.id, result.flags, result.seconds);
    } catch (error) {
        if (!exists(root + "STOP"))
            save(folder + "failed.json", { ...record, reason: error.message.split("\n")[0].slice(0, 240) });
        console.error(task.id, error.message.slice(0, 140));
    }
}
export async function drain() {
    const lock = root + "worker.lock";
    if (exists(lock)) {
        const pid = Number(fs.readFileSync(lock, "utf8"));
        try {
            process.kill(pid, 0);
            return;
        } catch (e) {
            if (e.code !== "ESRCH") return;
        }
        fs.unlinkSync(lock);
    }
    fs.writeFileSync(lock, String(process.pid), { flag: "wx" });
    try {
        if(!exists(root+'STOP')) { saveDuelSearch(); shiftAudit(); saveMatches(); scanOpenings(); }
        while (!exists(root + "STOP")) {
            const task = pending()[0];
            if (!task) break;
            const watchdog = setTimeout(() => process.exit(124), 600000);
            try {
                await work(task);
            } finally {
                clearTimeout(watchdog);
            }
        }
    } finally {
        fs.unlinkSync(lock);
    }
}
if (process.argv[1]?.endsWith("loop.mjs")) {
    if (process.argv.includes("--probe")) console.log(JSON.stringify(pending().map(({id,hypothesis})=>({id,hypothesis}))));
    else if (process.argv.includes("--dry")) console.log(pending());
    else await drain();
}
