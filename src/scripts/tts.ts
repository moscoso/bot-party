/**
 * The local voice server: Qwen3-TTS on your NVIDIA GPU (see tts-server/README.md).
 *
 *   npm run tts:setup             Python 3.12 and the packages into tts-server/ (needs uv), then the models (~17 GB, once)
 *   npm run tts:setup -- --core   ...without the two models only custom voices need (~8 GB)
 *   npm run tts                   start it (on QWEN_TTS_URL's port, default 8765); Bot Party finds it there
 */
import dotenv from "dotenv";
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

dotenv.config();

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "tts-server");
const windows = process.platform === "win32";
const python = join(dir, ".venv", windows ? "Scripts/python.exe" : "bin/python");
const [command, ...rest] = process.argv.slice(2);

/** uv from PATH, or where its installer puts it */
function uv(): string {
    if (spawnSync("uv", ["--version"]).status === 0) return "uv";
    const local = join(homedir(), ".local", "bin", windows ? "uv.exe" : "uv");
    if (existsSync(local)) return local;
    console.error("Setting up the voice server needs uv: https://docs.astral.sh/uv/getting-started/installation/");
    process.exit(1);
}

function run(cmd: string, args: string[], env: Record<string, string> = {}): void {
    const result = spawnSync(cmd, args, { cwd: dir, stdio: "inherit", env: { ...process.env, ...env } });
    if (result.status !== 0) process.exit(result.status ?? 1);
}

if (command === "setup") {
    // Python goes inside tts-server/ (not on PATH, not in the registry), so the setup is self-contained
    const pythonDir = { UV_PYTHON_INSTALL_DIR: join(dir, ".python") };
    run(uv(), ["python", "install", "3.12", "--no-bin", "--no-registry"], pythonDir);
    run(uv(), ["sync", "--managed-python", "--python", "3.12"], pythonDir);
    run(python, ["download_models.py", ...rest]);
    console.log("\nThe voice server is ready. Start it with: npm run tts");
} else {
    if (!existsSync(python)) {
        console.error("The voice server isn't set up yet: run npm run tts:setup");
        process.exit(1);
    }
    const port = new URL(process.env.QWEN_TTS_URL || "http://127.0.0.1:8765").port || "8765";
    const child = spawn(python, ["server.py", "--port", port, ...rest], { cwd: dir, stdio: "inherit" });
    child.on("exit", code => process.exit(code ?? 0));
}
