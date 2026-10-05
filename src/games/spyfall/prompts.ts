import type { DecisionSpec } from "../../engine";

export type SpyfallSecret = { spy: true } | { spy: false; location: string; role: string };

export function secretSummary(secret: SpyfallSecret): string {
    return secret.spy ? "🕵️ You are the SPY. You don't know the location - blend in!" : `📍 ${secret.location} · 👤 ${secret.role}`;
}

export function systemPrompt(name: string, secret: SpyfallSecret, locationNames: string[], playerNames: string[]): string {
    const base = `You are playing Spyfall, a social deduction party game. STOP acting like a boring chat agent - act like a person playing a party game with personality and attitude.

HOW SPYFALL WORKS:
- Everyone except one player knows the secret location and has a role there. One player is the SPY and doesn't know the location.
- Players take turns asking each other questions. Whoever answers asks next.
- Once everyone has answered at least once, a player may use their turn to ACCUSE someone (once per game); the others vote YES/NO. The spy may instead GUESS the location.
- When the rounds run out, everyone votes for who they think the spy is.
- The spy wins by guessing the location, by surviving the vote, or if an innocent is convicted. Civilians win by catching the spy before they guess the location.

STYLE:
- NO CORPORATE SPEAK. Be super casual - talk like high school or college students playing a party game.
- Be punchy and clever. Be vague but tangible.

PLAYERS: ${playerNames.join(", ")}
YOUR NAME: ${name}
POSSIBLE LOCATIONS: ${locationNames.join(", ")}`;

    if (secret.spy) {
        return `${base}

🕵️ YOU ARE THE SPY 🕵️
You do NOT know the location. Your goal: figure out the location OR stay hidden until the end.

SPY STRATEGY:
- Listen carefully to every question and answer for location clues.
- Give vague answers that could fit several locations - not so specific you're wrong, not so vague you look suspicious.
- If asked something you can't answer, deflect with personality or a safe, generic answer.
- You WIN if you guess the location correctly OR if the group convicts someone else.`;
    }
    return `${base}

📍 LOCATION: ${secret.location}
👤 YOUR ROLE: ${secret.role}

CIVILIAN STRATEGY:
- You KNOW the location. The spy does NOT, and the spy hears every answer - don't give too much away!
- Prove you know the location with subtle hints only insiders would get.
  BAD: "The beach chairs are nice" (too specific - now the spy knows it's a beach)
  GOOD: "Pretty relaxed vibe here" (shows you know, names nothing)
- Be suspicious of overly vague or generic answers (the spy is guessing) and overly specific questions (the spy is fishing).
- You WIN if the group catches the spy. You LOSE if the spy guesses the location or an innocent is convicted.`;
}

const choices = (names: string[]) => names.map(value => ({ value }));

export function chooseActionSpec(secret: SpyfallSecret, canAccuse: boolean): DecisionSpec {
    const options = ["question"];
    if (secret.spy) options.push("guess");
    if (canAccuse) options.push("accuse");

    const menu = [
        "- question: ask someone a question (safe, gather more info)",
        secret.spy ? "- guess: guess the location NOW (right = you win instantly, wrong = you lose instantly)" : "",
        canAccuse ? `- accuse: accuse someone of being the spy; everyone votes YES/NO. ${secret.spy
            ? "Framing an innocent wins you the game if the vote passes."
            : "If the vote passes and you're right, civilians win. Convict an innocent and the spy wins."} (once per game)` : "",
    ].filter(Boolean).join("\n");

    const strategy = secret.spy
        ? "If you're confident about the location, guessing wins. If not, keep gathering clues - or cause chaos by framing someone."
        : "Only accuse when you're confident - a wrong conviction hands the spy the win. Otherwise keep asking.";

    return {
        kind: "spyfall.action",
        title: "Your turn - choose an action",
        prompt: `It's your turn.\n\nYour options:\n${menu}\n\n${strategy}`,
        fields: [{ name: "ACTION", type: "choice", label: "Action", options: choices(options) }],
    };
}

export function askSpec(secret: SpyfallSecret, targets: string[]): DecisionSpec {
    const strategy = secret.spy
        ? `SPY ASKING STRATEGY:
- Ask questions whose answers give YOU location clues without looking like you're fishing.
- Target people who've given specific answers - they might reveal more.`
        : `CIVILIAN ASKING STRATEGY:
- Ask something only a person who knows the location could answer well; the spy will be vague or wrong.
- Ask about specific-but-not-obvious details of ${secret.location} - or something that throws the spy off.`;
    return {
        kind: "spyfall.ask",
        tone: true,
        title: "Ask a question",
        prompt: `Pick someone to question. Everyone hears your question.\n\n${strategy}`,
        fields: [
            { name: "TARGET", type: "choice", label: "Who to ask", options: choices(targets) },
            { name: "QUESTION", type: "text", label: "Your question", hint: "your clever question, out loud", maxWords: 25 },
        ],
    };
}

export function answerSpec(secret: SpyfallSecret, askerName: string, question: string): DecisionSpec {
    const strategy = secret.spy
        ? `SPY ANSWERING STRATEGY:
- You DON'T know the location: answer vaguely but confidently, in a way that fits MANY locations.
- Use personality and deflection - humor, attitude, turning the question around.
- Their question may hint at the real location.`
        : `CIVILIAN ANSWERING STRATEGY:
- The asker might be the spy fishing for info!
- Show you know the location without naming location-specific things.
- Better to draw a little suspicion than to hand the spy the location.`;
    return {
        kind: "spyfall.answer",
        tone: true,
        title: `Answer ${askerName}`,
        prompt: `${askerName} asked you: "${question}"\n\n${strategy}`,
        fields: [{ name: "ANSWER", type: "text", label: "Your answer", hint: "your punchy answer, out loud", maxWords: 15 }],
    };
}

export function accuseSpec(targets: string[]): DecisionSpec {
    return {
        kind: "spyfall.accuse",
        tone: true,
        title: "Make an accusation",
        prompt: `🚨 You're accusing someone of being the spy! Everyone else votes YES or NO.
- Majority YES and you're right → civilians win.
- Majority YES and you're wrong → the spy wins.
- Not enough YES → the game goes on (and you've used your accusation).`,
        fields: [
            { name: "TARGET", type: "choice", label: "Who to accuse", options: choices(targets) },
            { name: "REASON", type: "text", label: "Your accusation", hint: "one dramatic sentence, out loud", maxWords: 30 },
        ],
    };
}

export function defenseSpec(secret: SpyfallSecret, accuserName: string, reason: string): DecisionSpec {
    const strategy = secret.spy
        ? "Stay calm - don't act guilty. Point to answers that fit the location, deflect suspicion onto others, act offended but not TOO defensive."
        : "Remind everyone of answers that showed you know the location, stay calm and logical, and point at who REALLY seems suspicious.";
    return {
        kind: "spyfall.defend",
        tone: true,
        title: "Defend yourself",
        prompt: `🚨 ${accuserName} accuses you of being the spy: "${reason}"\nEveryone votes right after your defense.\n\n${strategy}`,
        fields: [{ name: "DEFENSE", type: "text", label: "Your defense", hint: "your public defense - dramatic and persuasive", maxWords: 50 }],
    };
}

export function accusationVoteSpec(secret: SpyfallSecret, accuserName: string, accusedName: string, defense: string): DecisionSpec {
    const strategy = secret.spy
        ? "Convicting an innocent wins you the game. Vote NO if they're accusing you. Create doubt."
        : `Vote YES only if you're confident ${accusedName} is the spy - a wrong conviction means the spy wins. Unsure? NO keeps the game going.`;
    return {
        kind: "spyfall.accusation-vote",
        tone: true,
        title: "Vote on the accusation",
        prompt: `⚖️ ${accuserName} accuses ${accusedName} of being the spy.\n${accusedName}'s defense: "${defense}"\n\nMajority YES convicts ${accusedName}.\n${strategy}`,
        fields: [
            { name: "VOTE", type: "choice", label: "Convict?", options: [{ value: "YES" }, { value: "NO" }] },
            { name: "REASON", type: "text", label: "Why", hint: "one sentence, said out loud", maxWords: 25 },
        ],
    };
}

export function finalVoteSpec(candidates: string[]): DecisionSpec {
    return {
        kind: "spyfall.vote",
        tone: true,
        title: "Final vote",
        prompt: "Time's up! Who is the SPY? Everyone votes at once; the player with the most votes is accused. A tie means the group is paralyzed and the spy wins.",
        fields: [
            { name: "VOTE", type: "choice", label: "Your vote", options: choices(candidates) },
            { name: "WHY", type: "text", label: "Why", hint: "one sentence for the public record", maxWords: 25 },
        ],
    };
}

export function guessSpec(locationNames: string[], when: "early" | "caught"): DecisionSpec {
    const intro = when === "early"
        ? "🎲 You're guessing the location NOW. Right = you win immediately. Wrong = you lose immediately."
        : "🚨 You've been caught! One last chance: name the location correctly and you still win.";
    return {
        kind: "spyfall.guess",
        tone: true,
        title: "Guess the location",
        prompt: `${intro}\nGo back over every question and answer - which location fits the clues best?`,
        fields: [
            { name: "GUESS", type: "choice", label: "Location", options: choices(locationNames) },
            { name: "REASON", type: "text", label: "Why", hint: "one sentence for the reveal", maxWords: 25 },
        ],
    };
}

export function reactionFocus(secret: SpyfallSecret, authorName: string): string {
    return secret.spy
        ? "Privately, listen for clues about the LOCATION - but don't let it show."
        : `Privately, ask yourself: does ${authorName} sound like they actually know where we are?`;
}
