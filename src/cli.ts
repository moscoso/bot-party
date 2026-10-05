/**
 * Play one game in the terminal.
 *
 *   npm run play -- --game onuw --players anthropic,openai,google,human --set deck=chaos
 *   npm run play -- --list
 *
 * With a human seat you see only what your seat sees. Without one, you watch everything
 * (add --plans to also see each AI's private plan).
 */
import dotenv from "dotenv";
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { configuredVoices } from "./voice/service";
import { DemoProvider } from "./agent/providers/demo.provider";
import { PersonalityStore } from "./content/personalities";
import { GameSession } from "./engine";
import { createRegistry } from "./games/registry";
import { LocationStore } from "./games/spyfall/locations";
import { RecordStore, estimateCost } from "./records";
import { formatTokens, parseArgs, parseSeats } from "./scripts/args";

dotenv.config();

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = process.env.DATA_DIR || join(root, "data");
const { flags, config } = parseArgs(process.argv.slice(2));

const locations = new LocationStore(join(dataDir, "content", "spyfall-locations.json"));
const personalities = new PersonalityStore(join(dataDir, "content", "personalities.json"));
const registry = createRegistry({ locations });

if (flags.list) {
    for (const game of registry.list()) {
        console.log(`\n${game.name} (--game ${game.id}), ${game.minPlayers}-${game.maxPlayers} players`);
        for (const field of game.configFields()) {
            const options = field.type === "select" ? ` [${field.options.map(o => o.value).slice(0, 8).join(", ")}${field.options.length > 8 ? ", ..." : ""}]` : "";
            console.log(`  --set ${field.key}=<${field.type}>  default ${JSON.stringify(field.default)}${options}  ${field.label}`);
        }
    }
    process.exit(0);
}

const found = registry.get(String(flags.game ?? "spyfall"));
if (!found) throw new Error(`Unknown game "${flags.game}". Try --list.`);
const game = found;

const seats = parseSeats(String(flags.players ?? "anthropic,openai,google"));
const hasHuman = seats.some(s => s.kind === "human");
const rl = hasHuman ? readline.createInterface({ input: stdin, output: stdout }) : null;

const session = new GameSession({
    game,
    seats,
    config,
    seed: flags.seed ? Number(flags.seed) : undefined,
    tokenBudget: flags.budget ? Number(flags.budget) : undefined,
    humans: rl ? { console: rl } : "remote",
    getPersonality: id => personalities.get(id),
    voicePool: configuredVoices().pool.map(v => v.id),
    createProvider: flags.demo ? seat => new DemoProvider(seat.provider, 0) : undefined,
});

if (!hasHuman) {
    session.subscribe({ kind: "omniscient" }, event => {
        if (!event.text || event.type === "player.briefed") return;
        if (event.type === "player.thought" && !flags.plans) return;
        console.log(event.text);
    });
}

process.on("SIGINT", () => session.cancel("Stopped from the terminal"));

const record = await session.run();
rl?.close();

if (record) {
    new RecordStore(join(dataDir, "games"), id => registry.get(id)).save(record);
    const cost = estimateCost(record);
    console.log(`\nSaved replay ${record.id} · drama ${record.drama?.score ?? 0}/100 · ${formatTokens(cost.tokens)} tokens${cost.usd ? ` · ~$${cost.usd.toFixed(3)}` : ""}`);
} else {
    console.log(`\nGame ${session.status}${session.error ? `: ${session.error}` : ""}`);
    process.exitCode = 1;
}
