import type { ProviderType } from "./types";

export interface ProviderInfo {
    displayName: string;
    vendor: string;
    supportsStateful: boolean;
    defaultModel: string;
    /** Env var that overrides the default model */
    modelEnvVar: string;
    /** Env var holding the API key */
    keyEnvVar: string;
    /** Where to get an API key */
    setupUrl: string;
    /** Where to compare models */
    modelsDocsUrl: string;
    /** Official price list (src/records/pricing.ts copies it) */
    pricingUrl: string;
}

/** Single source of truth for static provider facts (no API key needed to read these). */
export const PROVIDER_CATALOG: Record<ProviderType, ProviderInfo> = {
    openai: {
        displayName: "GPT",
        vendor: "OpenAI",
        supportsStateful: true,
        defaultModel: "gpt-6-luna",
        modelEnvVar: "OPENAI_MODEL",
        keyEnvVar: "OPENAI_API_KEY",
        setupUrl: "https://platform.openai.com/api-keys",
        modelsDocsUrl: "https://developers.openai.com/api/docs/models",
        pricingUrl: "https://developers.openai.com/api/docs/pricing",
    },
    anthropic: {
        displayName: "Claude",
        vendor: "Anthropic",
        supportsStateful: false,
        defaultModel: "claude-opus-5-5",
        modelEnvVar: "ANTHROPIC_MODEL",
        keyEnvVar: "ANTHROPIC_API_KEY",
        setupUrl: "https://console.anthropic.com/settings/keys",
        modelsDocsUrl: "https://docs.claude.com/en/docs/about-claude/models",
        pricingUrl: "https://platform.claude.com/docs/en/about-claude/pricing",
    },
    google: {
        displayName: "Gemini",
        vendor: "Google",
        supportsStateful: true,
        defaultModel: "gemini-3.8-flash",
        modelEnvVar: "GOOGLE_MODEL",
        keyEnvVar: "GOOGLE_API_KEY",
        setupUrl: "https://aistudio.google.com/app/apikey",
        modelsDocsUrl: "https://ai.google.dev/gemini-api/docs/models",
        pricingUrl: "https://ai.google.dev/gemini-api/docs/pricing",
    },
};

export const PROVIDERS = Object.keys(PROVIDER_CATALOG) as ProviderType[];

export function isProviderType(value: unknown): value is ProviderType {
    return typeof value === "string" && value in PROVIDER_CATALOG;
}

/** The model a provider will use: explicit override, then env var, then default */
export function resolveModel(type: ProviderType, override?: string): string {
    const info = PROVIDER_CATALOG[type];
    return override || process.env[info.modelEnvVar] || info.defaultModel;
}
