import dotenv from "dotenv";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app";

dotenv.config();

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const flag = (name: string) => {
    const i = process.argv.indexOf(`--${name}`);
    return i >= 0 ? process.argv[i + 1] ?? "" : undefined;
};
const port = Number(flag("port") ?? process.env.PORT) || 3000;
const demo = process.argv.includes("--demo") || process.env.DEMO_AI === "1";

const { server } = createApp({
    dataDir: flag("data") || process.env.DATA_DIR || join(root, "data"),
    publicDir: join(root, "public"),
    maxRunning: Number(process.env.MAX_RUNNING_GAMES) || 3,
    demo,
});

server.listen(port, () => {
    console.log(`Bot Party running at http://localhost:${port}${demo ? " (demo mode: fake AI players, no API calls)" : ""}`);
});
