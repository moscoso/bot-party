/**
 * Checks that each provider's configured model still exists and lists the newest available models.
 *
 * Usage: npm run check-models
 * Exits with code 1 if any configured model is missing.
 */
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import { DEFAULT_MODEL as ANTHROPIC_DEFAULT } from "../agent/providers/anthropic.provider";
import { DEFAULT_MODEL as OPENAI_DEFAULT } from "../agent/providers/openai.provider";
import { DEFAULT_MODEL as GOOGLE_DEFAULT, STATEFUL_MODEL as GOOGLE_STATEFUL } from "../agent/providers/google.provider";
import { hasAPIKey, getAPIKey } from "../agent/providers/validation";
import { ProviderType } from "../agent/providers/types";

dotenv.config();

const NEWEST_TO_SHOW = 8;

interface ProviderCheck {
    type: ProviderType;
    configured: { label: string; model: string }[];
    /** Returns available model ids, newest first */
    listModels: () => Promise<string[]>;
    docsUrl: string;
}

const checks: ProviderCheck[] = [
    {
        type: "anthropic",
        configured: [{ label: "ANTHROPIC_MODEL", model: process.env.ANTHROPIC_MODEL || ANTHROPIC_DEFAULT }],
        listModels: async () => {
            const client = new Anthropic({ apiKey: getAPIKey("anthropic") });
            const ids: string[] = [];
            for await (const model of client.models.list()) ids.push(model.id);
            return ids; // API returns newest first
        },
        docsUrl: "https://docs.claude.com/en/docs/about-claude/models",
    },
    {
        type: "openai",
        configured: [{ label: "OPENAI_MODEL", model: process.env.OPENAI_MODEL || OPENAI_DEFAULT }],
        listModels: async () => {
            const client = new OpenAI({ apiKey: getAPIKey("openai") });
            const models: OpenAI.Models.Model[] = [];
            for await (const model of client.models.list()) models.push(model);
            // The list includes image/audio/embedding models; keep chat-capable families only
            return models
                .filter(m => /^(gpt-\d|o\d)/.test(m.id) && !/(image|audio|realtime|transcribe|tts|live)/.test(m.id))
                .sort((a, b) => b.created - a.created)
                .map(m => m.id);
        },
        docsUrl: "https://developers.openai.com/api/docs/models",
    },
    {
        type: "google",
        configured: [
            { label: "GOOGLE_MODEL", model: process.env.GOOGLE_MODEL || GOOGLE_DEFAULT },
            { label: "STATEFUL_MODEL (hardcoded)", model: GOOGLE_STATEFUL },
        ],
        listModels: async () => {
            const ai = new GoogleGenAI({ apiKey: getAPIKey("google") });
            const ids: string[] = [];
            for await (const model of await ai.models.list()) {
                const id = model.name?.replace(/^models\//, "");
                if (id?.startsWith("gemini-")) ids.push(id);
            }
            // No creation date in the API; sort versioned chat models by the version in the name
            // (e.g. "gemini-3.8-flash" -> 3.8). Aliases like "gemini-flash-latest" have no version and sort last.
            const version = (id: string) => parseFloat(id.match(/^gemini-(\d+(?:\.\d+)?)-/)?.[1] ?? "0");
            return ids
                .filter(id => !/(embedding|robotics|tts|audio|image|live)/.test(id))
                .sort((a, b) => version(b) - version(a));
        },
        docsUrl: "https://ai.google.dev/gemini-api/docs/models",
    },
];

async function main() {
    let failed = false;

    for (const check of checks) {
        console.log(`\n=== ${check.type} ===`);
        if (!hasAPIKey(check.type)) {
            console.log("  (skipped - no API key)");
            continue;
        }

        let available: string[];
        try {
            available = await check.listModels();
        } catch (err) {
            console.log(`  ✗ Could not list models: ${err instanceof Error ? err.message : err}`);
            failed = true;
            continue;
        }

        for (const { label, model } of check.configured) {
            if (available.includes(model)) {
                console.log(`  ✓ ${label}: ${model}`);
            } else {
                console.log(`  ✗ ${label}: ${model} is NOT available`);
                failed = true;
            }
        }

        console.log(`  Newest available:`);
        for (const id of available.slice(0, NEWEST_TO_SHOW)) console.log(`    ${id}`);
        console.log(`  Pricing/tiers: ${check.docsUrl}`);
    }

    console.log(failed
        ? "\nSome configured models are unavailable. Update the *_MODEL env vars or the DEFAULT_MODEL in the provider files."
        : "\nAll configured models are available.");
    process.exit(failed ? 1 : 0);
}

main();
