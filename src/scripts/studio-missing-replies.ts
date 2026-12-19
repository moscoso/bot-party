interface PublicTurn {
    seq: number;
    type: string;
    visibility: { scope: string };
    data: { playerId?: string; to?: string; text?: string; tone?: string };
}

// Require an explicit reply to the most recent speaker. Never infer the
// addressee from a nickname in the dialogue or use a later private explanation.
export function missingReplies(events: PublicTurn[], included: number[]) {
    const leads = [];
    let setup: PublicTurn | undefined;
    for (const event of events) {
        if (event.visibility.scope !== 'public') continue;
        if (event.type === 'player.spoke') {
            setup = included.includes(event.seq) ? event : undefined;
            continue;
        }
        if (['phase.started', 'vote.tallied', 'game.ended'].includes(event.type)) setup = undefined;
        if (!setup || event.type !== 'player.reacted' || included.includes(event.seq)) continue;
        const { playerId, to, text, tone } = event.data;
        if (!playerId || !to || !text || to !== setup.data.playerId || playerId === to) continue;
        const count = text.trim().split(/\s+/).length;
        if (count < 3 || count > 18) continue;
        const addressed = setup.data.text?.includes(playerId) ?? false;
        const playful = ['playful', 'sarcastic', 'amused'].includes(tone ?? '');
        const score =
            Number(addressed) * 3 + Number(playful) * 2 + Number(/[?!]/.test(text)) + Number(count <= 10);
        leads.push({ setup: setup.seq, seq: event.seq, playerId, text, score, addressed, playful });
    }
    return leads.sort((a, b) => b.score - a.score || a.seq - b.seq);
}
