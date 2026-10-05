/**
 * Run many AI-only games without the UI - for tournaments, balance testing and model comparisons.
 *
 *   npm run batch -- --game onuw --games 10 --players anthropic,openai,google,openai --set deck=chaos
 *   npm run batch -- --game spyfall --games 6 --players anthropic,openai,google --budget 200000 --concurrency 2
 *
 * Seats rotate every game so no model always sits in the same spot. Every game is saved as a replay.
 */
import dotenv from "dotenv";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { configuredVoices } from "../voice/service";
import { DemoProvider } from "../agent/providers/demo.provider";
import { PersonalityStore } from "../content/personalities";
import { GameRecord, GameSession, SeatConfig } from "../engine";
import { createRegistry } from "../games/registry";
import { LocationStore } from "../games/spyfall/locations";
import { RecordStore, estimateCost, leaderboard } from "../records";
import { formatTokens, parseArgs, parseSeats } from "./args";

dotenv.config();

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const dataDir = process.env.DATA_DIR || join(root, "data");
const { flags, config } = parseArgs(process.argv.slice(2));

const locations = new LocationStore(join(dataDir, "content", "spyfall-locations.json"));
const personalities = new PersonalityStore(join(dataDir, "content", "personalities.json"));
const registry = createRegistry({ locations });
const records = new RecordStore(join(dataDir, "games"), id => registry.get(id));

const found = registry.get(String(flags.game ?? "onuw"));
if (!found) throw new Error(`Unknown game "${flags.game}"`);
const game = found;
const seats = parseSeats(String(flags.players ?? "anthropic,openai,google"));
if (seats.some(s => s.kind === "human")) throw new Error("Batch games are AI-only");
const total = Math.max(1, Number(flags.games ?? 3));
const concurrency = Math.max(1, Number(flags.concurrency ?? 1));
const budget = flags.budget ? Number(flags.budget) : undefined;

const rotate = (list: SeatConfig[], by: number) => list.map((_, i) => list[(i + by) % list.length]);

console.log(`Running ${total} game(s) of ${game.name} with ${seats.length} players${budget ? `, ${formatTokens(budget)} token budget each` : ""}...\n`);

const finished: GameRecord[] = [];
let next = 0;
let failures = 0;

async function worker(): Promise<void> {
    while (next < total) {
        const n = ++next;
        const session = new GameSession({
            game,
            seats: rotate(seats, n - 1),
            config,
            tokenBudget: budget,
            getPersonality: id => personalities.get(id),
            voicePool: configuredVoices().pool.map(v => v.id),
    createProvider: flags.demo ? seat => new DemoProvider(seat.provider, 0) : undefined,
        });
        const record = await session.run();
        if (!record) {
            failures++;
            console.log(`#${n} ${session.status}: ${session.error}`);
            continue;
        }
        records.save(record);
        finished.push(record);
        const winners = record.outcome.winners.map(id => record.seats.find(s => s.id === id)?.name).join(", ") || "nobody";
        const cost = estimateCost(record);
        console.log(`#${n} ${record.outcome.winningTeams.join("+") || "no"} win (${winners}) · drama ${record.drama?.score ?? 0} · ${formatTokens(cost.tokens)} tokens${cost.usd ? ` · ~$${cost.usd.toFixed(3)}` : ""}`);
    }
}

await Promise.all(Array.from({ length: concurrency }, worker));

if (finished.length) {
    console.log("\nWin rates this batch (95% range):");
    for (const row of leaderboard(finished, "model")) {
        console.log(`  ${row.key.padEnd(22)} ${String(row.wins).padStart(3)}/${String(row.games).padEnd(3)} ${(row.winRate * 100).toFixed(0).padStart(3)}%  (${(row.low * 100).toFixed(0)}-${(row.high * 100).toFixed(0)}%)`);
    }
    const spend = finished.reduce((sum, r) => sum + estimateCost(r).usd, 0);
    const tokens = finished.reduce((sum, r) => sum + estimateCost(r).tokens, 0);
    console.log(`\n${finished.length} game(s) saved · ${formatTokens(tokens)} tokens${spend ? ` · ~$${spend.toFixed(2)}` : ""}${failures ? ` · ${failures} failed` : ""}`);
}
