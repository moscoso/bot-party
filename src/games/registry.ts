import type { ConfigField, GameDefinition, GameInfo, GamePreset } from "../engine";
import { createCodenames } from "./codenames";
import { createOnuw } from "./onuw";
import { createSecretHitler } from "./secret-hitler";
import { LocationStore, createSpyfall } from "./spyfall";

/** Everything the UI needs to show a game and build its setup form */
export interface GameDescriptor extends GameInfo {
    configFields: ConfigField[];
    presets: GamePreset[];
}

export class GameRegistry {
    private readonly games = new Map<string, GameDefinition<any>>();

    constructor(games: GameDefinition<any>[]) {
        for (const game of games) this.games.set(game.id, game);
    }

    get(id: string): GameDefinition<any> | undefined {
        return this.games.get(id);
    }

    list(): GameDefinition<any>[] {
        return [...this.games.values()];
    }

    describe(game: GameDefinition<any>): GameDescriptor {
        const { id, name, tagline, description, rules, minPlayers, maxPlayers, minutes, tags, version } = game;
        return { id, name, tagline, description, rules, minPlayers, maxPlayers, minutes, tags, version, configFields: game.configFields(), presets: game.presets?.() ?? [] };
    }
}

export function createRegistry(deps: { locations: LocationStore }): GameRegistry {
    return new GameRegistry([createSpyfall(deps.locations), createOnuw(), createCodenames(), createSecretHitler()]);
}
