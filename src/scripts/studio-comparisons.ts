import { screeningAudioPath } from './studio-screening-wave.ts';
import { createHash, randomInt } from 'node:crypto';
import { existsSync, readFileSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const root = 'exports/studio';
interface Pair {
    secondDuration?: number;
    requiresAudio?: boolean;
    ids: [string, string];
    start: number;
    duration: number;
    question: string;
}
const pairs: Pair[] = [
    {
        ids: ['word-large', 'word-reprise'],
        start: 123.5,
        duration: 12,
        secondDuration: 15.4,
        requiresAudio: true,
        question: 'Which clue is in play? What did you expect the guesser to pick, and when did you feel lost?',
    },
    {
        ids: ['word-contact', 'word-large'],
        start: 46,
        duration: 9,
        question: 'Can you read the available words and still follow the players? Which word did the guesser choose?',
    },
    {
        ids: ['word-broadcast','word-contact'],
        start: 130,
        duration: 10,
        requiresAudio: true,
        question: 'When do you know whether Blue has won? Which version shows the partners reacting to the decision?',
    },
    {
        ids: ['overalls-challenge', 'overalls-continuous'],
        start: 138,
        duration: 11,
        requiresAudio: true,
        question: 'Who claims to have looked at a card and who says they took it? Which edit makes this easier to tell?',
    },
    {
        ids: ['overalls-challenge', 'overalls-claims'],
        start: 138,
        duration: 11,
        requiresAudio: true,
        question: 'What two claims does Claude connect, and does either performance clarify the connection?',
    },
    {
        ids: ['overalls-shared', 'overalls-challenge'],
        start: 189,
        duration: 8,
        requiresAudio: true,
        question: 'How does Gemini take the accusation? Does either version make the verdict feel predetermined?',
    },
    {
        ids: ['split-acting', 'split-challenge'],
        start: 86,
        duration: 8,
        requiresAudio: true,
        question: 'What do you think Claude-1 is doing while GPT-1 speaks? Which version leaves room for doubt?',
    },
    {
        ids: ['split-verdict', 'split-acting'],
        start: 195,
        duration: 25.8,
        requiresAudio: true,
        question: 'Who disagreed about the vote? What did the winning team lose? Which reactions made that clearer?',
    },
    {
        ids: ['overalls-held', 'overalls-shared'],
        start: 168.5,
        duration: 13,
        requiresAudio: true,
        question: 'Who is speaking, whose vote are they asking for and who do they want voted out? Which cut helps you tell?',
    },
    {
        ids: ['overalls-table', 'overalls-held'],
        start: 159.95,
        duration: 21,
        requiresAudio: true,
        question: 'Who does Gemini accuse? Which edit makes the argument easier to follow?',
    },
    {
        ids: ['wolf-host-2211-reprise', 'wolf-listeners-final'],
        start: 43,
        duration: 11.5,
        requiresAudio: true,
        question: 'What does the listener look at? Does that help explain the accusation?',
    },
    {
        ids: ['wolf-host-2211', 'wolf-host-2211-reprise'],
        start: 168,
        duration: 8,
        requiresAudio: true,
        question: 'What did the host say when the card turned red? Which delivery fit the ending?',
    },
    {
        ids: ['wolf-table-stakes', 'wolf-table-ballots'],
        start: 153,
        duration: 9,
        requiresAudio: true,
        question: 'Who voted differently? When could you tell, and which reaction did you notice first?',
    },
    {
        ids: ['wolf-table-stakes', 'wolf-table-deal'],
        start: 0,
        duration: 176.08,
        requiresAudio: true,
        question: 'When did the win condition become clear? Where did the match lose momentum?',
    },
    {
        ids: ['wolf-table-roles', 'wolf-table-deal'],
        start: 0,
        duration: 35,
        secondDuration: 24.15,
        requiresAudio: true,
        question: 'After the first player speaks, how does the village win? Which opening made you want to hear the reply?',
    },
    {
        ids: ['local-72615-story', 'local-72615-call'],
        start: 0,
        duration: 28.24,
        secondDuration: 29.74,
        requiresAudio: true,
        question: 'Why did Blue score? What surprised you, and when did you notice it?',
    },
    {
        ids: ['local-72616-story', 'local-72616-call'],
        start: 0,
        duration: 34.74,
        secondDuration: 36.24,
        requiresAudio: true,
        question: 'Which side helped the other? What happened on the last two guesses?',
    },
    {
        ids: ['wolf-secret', 'wolf-known'],
        start: 0,
        duration: 44.8,
        requiresAudio: true,
        question: 'What did Claude-2 know during the accusation? When did the joke land? Would you keep watching?',
    },
    {
        ids: ['pact-hands', 'pact-choices'],
        start: 0,
        duration: 38.88,
        requiresAudio: true,
        question: 'Who actually said they agreed? How did each voter vote? What did you infer from the acting alone?',
    },
    {
        ids: ['word-rally', 'word-ripples'],
        start: 54,
        duration: 19.9,
        requiresAudio: true,
        question: 'When did you know who won? What did the final replay add, and which ending would you keep?',
    },
    {
        ids: ['red-bloc','red-pivot'],
        start: 0,
        duration: 60,
        secondDuration: 43.625,
        requiresAudio: true,
        question: 'What changed the deciding player’s mind? Which cut would you finish?',
    },
    {
        ids: ['kitchen-diner','kitchen-check'],
        start: 39.75,
        duration: 11.75,
        secondDuration: 17.25,
        requiresAudio: true,
        question: 'Which ending makes the no vote easier to understand? Which would you rewatch?',
    },
    {
        ids: ['kitchen-plop', 'kitchen-diner'],
        start: 10,
        duration: 12,
        requiresAudio: true,
        question: 'Which partnership would you keep watching? Who changed their mind?',
    },
    {
        ids: ['kitchen-receipt', 'kitchen-check'],
        start: 39.75,
        duration: 21.25,
        secondDuration: 17.25,
        requiresAudio: true,
        question: 'What was the objection? Which version gives you enough time to judge it?',
    },
    {
        ids: ['kitchen-order', 'kitchen-plop'],
        start: 23,
        duration: 10,
        requiresAudio: true,
        question: 'Where does the joke land for you? Does either soundtrack distract from the result?',
    },
    {
        ids: ['red-whole', 'red-partners'],
        start: 34,
        duration: 12,
        requiresAudio: true,
        question: 'What was misleading about the investigation? Which last line works better?',
    },
    {
        ids: ['red-verdict', 'red-reprise'],
        start: 28,
        duration: 12,
        requiresAudio: true,
        question: 'Which ending is more satisfying? What do you think decided the game?',
    },
    {
        ids: ['red-latch', 'red-count'],
        start: 0,
        duration: 9,
        requiresAudio: true,
        question: 'Whose account do you trust? What evidence did you catch, and which opening would you keep watching?',
    },
    {
        ids: ['red-counter', 'red-latch'],
        start: 6,
        duration: 13,
        requiresAudio: true,
        question: 'Who has the power to act? Which version makes the decision more satisfying, and why?',
    },
    {
        ids: ['red-counter', 'red-chorus'],
        start: 5,
        duration: 11,
        requiresAudio: true,
        question: 'Which threat gets the stronger response? Who made the round six claim?',
    },
    {
        ids: ['swap-mug-wide', 'swap-mug-fast'],
        start: 0,
        duration: 10,
        requiresAudio: true,
        question: 'Which exchange has better comic timing? Who ends up holding the Drunk card?',
    },
    {
        ids: ['swap-theory', 'swap-continuous'],
        start: 16.375,
        duration: 10,
        requiresAudio: true,
        question: 'Who does the pointer single out? Which version makes the last line funnier, and what prompted that reaction?',
    },
    {
        ids: ['swap-theory', 'swap-observatory'],
        start: 16.375,
        duration: 7.15,
        requiresAudio: true,
        question: 'Who is challenging whom, and who notices first? Which scene best directs your attention to the evidence and the reaction?',
    },
    {
        ids: ['court-jury', 'court-grouped'],
        start: 22,
        duration: 19.8,
        requiresAudio: true,
        question: 'Who voted for whom, and why? Which edit made the result easiest to follow without losing suspense?',
    },
    {
        ids: ['court-41f6cde4-wide', 'court-brisk'],
        start: 0,
        duration: 26.7,
        requiresAudio: true,
        question: 'Which argument held your interest? What would you need to hear before choosing a side?',
    },
    {
        ids: ['second-clues', 'second-stagger'],
        start: 0,
        duration: 39.1,
        requiresAudio: true,
        question: 'When did you expect each side to win? What made the last guess matter, and where did your attention drift?',
    },
    {
        ids: ['stage-floor-hinge', 'stage-floor-dodge'],
        start: 6,
        duration: 9,
        requiresAudio: true,
        question: 'What was the first sign the spy had a lead? Which reply felt more convincing and why?',
    },
    {
        ids: ['stage-floor-scrub', 'stage-floor-tip'],
        start: 0,
        duration: 20.4,
        requiresAudio: true,
        question: 'When did you think the spy knew the answer? Which ending worked better, and what did you notice during the last line?',
    },
    {
        ids: ['same-math-recast-secret', 'same-math-recast-open'],
        start: 0,
        duration: 34.8,
        requiresAudio: true,
        question: 'When did you realize what was happening? Which cut made the final question more satisfying?',
    },
    {
        ids: ['same-math-cut-secret', 'same-math-cut-open'],
        start: 0,
        duration: 35,
        requiresAudio: true,
        question: 'Which ballot grabbed you? Which version made the second election most entertaining, and why?',
    },
    {
        ids: ['word-pond-call', 'word-low-five'],
        start: 41,
        duration: 10,
        requiresAudio: true,
        question: 'Who won, and which words made the difference? Which ending felt worth watching again?',
    },
    {
        ids: ['word-spectrum', 'word-low-five'],
        start: 41,
        duration: 7,
        requiresAudio: true,
        question: 'Where did you look after the winning guess? What stood out about each side?',
    },
    {
        ids: ['seer-split', 'seer-room'],
        start: 22,
        duration: 10,
        requiresAudio: true,
        question: 'Who proposed the pact, who agreed, and where did you look when the vote was announced?',
    },
    {
        ids: ['seer-room', 'seer-together'],
        start: 52,
        duration: 9.4,
        requiresAudio: true,
        question: 'What did the last line mean to you? Did either ending change your understanding of the vote?',
    },
    {
        ids: ['seer-ballots', 'seer-split'],
        start: 38,
        duration: 20,
        requiresAudio: true,
        question: 'Who voted together and who was eliminated? Which reveal was easier to follow?',
    },
    {
        ids: ['seer-grip', 'seer-split'],
        start: 10,
        duration: 50,
        requiresAudio: true,
        question: 'Which competitors did you follow? How did the vote play out, and which version held your attention?',
    },
    {
        ids: ['seer-cold', 'seer-grip'],
        start: 0,
        duration: 14,
        requiresAudio: true,
        question: 'What are the rivals arguing about? Which opening makes you want to see the vote?',
    },
    {
        ids: ['seer-count', 'seer-cold'],
        start: 0,
        duration: 17,
        requiresAudio: true,
        question: 'What is at stake, who is competing and which opening would you keep watching?',
    },
    {
        ids: ['seer-three', 'seer-count'],
        start: 22,
        duration: 15,
        requiresAudio: true,
        question: 'How did GPT-1 defend the claim? What did Claude-1 leave out, and which retort landed better?',
    },
    {
        ids: ['divide-focus', 'divide-evidence-cut'],
        start: 25,
        duration: 12,
        requiresAudio: true,
        question: 'Which piece of evidence do you remember and who made the decision? Which version felt more convincing?',
    },
    {
        ids: ['discard-gentle', 'discard-single-card'],
        start: 27,
        duration: 17,
        requiresAudio: true,
        question: 'Who has the power to eliminate a player? Why does the second reveal matter?',
    },
    {
        ids: ['divide-chamber', 'divide-focus'],
        start: 4,
        duration: 23,
        requiresAudio: true,
        question: 'Who defended whom, and who has the final decision? Which cut makes that easier to follow?',
    },
    {
        ids: ['divide-relief-room', 'divide-chamber'],
        start: 17,
        duration: 22,
        requiresAudio: true,
        question: 'What made the last result surprising given the vote? Which version makes that easier to see?',
    },
    {
        ids: ['divide-alibi', 'divide-relief-room'],
        start: 29,
        duration: 10,
        requiresAudio: true,
        question: 'Who won and how did the apology land? Which ending, if either, would you watch again?',
    },
    {
        ids: ['word-pond-close', 'word-pond-call'],
        start: 27,
        duration: 10,
        requiresAudio: true,
        question: 'What happened to Blue and what did Red do next? Which cut was easier to follow?',
    },
    {
        ids: ['word-flip', 'word-pond-close'],
        start: 27,
        duration: 10,
        requiresAudio: true,
        question: 'Which word did Blue choose? Which version made you care more about the result, if either?',
    },
    {
        ids: ['word-perfect', 'word-flip'],
        start: 29,
        duration: 22,
        requiresAudio: true,
        question: 'What ended Blue’s turn? Which ending explained the missed opportunity more clearly?',
    },
    {
        ids: ['word-perfect', 'word-replay'],
        start: 28,
        duration: 23,
        requiresAudio: true,
        question: 'Which team was about to win? Which word did they pick and what did they need? Which ending landed better?',
    },
    {
        ids: ['opening-accusation', 'opening-defense'],
        start: 0,
        duration: 21,
        requiresAudio: true,
        question: 'What choice did GPT-2 have? Which cut lets you judge the accusation and still holds your attention?',
    },
    {
        ids: ['showdown-reaction', 'opening-retort'],
        start: 0,
        duration: 33,
        requiresAudio: true,
        question: 'Which sequence makes the competing claims funnier and easier to follow? What is Gemini challenging?',
    },
    {
        ids: ['discard-names', 'opening-accusation'],
        start: 0,
        duration: 20,
        requiresAudio: true,
        question: 'What choice is under dispute? Which opening makes you want to see the outcome?',
    },
    {
        ids: ['discard-verdict', 'discard-names'],
        start: 32,
        duration: 21,
        requiresAudio: true,
        question: 'Who is Claude-3 talking about and why is the endorsement suspicious? Did either version drag?',
    },
    {
        ids: ['high-rewind', 'high-listener-panel'],
        start: 14,
        duration: 11,
        requiresAudio: true,
        question: 'What did Claude-2 assume and how did Claude-1 respond? Which version helped you follow the argument?',
    },
    {
        ids: ['high-palm', 'high-rewind'],
        start: 12,
        duration: 16,
        requiresAudio: true,
        question: 'Why does Claude-1 suspect Claude-2? Which explanation held your attention through the ballot argument?',
    },
    {
        ids: ['high-straight', 'high-palm'],
        start: 5,
        duration: 24,
        requiresAudio: true,
        question: 'Which ending rewards paying attention to the accusation? What did you notice on the final card?',
    },
    {
        ids: ['two-seats-witness', 'two-seats-verdict'],
        start: 5,
        duration: 12,
        requiresAudio: true,
        question: 'Who is accused, who objects and who receives the endorsement? Which cut was easier to follow?',
    },
    {
        ids: ['two-seats-carry', 'two-seats-cards'],
        start: 0,
        duration: 9,
        requiresAudio: true,
        question: 'What choice was left to the second speaker? Which opening made you want to hear the response?',
    },
    {
        ids: ['two-seats-loyalty', 'two-seats-carry'],
        start: 9,
        duration: 12,
        requiresAudio: true,
        question: 'Which version makes the president’s decision clearer? Who is acting on which evidence?',
    },
    {
        ids: ['two-seats-contact', 'two-seats-loyalty'],
        start: 18,
        duration: 10,
        requiresAudio: true,
        question: 'Whose original claim was wrong and why? Which reveal made the connection easier to follow?',
    },
    {
        ids: ['two-seats-host', 'two-seats-contact'],
        start: 26,
        duration: 8,
        requiresAudio: true,
        question: 'Which response to the host feels more alive? Does it imply anything misleading about the player?',
    },
    {
        ids: ['two-seats-name', 'two-seats-host'],
        start: 24,
        duration: 12,
        requiresAudio: true,
        question: 'What changed between the two scenes, and which transition held your attention?',
    },
    {
        ids: ['two-seats-straight', 'two-seats-name'],
        start: 6,
        duration: 6,
        requiresAudio: true,
        question: 'Who did the speaker say was Liberal? Compare how confidently you can identify that player by ear.',
    },
    {
        ids: ['two-seats-straight', 'two-seats-cross'],
        start: 20,
        duration: 11,
        requiresAudio: true,
        question: 'Which cut makes the change of game clearer? What did you think the second speaker was answering?',
    },
    {
        ids: ['tables-rounds', 'tables-rally'],
        start: 4,
        duration: 12,
        requiresAudio: true,
        question: 'Which exchange lands better as a joke? Can you tell which remarks came from separate games?',
    },
    {
        ids: ['reversal-record', 'reversal-transfer'],
        start: 40,
        duration: 10,
        requiresAudio: true,
        question: 'Which ending makes it easier to explain who started as Seer and why the wolves won?',
    },
    {
        ids: ['reversal-record', 'reversal-hook'],
        start: 0,
        duration: 10,
        requiresAudio: true,
        question: 'Which opening made you want to hear the rest of the argument?',
    },
    {
        ids: ['orbit-theatre-dimmer-panel', 'orbit-theatre-dimmer'],
        start: 14,
        duration: 11,
        requiresAudio: true,
        question: 'What was GPT asked? What do you remember about the answer? Which version held your attention?',
    },
    {
        ids: ['orbit-name', 'orbit-full'],
        start: 41,
        duration: 11,
        requiresAudio: true,
        question: 'What did the spy need to do? Which ending made an earlier exchange pay off, if either?',
    },
    {
        ids: ['ticket-columns', 'ticket-families'],
        start: 19,
        duration: 11,
        question: 'Who changed their votes, and which players ended up elected? Was there enough time to tell?',
    },
    {
        ids: ['target-quiet', 'target-objection'],
        start: 24,
        duration: 6,
        question: 'Who was eliminated? What did the two players do after the decision, and what stayed with you?',
    },
    {
        ids: ['target-knock', 'target-quiet'],
        start: 23,
        duration: 7,
        question: 'What did you learn about the players after the stamp? Was the result clear?',
    },
    {
        ids: ['target-warning', 'target-stage'],
        start: 8,
        duration: 21,
        question: 'When did the balance of power shift? What did you notice about each player during the threat and reply?',
    },
    {
        ids: ['target-stage', 'target-knock'],
        requiresAudio: true,
        start: 20,
        duration: 9,
        question: 'Listen to both endings. What stood out during the decision? Did anything compete with the words?',
    },
    {
        ids: ['target-warning', 'target-surprise'],
        start: 0,
        duration: 30,
        question: 'When did you know who could act first? Which moment, if any, made you want to hear the reply?',
    },
    {
        ids: ['swap-theory', 'swap-grin'],
        start: 21,
        duration: 8,
        question: 'Who delivers the last joke? What did you notice as it landed, and did anything pull your attention away?',
    },
    {
        ids: ['swap-homework', 'swap-wide'],
        start: 16,
        duration: 11,
        question: 'Who challenged whom? What did the odds refer to, and what happened as the vote was called?',
    },
    {
        ids: ['seer-216836d8-seats', 'seer-216836d8-outline'],
        start: 4,
        duration: 32,
        question: 'Whose story could be true? What did the voter rely on, and who lost the vote?',
    },
    {
        ids: ['divide-choice', 'divide-seat'],
        start: 5,
        duration: 15,
        question: 'Who vouched for whom? What made the endorsement convincing or suspicious? Did the timing of either ballot reason stand out?',
    },
    {
        ids: ['swap-homework', 'swap-theory'],
        start: 13,
        duration: 12,
        question: 'Who challenged whom? What prompted the reaction, and what was still unknown?',
    },
    {
        ids: ['divide-proof', 'divide-choice'],
        start: 24,
        duration: 14,
        question: 'Who made the choice and what made it difficult? What moment carried the most tension?',
    },
    {
        ids: ['divide-ballot', 'divide-proof'],
        start: 0,
        duration: 39,
        question: 'Why did the president choose that player? Which players won together? When did you know?',
    },
    {
        ids: ['swap-retake', 'swap-witness'],
        start: 0,
        duration: 20.29,
        question: 'Who corrected whom? Who drew the hidden card? When did you start to suspect the outcome?',
    },
    {
        ids: ['seer-216836d8-button', 'seer-216836d8-seats'],
        start: 0,
        duration: 23,
        question: 'How many players are in this exchange? What made the bluff clear or confusing?',
    },
    {
        ids: ['seer-216836d8-room', 'seer-216836d8-coverage'],
        start: 2,
        duration: 18,
        question: 'Which player reacts to the duplicate claim? Did any camera change pull you out of the game?',
    },
    {
        ids: ['seer-216836d8-button', 'seer-216836d8-room'],
        start: 0,
        duration: 23,
        question: 'Who is accusing whom? What did the center cards have to do with the argument?',
    },
    {
        ids: ['seer-216836d8-jury', 'seer-216836d8-button'],
        start: 28,
        duration: 10,
        question: 'Who made the same decision? Did you hear anything that competed with the dialogue?',
    },
    {
        ids: ['seer-216836d8-ballot', 'seer-216836d8-jury'],
        start: 12,
        duration: 23,
        question: 'Which players voted together, and why? Where did the game become harder to follow?',
    },
    {
        ids: ['seer-216836d8-paddles', 'seer-216836d8-turn'],
        start: 21,
        duration: 18,
        question: 'Who got the last laugh? Which gesture, if any, helped you follow the vote?',
    },
    {
        ids: ['seer-216836d8-call', 'seer-216836d8-paddles'],
        start: 0,
        duration: 17,
        question: 'Who is telling the truth? What did you notice in the other player’s response?',
    },
    {
        ids: ['seer-216836d8-cast', 'seer-216836d8-open'],
        start: 0,
        duration: 39,
        question: 'What did you want to find out after the second claim? Did the ballot make sense?',
    },
    {
        ids: ['pressure-216836d8-panel', 'pressure-216836d8-cost'],
        start: 8,
        duration: 14,
        question: 'What happened to the questioners? Which player did you watch at the end?',
    },
    {
        ids: ['pressure-216836d8-mic', 'pressure-216836d8-panel'],
        start: 7,
        duration: 15,
        question: 'Which players asked for a role? Where were you looking when the vote count landed?',
    },
    {
        ids: ['pressure-216836d8-dodge', 'pressure-216836d8-mic'],
        start: 0,
        duration: 9,
        question: 'Who is pressing whom? What did the listener do when the conversation turned?',
    },
    {
        ids: ['pressure-216836d8-cut','pressure-216836d8-dodge'],
        start:0,duration:11,
        question:'What did the questioner want to know? Which reply is more entertaining and why?',
    },
    {
        ids: ['refrain-c84d2380-pause', 'refrain-c84d2380-reaction'],
        start: 15,
        duration: 10,
        question: 'What is at stake for the deciding player? Which scene holds your attention through the apology?',
    },
    {
        ids: ['refrain-c84d2380-stage', 'refrain-c84d2380-evidence'],
        start: 10,
        duration: 10,
        question: 'Who checked whom, and what did they report? Which edit helped you follow the accusation?',
    },
    {
        ids: ['refrain-c84d2380-double', 'refrain-c84d2380-pause'],
        start: 10,
        duration: 8,
        question: 'Who investigated whom? Quote the claim you heard. Did either edit interrupt the speaker?',
    },
    {
        ids: ['refrain-c84d2380', 'refrain-c84d2380-bin'],
        start: 0,
        duration: 12,
        question: 'What could the player have done differently? Which opening makes you want to see the consequence?',
    },
    {
        ids: ['duet-close', 'duet-ballot'],
        start: 26,
        duration: 8,
        question: 'At what moment did you understand the outcome? Which ending made the last line land better?',
    },
    {
        ids: ['duet-pair', 'duet-close'],
        start: 17,
        duration: 10,
        question: 'Which performance made the second defense more compelling? What did you notice before the next voice?',
    },
    {
        ids: ['duet-pair', 'duet-debate'],
        start: 17,
        duration: 10,
        question: 'What did the listener do before speaking? Which exchange makes you more curious about the vote?',
    },
    {
        ids: ['duet-relay', 'duet-host'],
        start: 15,
        duration: 10,
        question: 'What happened in the vote? Which ending made the outcome more satisfying, and why?',
    },
    {
        ids: ['duet-secret', 'duet-inside'],
        start: 0,
        duration: 10,
        question: 'What do you think is happening, and which opening makes you want to hear the next player?',
    },
    {
        ids: ['office-training', 'office-gutter'],
        start: 47,
        duration: 5,
        question: 'Which version makes the speaker’s response and the visual joke easiest to follow together?',
    },
    ...['robot-blue', 'robot-gold'].map(
        (id): Pair => ({
            ids: [id, id + '-stakes'],
            start: 0,
            duration: 7,
            question: 'Which opening makes you want to watch the contest? Can you tell what the first hand is worth?',
        }),
    ),
    {
        ids: ['second-early', 'second-clues'],
        start: 0,
        duration: 10,
        question: 'Which opening makes the competition clearer and gives a newcomer a reason to keep watching?',
    },
    {
        ids: ['toy-stage', 'toy-payoff'],
        start: 25,
        duration: 10,
        question: 'Which ending makes the last play and its consequence easier to follow? Which reaction lands better?',
    },
    {
        ids: ['five-unused', 'side-stack'],
        start: 0,
        duration: 5,
        question: 'Which opening makes the stakes clearer and gives you a reason to keep watching?',
    },
    {
        ids: ['campaign-alibi', 'campaign-exchange'],
        start: 20,
        duration: 8,
        question: 'Which sequence better explains who traded what without implying a claim is proven?',
    },
    {
        ids: ['campaign-exchange', 'campaign-getaway'],
        start: 0,
        duration: 8,
        question: 'What do you want to see happen next in each match? Which gives you a stronger reason to stay?',
    },
    {
        ids: ['office-plain', 'office-training'],
        start: 47,
        duration: 12,
        question: 'Which ending delivers a stronger visual joke while keeping the result and reactions readable?',
    },
    {
        ids: ['five-series-3-callback', 'five-series-3-replay'],
        start: 19,
        duration: 5,
        question: 'Which cut makes the change in score easier to follow without introducing a second interpretation?',
    },
    {
        ids: ['five-series-3-replay', 'five-series-3-compact'],
        start: 18,
        duration: 6,
        question: 'Which team won more with a lower card? Which version makes that easiest to see on first viewing?',
    },
    {
        ids: ['midway-1771825131319-carnival', 'midway-1771825131319-encore'],
        start: 26,
        duration: 10,
        question: 'Which version makes the excuse land better? Describe any distraction during the reply.',
    },
    {
        ids: ['five-series-4-finish', 'five-series-4-strategy'],
        start: 0,
        duration: 10,
        question: 'Which opening makes you curious about the players and still explains how to win a hand?',
    },
    {
        ids: ['five-series-4-strategy', 'five-series-4-quick'],
        start: 0,
        duration: 10,
        question: 'Which opening makes the first payout easier to follow? What would keep you watching?',
    },
    {
        ids: ['beach-file', 'beach-couch'],
        start: 10,
        duration: 10,
        question:
            'Which version makes the spy’s first answer more entertaining? What did the picture add or give away?',
    },
    {
        ids: ['outfit-receipts', 'outfit-curtain'],
        start: 33,
        duration: 7.8,
        question: 'What changed about the winner at the reveal, and which ending makes the result easier to remember?',
    },
    {
        ids: ['echo-93535607-crowd', 'echo-93535607-bump'],
        start: 25,
        duration: 5,
        question: 'How did the players respond to one another? Which ending held your interest?',
    },
    {
        ids: ['outfit-radio', 'outfit-wide'],
        start: 16,
        duration: 10,
        question: 'Who objects to the nomination and why? Which visual cue most helped or distracted you?',
    },
    {
        ids: ['alibi-focus', 'alibi-evidence'],
        start: 0,
        duration: 9,
        question: 'Which cards did the first speaker claim to check? What, if anything, has the game confirmed?',
    },
    {
        ids: ['alibi-trap', 'alibi-night'],
        start: 13,
        duration: 10,
        question: 'What is GPT-4 planning to do and which cue makes the disagreement easier to follow?',
    },
    {
        ids: ['discard-cold', 'discard-gentle'],
        requiresAudio: true,
        start: 17,
        duration: 11,
        question: 'Who chose blue? Which version lets the joke land and what did the listener do?',
    },
    {
        ids: ['discard-cold', 'discard-straight'],
        start: 0,
        duration: 11,
        question: 'What did GPT-2 do and why is Claude upset? Which opening makes you want to stay for the resolution?',
    },
    {
        ids: ['discard-contrast', 'discard-seated'],
        start: 43,
        duration: 10,
        question: 'Which player discarded blue and which passed it on? Which shot makes that easier to tell?',
    },
    {
        ids: ['discard-lesson', 'discard-contrast'],
        start: 43,
        duration: 10,
        question: 'What is Claude-3 teasing GPT-2 about? Which version lets the joke land more clearly?',
    },
    {
        ids: ['discard-cover', 'discard-feature'],
        start: 38.8,
        duration: 9,
        question:
            'What does Claude-3 find suspicious? Which performance makes the joke and the listener’s reaction easier to read?',
    },
    {
        ids: ['discard-cover', 'discard-cinema'],
        start: 12,
        duration: 10,
        question:
            'Where did the blue card go? Which performance makes the listener’s change of expression easier to read?',
    },
    {
        ids: ['discard-record', 'discard-table'],
        start: 13,
        duration: 10,
        question: 'Who had a choice about the blue card? Which version makes the accusation easier to follow?',
    },
    {
        ids: ['showdown-reaction', 'showdown-listener'],
        start: 13,
        duration: 9,
        question: 'What does Gemini do when Claude claims the same card? Which timing helps the joke land?',
    },
    {
        ids: ['showdown-call', 'showdown-reaction'],
        start: 87,
        duration: 9.8,
        question: 'Who benefited from the swap and who lost? Which ending makes that easier to see, and when?',
    },
    {
        ids: ['showdown-counterplay', 'showdown-pressure'],
        start: 49,
        duration: 10,
        question: 'Which reaction makes the risk of sparing everyone easier to understand? What did the listener do?',
    },
    {
        ids: ['showdown-table', 'showdown-challenge'],
        start: 15,
        duration: 12,
        question: 'Which exchange makes the conflict and response easier to follow? What did you see the listener do?',
    },
    {
        ids: ['fourth-seat', 'pact-linear'],
        start: 33,
        duration: 11,
        question: 'Which sequence makes a simultaneous vote clearer and sustains suspense for a passive viewer?',
    },
];
// Compare the same story beat even when an edit changes its length.
export function pairDurations(pair: Pair, flipped: boolean) {
    const second = pair.secondDuration ?? pair.duration;
    return flipped ? [second, pair.duration] : [pair.duration, second];
}
export function playbackWindows(start: number, duration: number) {
    const count = Math.ceil(duration / 10);
    return Array.from({ length: count }, (_, i) => ({
        start: start + duration * i / count,
        end: start + duration * (i + 1) / count,
    }));
}

function read(file: string) {
    return JSON.parse(readFileSync(file, 'utf8'));
}
function manifest(pair: Pair, base: string) {
    const films = pair.ids.map((id) => read(join(base, 'cycles', id, 'report.json')));
    if (!films[0].source || films[0].source !== films[1].source || films[0].sha256 === films[1].sha256) return;
    if (films.some((f, index) => !/^[a-f0-9]{64}$/.test(f.sha256) || !(f.seconds >= pair.start + pairDurations(pair, false)[index]))) return;
    const hashes = films.map((f) => f.sha256);
    const key = createHash('sha256')
        .update(JSON.stringify([pair, hashes]))
        .digest('hex')
        .slice(0, 24);
    const finished = Math.max(...films.map(film => Date.parse(film.finished) || 0));
    return { key, hashes, source: String(films[0].source), finished, folder: join(base, 'comparisons', key) };
}
interface Vote {
    listening?: { audioA: string; audioB: string; start: number; end: number; endB?: number };
    model: string;
    choice: 'A' | 'B' | 'neither';
    observationA: string;
    observationB: string;
    timeA: number;
    timeB: number;
    recommendation: string;
    limitations: string;
    priorExposure: boolean;
}
export function validVote(value: Vote, pair: Pair, flipped = false) {
    const durations = pairDurations(pair, flipped);
    return (
        value &&
        ['A', 'B', 'neither'].includes(value.choice) &&
        typeof value.priorExposure === 'boolean' &&
        (!pair.requiresAudio || value.listening !== undefined) &&
        (value.listening === undefined ||
            (value.listening !== null &&
                value.listening.start === pair.start &&
                value.listening.end === pair.start + durations[0] &&
                (value.listening.endB ?? value.listening.end) === pair.start + durations[1] &&
                [value.listening.audioA, value.listening.audioB].every(
                    (note) => typeof note === 'string' && note.trim().length > 0 && note.length <= 1500,
                ))) &&
        [value.model, value.observationA, value.observationB, value.recommendation, value.limitations].every(
            (s) => typeof s === 'string' && s.trim().length > 0 && s.length <= 1500,
        ) &&
        [value.timeA, value.timeB].every((t, i) => Number.isFinite(t) && t >= pair.start && t < pair.start + durations[i])
    );
}
export function comparisons(base = root) {
    const rows = [];
    const directory = join(base, 'cycles');
    const discovered = existsSync(directory) ? readdirSync(directory).filter((id) => /^midway-\d+$/.test(id)) : [];
    const screenings = discovered.map(
        (id): Pair => ({
            ids: [id, id + '-inside'],
            start: 0,
            duration: 10,
            question: 'Which opening makes the spy’s task clearer and creates more interest in the first answer?',
        }),
    );
    const faster = discovered.map(
        (id): Pair => ({
            ids: [id + '-rush', id + '-open'],
            start: 24,
            duration: 10,
            question: 'Which presentation makes the last exchange more interesting? What do you expect from the spy?',
        }),
    );
    const callbacks: Pair[] = [];
    if (existsSync(directory)) {
        for (const id of readdirSync(directory).filter(name => /^local-\d+-callback$/.test(name))) {
            try {
                const seconds = read(join(directory,id,'report.json')).seconds;
                if (!Number.isFinite(seconds) || seconds < 1) continue;
                callbacks.push({
                    ids:[id,id.replace(/-callback$/, '-recap')], start:0, duration:Math.floor(seconds*10)/10,
                    requiresAudio:true, question:'What connected the earlier guess to the final turn? When did you notice it?',
                });
            } catch { /* An incomplete import is not ready to screen. */ }
        }
    }
    for (const pair of [...callbacks, ...screenings, ...pairs, ...faster]) {
        try {
            const match = manifest(pair, base);
            if (!match) continue;
            const { folder, hashes, key } = match;
            const votes = [];
            for (const pass of [0, 1]) {
                const file = join(folder, pass + '.json');
                if (!existsSync(file)) break;
                const result = read(file);
                if (
                    !validVote(result, pair, result.flipped) ||
                    result.key !== key ||
                    typeof result.flipped !== 'boolean' ||
                    result.hashA !== hashes[Number(result.flipped)] ||
                    result.hashB !== hashes[Number(!result.flipped)]
                )
                    break;
                if (typeof result.session !== 'string' || !/^[0-9]{8}T[0-9]{6}Z$/.test(result.session)) break;
                if (pass && (votes[0].flipped === result.flipped || votes[0].session === result.session)) break;
                const order = result.flipped ? [...pair.ids].reverse() : pair.ids;
                const selected = result.choice === 'neither' ? 'neither' : order[result.choice === 'A' ? 0 : 1];
                votes.push({ ...result, order, selected });
            }
            const verdict =
                votes.length < 2
                    ? 'pending'
                    : votes.some((v) => v.priorExposure)
                      ? 'prior exposure'
                      : votes[0].selected === votes[1].selected
                        ? votes[0].selected
                        : 'disagreement';
            rows.push({ ...pair, key, hashes, votes, verdict, source: match.source, finished: match.finished });
        } catch (error) {
            if (!(error instanceof SyntaxError) && (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        }
    }
    return rows;
}
interface ScreeningPair {
    ids: string[];
    source?: string;
    finished?: number;
    requiresAudio?: boolean;
    votes: { session: string; priorExposure: boolean }[];
}

// Count accepted passes rather than clock ticks so an idle reviewer never loses a turn.
export function prioritizePairs<T extends ScreeningPair>(rows: T[], session: string) {
    const accepted = rows.reduce((count, row) => count + row.votes.length, 0);
    const preferRepeat = accepted % 3 === 2;
    // One of every four fresh slots reaches older work, including silent studies.
    const backlog = accepted % 6 === 4;
    const lastSeen = new Map<string, string>();
    for (const row of rows) {
        if (!row.source) continue;
        for (const vote of row.votes) {
            if (vote.session > (lastSeen.get(row.source) ?? '')) lastSeen.set(row.source, vote.session);
        }
    }
    const priority = (row: T) => {
        const repeat = row.votes.length === 1;
        const preferSound = repeat || !backlog;
        return 4 * Number(repeat !== preferRepeat)
            + 2 * Number(row.votes[0]?.priorExposure === true)
            + Number(preferSound && !row.requiresAudio);
    };
    const eligible = rows.filter(row => row.votes.length < 2 && !row.votes.some(vote => vote.session === session));
    const byAge = (a: T, b: T) => (backlog ? 1 : -1) * ((a.finished ?? 0) - (b.finished ?? 0));
    // Give each game one place per round within its evidence class. The least
    // recently screened game leads, even if a different game keeps getting edits.
    const counts = new Map<string, number>();
    const ranked = eligible.sort(byAge).map(row => {
        const tier = priority(row);
        const group = tier + '/' + (row.source ?? row.ids.join('/'));
        const round = counts.get(group) ?? 0;
        counts.set(group, round + 1);
        return { row, tier, round, seen: lastSeen.get(row.source ?? '') ?? '' };
    });
    return ranked.sort((a, b) => a.tier - b.tier || a.round - b.round ||
        a.seen.localeCompare(b.seen) || byAge(a.row, b.row)).map(entry => entry.row);
}

function run() {
    if (existsSync(join(root, 'STOP'))) throw Error('Studio paused');
    const rows = comparisons();
    const [action, session, token] = process.argv.slice(2);
    if (!['--next', '--submit'].includes(action) || !/^[0-9]{8}T[0-9]{6}Z$/.test(session ?? ''))
        throw Error('Use --next SESSION or --submit SESSION TOKEN with UTC session YYYYMMDDTHHMMSSZ');
    const eligible = prioritizePairs(rows, session);
    const row = action === '--submit' || token ? eligible.find((r) => r.key === token) : eligible[0];
    if (!row) {
        if (action === '--submit') throw Error('Unknown or completed comparison');
        console.log('null');
        return;
    }
    const folder = join(root, 'comparisons', row.key);
    mkdirSync(folder, { recursive: true });
    const pass = row.votes.length;
    const orderFile = join(folder, 'order.json');
    if (!existsSync(orderFile)) writeFileSync(orderFile, JSON.stringify({ first: !!randomInt(2) }), { flag: 'wx' });
    const flipped = Boolean(read(orderFile).first) !== Boolean(pass);
    const [a, b] = flipped ? [1, 0] : [0, 1];
    const [durationA,durationB] = pairDurations(row, flipped);
    const windowsA = playbackWindows(row.start, durationA);
    const windowsB = playbackWindows(row.start, durationB);
    const unequal = durationA !== durationB;
    const { requiresAudio, hashes } = row;
    const decode = (index: number) => {
        const duration = index === a ? durationA : durationB;
        const windows = index === a ? windowsA : windowsB;
        const ticket =
            'blind-' +
            createHash('sha256')
                .update(row.ids[index] + ':' + row.hashes[index])
                .digest('hex')
                .slice(0, 20);
        // Keep source validation in the same blind resolver as full-film playback.
        // Never place asset names or reviewer notes in the media packet.
        function screening(...options: string[]) {
            const media = JSON.parse(
                execFileSync(process.execPath, ['src/scripts/studio-screen.ts', ticket, ...options], {
                    encoding: 'utf8',
                    windowsHide: true,
                    timeout: 60000,
                }),
            );
            if (media.hash !== hashes[index]) throw Error('Media changed');
            return media;
        }
        const watch = screening('--watch');
        // Reuse only the cache under the verified anonymous movie. Resolving every
        // cached segment separately would rescan the full catalogue for each one.
        function sample(start: number, duration: number, audio: boolean) {
            const stem = join(dirname(watch.path), hashes[index].slice(0, 12) + '-' + start + '-' + duration);
            const frames = stem + '.jpg';
            const wav = screeningAudioPath(stem);
            if (existsSync(frames) && (!audio || existsSync(wav))) return { frames, wav: audio ? wav : undefined };
            return screening(String(start), String(duration), ...(audio ? [] : ['--sheet']));
        }
        const segments = action === '--next' && (requiresAudio || duration > 40)
            ? windows.map(({ start, end }) => {
                  const media = sample(start, end - start, Boolean(requiresAudio));
                  return { start, end, frames: media.frames, wav: media.wav };
              })
            : [];
        const frames = action === '--submit'
            ? undefined
            : duration > 40
              ? segments[0].frames
              : sample(row.start, duration, false).frames;
        return { frames, video: watch.path, segments };
    };
    const A = decode(a),
        B = decode(b);
    const draft = join(folder, 'notes-' + pass + '-' + session + '.json');
    if (action === '--submit') {
        const vote = read(draft);
        if (!validVote(vote, row, flipped)) throw Error('Missing comparison fields or observations outside the window');
        const saved = {
            ...vote,
            session,
            key: row.key,
            flipped,
            hashA: row.hashes[a],
            hashB: row.hashes[b],
            utc: new Date().toISOString(),
            version: vote.listening ? 'listening-pair-v1' : 'visual-pair-v1',
            scope: vote.listening
                ? 'Reviewer reports listening to both comparison windows. Sampled pictures. No whole-film judgment.'
                : 'Eight sampled frames per edition. No audio or motion judgment.',
        };
        writeFileSync(join(folder, pass + '.json'), JSON.stringify(saved, null, 2), { flag: 'wx' });
        console.log(vote.listening ? 'Saved audiovisual comparison.' : 'Saved visual comparison.');
        return;
    }
    console.log(
        JSON.stringify({
            token: row.key,
            question: row.question,
            requiresAudio: row.requiresAudio ?? false,
            start: row.start,
            seconds: durationA,
            frameInterval: (durationA > 40 ? windowsA[0].end - row.start : durationA) / 8,
            overviewEnd: durationA > 40 ? windowsA[0].end : row.start + durationA,
            ...(unequal ? {
                secondsB: durationB,
                frameIntervalB: (durationB > 40 ? windowsB[0].end - row.start : durationB) / 8,
                overviewEndB: durationB > 40 ? windowsB[0].end : row.start + durationB,
            } : {}),
            A: A.frames,
            B: B.frames,
            playback: {
                A: A.video,
                B: B.video,
                start: row.start,
                end: row.start + durationA,
                ...(unequal ? {endB: row.start + durationB, windowsBySide:{A:windowsA,B:windowsB}} : {windows:windowsA}),
                segments: { A: A.segments, B: B.segments },
                note: (unequal ? 'Different end times. Use windowsBySide for each video. ' : '') + 'Watch all windows in order A then B. Eight stills can miss brief events. Recheck uncertain beats at 4 fps or higher before claiming a cue was absent. Only add listening when both audio tracks were heard.',
            },
            template: {
                model: '', choice: null, priorExposure: null, observationA: '', observationB: '',
                timeA: null, timeB: null, recommendation: '', limitations: '',
                ...(row.requiresAudio ? {
                    listening: { start: row.start, end: row.start + durationA, ...(unequal ? {endB:row.start+durationB} : {}), audioA: '', audioB: '' },
                } : {}),
            },
            draft,
        }),
    );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) run();
