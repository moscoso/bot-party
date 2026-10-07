import { cleanDelivery, isTone, type Tone } from "./tones";
import type { GameEvent, PlayerId } from "./types";

export interface SpokenLine {
    seq: number;
    /** Who says it; null = the narrator */
    speakerId: PlayerId | null;
    text: string;
    tone?: Tone;
    /** The player's own actor's note for the line ("mock outrage"), for voices that take direction */
    delivery?: string;
}

/**
 * Which events are said out loud, and by whom. This is the rule for voice tracks and 3D renderers;
 * the browser board follows the same rule (public/js/board.js). Only public events are ever spoken.
 */
export function spokenLine(event: GameEvent): SpokenLine | null {
    if (event.visibility.scope !== "public") return null;
    const d = event.data as Record<string, any>;
    const tone = isTone(d.tone) ? d.tone : undefined;
    const delivery = cleanDelivery(d.delivery);
    const line = (speakerId: PlayerId | null, text: unknown): SpokenLine | null =>
        typeof text === "string" && text.trim()
            ? { seq: event.seq, speakerId, text: text.trim(), ...(tone ? { tone } : {}), ...(delivery ? { delivery } : {}) }
            : null;

    switch (event.type) {
        case "player.spoke": return line(d.playerId, d.text);
        case "player.reacted": return line(d.playerId, d.text);
        // "(accuser)" / "(accused)" are bookkeeping, not something the player says
        case "vote.cast": return d.reason && !/^\(.*\)$/.test(d.reason) ? line(d.voterId, d.reason) : null;
        case "narration": return d.tone === "night" || d.tone === "dramatic" ? line(null, d.text) : null;
        case "vote.tallied": return line(null, d.outcome);
        case "game.ended": return line(null, event.text ?? d.reason);
        default: return null;
    }
}

export function spokenLines(events: GameEvent[]): SpokenLine[] {
    return events.map(spokenLine).filter((l): l is SpokenLine => l !== null);
}

/** Text as it should be sent to a text-to-speech engine: no emoji or decorative symbols */
export function speechText(text: string): string {
    return text
        .replace(/\p{Extended_Pictographic}/gu, "")
        .replace(/[‍️←-⇿─-╿]/g, "")
        .replace(/\s+/g, " ")
        .trim();
}
