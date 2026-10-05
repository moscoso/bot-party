import { Agent } from "../agent/agent";
import type { AIProvider, ProviderType } from "../agent/providers/types";
import { LocationPack, LocationStore } from "../games/spyfall/locations";

/** Parse "Location Name: Role, Role, Role" lines into valid, new location packs */
export function parseLocationDrafts(text: string, existingNames: string[]): LocationPack[] {
    const taken = new Set(existingNames.map(n => n.toLowerCase()));
    const packs: LocationPack[] = [];
    for (const line of text.split(/\r?\n/)) {
        const match = line.replace(/^\s*(?:[-*]|\d+[.)])\s*/, "").replace(/\*\*/g, "").match(/^([^:]{2,60}):\s*(.+)$/);
        if (!match) continue;
        const location = match[1].trim();
        const roles = [...new Set(match[2].split(/,|;/).map(r => r.trim().replace(/\.$/, "")).filter(Boolean))];
        const pack = { location, roles };
        if (!LocationStore.validate(pack) && !taken.has(location.toLowerCase())) {
            packs.push(pack);
            taken.add(location.toLowerCase());
        }
    }
    return packs;
}

/** Ask a model to invent themed Spyfall locations. Drafts are returned for review, not saved. */
export async function draftLocations(options: {
    theme: string;
    count: number;
    existingNames: string[];
    provider: ProviderType;
    model?: string;
    providerInstance?: AIProvider;
}): Promise<LocationPack[]> {
    const count = Math.max(1, Math.min(12, Math.round(options.count)));
    const agent = new Agent({
        name: "Designer",
        provider: options.provider,
        model: options.model,
        providerInstance: options.providerInstance,
        systemPrompt: "You design content for the party game Spyfall: a secret location everyone but the spy knows, with roles people have there.",
    });
    try {
        const reply = await agent.say(
            `Invent ${count} new Spyfall locations on the theme "${options.theme}".\n` +
            "Good locations are places a group of people would plausibly be at the same time, recognizable from a few hints but easy to confuse with similar places. " +
            "Give each exactly 7 distinct roles people could have there.\n" +
            `Don't reuse these existing locations: ${options.existingNames.join(", ")}.\n\n` +
            "Reply with one line per location and nothing else, exactly like:\nLocation Name: Role 1, Role 2, Role 3, Role 4, Role 5, Role 6, Role 7",
        );
        return parseLocationDrafts(reply.text, options.existingNames).slice(0, count);
    } finally {
        await agent.cleanup();
    }
}
