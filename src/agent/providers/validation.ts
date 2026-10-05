import { ProviderType } from "./types";
import { PROVIDER_CATALOG, PROVIDERS } from "./catalog";

/** Error thrown when API key is missing or invalid */
export class APIKeyError extends Error {
    constructor(
        public readonly provider: ProviderType,
        public readonly envVar: string,
        public readonly setupUrl: string
    ) {
        super(
            `Missing API key for ${provider}. ` +
            `Please set ${envVar} in your .env file. ` +
            `Get your API key at: ${setupUrl}`
        );
        this.name = "APIKeyError";
    }
}

/** Error thrown when API call fails (network, auth, rate limit, etc.) */
export class ProviderAPIError extends Error {
    constructor(
        public readonly provider: ProviderType,
        public readonly originalError: Error,
        public readonly context?: string
    ) {
        const contextMsg = context ? ` (${context})` : "";
        super(
            `${provider} API error${contextMsg}: ${originalError.message}\n` +
            `Check your API key and provider status.`
        );
        this.name = "ProviderAPIError";
        this.cause = originalError;
    }
}

/** Validate that API key exists for a provider */
export function validateAPIKey(provider: ProviderType): void {
    const { keyEnvVar, setupUrl } = PROVIDER_CATALOG[provider];
    const apiKey = process.env[keyEnvVar];

    if (!apiKey || apiKey.trim() === "") {
        throw new APIKeyError(provider, keyEnvVar, setupUrl);
    }
}

/** Get API key for a provider (throws if missing) */
export function getAPIKey(provider: ProviderType): string {
    validateAPIKey(provider);
    return process.env[PROVIDER_CATALOG[provider].keyEnvVar]!;
}

/** Check if API key is configured for a provider */
export function hasAPIKey(provider: ProviderType): boolean {
    const apiKey = process.env[PROVIDER_CATALOG[provider].keyEnvVar];
    return !!apiKey && apiKey.trim() !== "";
}

/** Get list of providers with valid API keys */
export function getAvailableProviders(): ProviderType[] {
    return PROVIDERS.filter(hasAPIKey);
}

/**
 * Wrap an async provider operation with better error handling.
 * Converts SDK errors into more user-friendly ProviderAPIError.
 */
export async function wrapProviderCall<T>(
    provider: ProviderType,
    context: string,
    fn: () => Promise<T>
): Promise<T> {
    try {
        return await fn();
    } catch (error) {
        if (error instanceof APIKeyError || error instanceof ProviderAPIError) {
            throw error; // Already wrapped, re-throw as-is
        }
        throw new ProviderAPIError(provider, error as Error, context);
    }
}
