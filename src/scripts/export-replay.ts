/**
 * Export a replay for a renderer (e.g. an Unreal Engine project with MetaHumans).
 *
 *   npm run export -- <replayId>               events + any voice track already made
 *   npm run export -- <replayId> --voice       also generate the voice track first (uses ElevenLabs credits for new lines)
 *   npm run export -- --list                   recent replays, best first
 *
 * Writes <out>/<game>-<id>/replay.json plus audio/<clipId>.mp3 and .json (word timings). Format: docs/EVENTS.md.
 */
import dotenv from "dotenv";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { EVENT_SCHEMA_VERSION, METAHUMAN_MOOD } from "../engine";
import { createRegistry } from "../games/registry";
import { LocationStore } from "../games/spyfall/locations";
import { RecordStore } from "../records";
import { VoiceService } from "../voice/service";
import { parseArgs } from "./args";

dotenv.config();

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const dataDir = process.env.DATA_DIR || join(root, "data");
const { flags } = parseArgs(process.argv.slice(2));
const id = process.argv.slice(2).find(a => !a.startsWith("--") && !Object.values(flags).includes(a));

const registry = createRegistry({ locations: new LocationStore(join(dataDir, "content", "spyfall-locations.json")) });
const records = new RecordStore(join(dataDir, "games"), gameId => registry.get(gameId));
const voices = new VoiceService(join(dataDir, "voice"), { apiKey: process.env.ELEVENLABS_API_KEY, model: process.env.ELEVENLABS_MODEL });

if (flags.list || !id) {
    console.log("Recent replays (most dramatic first):");
    for (const r of records.query({ sort: "drama", limit: 15 })) {
        console.log(`  ${r.id}  ${r.gameName.padEnd(28)} drama ${String(r.drama).padStart(3)}  ${r.players.map(p => p.name).join(", ")}`);
    }
    if (!id) console.log("\nUsage: npm run export -- <replayId> [--voice] [--out exports]");
    process.exit(0);
}

let record = records.get(id);
if (!record) throw new Error(`No replay "${id}". Try --list.`);

if (flags.voice) {
    const estimate = voices.estimate(voices.linesFor(record));
    console.log(`Voice track: ${estimate.lines} lines, ${estimate.characters} characters (${estimate.cached} already cached, ${estimate.uncachedCharacters} new characters to generate)`);
    if (!voices.available && estimate.cached < estimate.lines) throw new Error("Generating voices needs ELEVENLABS_API_KEY in .env");
    const manifest = await voices.track(record, (done, total) => process.stdout.write(`\r  ${done}/${total} clips`));
    process.stdout.write("\n");
    record = records.update(record.id, r => { r.voice = manifest; })!;
}

const out = resolve(String(flags.out ?? join(root, "exports")), `${record.gameType}-${record.id}`);
mkdirSync(join(out, "audio"), { recursive: true });

const lines = voices.linesFor(record).map(line => ({ ...line, clip: record!.voice?.lines[line.seq] ?? null }));
writeFileSync(join(out, "replay.json"), JSON.stringify({
    format: "bot-party-replay",
    eventSchema: record.eventSchema ?? EVENT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    game: { type: record.gameType, name: record.gameName, version: record.gameVersion, seed: record.seed, config: record.config },
    seats: record.seats,
    outcome: record.outcome,
    toneToMetaHumanMood: METAHUMAN_MOOD,
    spokenLines: lines,
    voice: record.voice ?? null,
    events: record.events,
}, null, 2));

let copied = 0;
for (const entry of Object.values(record.voice?.lines ?? {})) {
    const audio = voices.audioPath(entry.clipId);
    if (!audio) continue;
    copyFileSync(audio, join(out, "audio", `${entry.clipId}.mp3`));
    copyFileSync(audio.replace(/\.mp3$/, ".json"), join(out, "audio", `${entry.clipId}.json`));
    copied++;
}

console.log(`Exported ${record.gameName} (${record.events.length} events, ${lines.length} spoken lines, ${copied} audio clips) to ${out}`);
if (!record.voice) console.log("No voice track yet - add --voice to generate one.");
