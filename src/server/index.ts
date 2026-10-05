import dotenv from "dotenv";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app";

dotenv.config();

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const port = Number(process.env.PORT) || 3000;

const { server } = createApp({
    dataDir: process.env.DATA_DIR || join(root, "data"),
    publicDir: join(root, "public"),
    maxRunning: Number(process.env.MAX_RUNNING_GAMES) || 3,
});

server.listen(port, () => {
    console.log(`Bot Party running at http://localhost:${port}`);
});
