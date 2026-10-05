export * from "./types";
export * from "./catalog";
export { OpenAIProvider } from "./openai.provider";
export { AnthropicProvider } from "./anthropic.provider";
export { GoogleProvider } from "./google.provider";
export {
    validateAPIKey,
    getAPIKey,
    hasAPIKey,
    getAvailableProviders,
    APIKeyError,
    ProviderAPIError
} from "./validation";

import { AIProvider, ProviderConfig, ProviderType } from "./types";
import { OpenAIProvider } from "./openai.provider";
import { AnthropicProvider } from "./anthropic.provider";
import { GoogleProvider } from "./google.provider";
import { PROVIDER_CATALOG, PROVIDERS, resolveModel } from "./catalog";
import { hasAPIKey } from "./validation";

/** Create a provider instance from config */
export function createProvider(config: ProviderConfig): AIProvider {
    switch (config.type) {
        case "openai":
            return new OpenAIProvider(config.model);
        case "anthropic":
            return new AnthropicProvider(config.model);
        case "google":
            return new GoogleProvider(config.model);
        default:
            throw new Error(`Unknown provider type: ${config.type}`);
    }
}

/** Get display name for a provider type */
export function getProviderDisplayName(type: ProviderType): string {
    return PROVIDER_CATALOG[type]?.displayName || type;
}

/** Provider capabilities info for client */
export interface ProviderCapabilities {
    displayName: string;
    vendor: string;
    supportsStateful: boolean;
    configured: boolean;
    model: string;
}

/** Get capabilities for all providers (for client-side config UI). Never instantiates providers. */
export function getProviderCapabilities(): Record<ProviderType, ProviderCapabilities> {
    const result = {} as Record<ProviderType, ProviderCapabilities>;
    for (const type of PROVIDERS) {
        const info = PROVIDER_CATALOG[type];
        result[type] = {
            displayName: info.displayName,
            vendor: info.vendor,
            supportsStateful: info.supportsStateful,
            configured: hasAPIKey(type),
            model: resolveModel(type),
        };
    }
    return result;
}
