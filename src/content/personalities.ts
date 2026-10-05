import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { ALL_PERSONALITIES, NEUTRAL_PERSONALITY, Personality } from "../engine/personalities";

const TRAITS = ["style", "questioning", "answering", "suspicion", "decisions"] as const;

/** Built-in personalities plus custom ones saved to a JSON file */
export class PersonalityStore {
    private custom: Personality[] = [];

    constructor(private readonly file?: string) {
        if (file && existsSync(file)) {
            const parsed = JSON.parse(readFileSync(file, "utf8"));
            this.custom = Array.isArray(parsed) ? parsed.filter(p => !PersonalityStore.validate(p)) : [];
        }
    }

    all(): Array<Personality & { builtIn: boolean }> {
        return [
            ...ALL_PERSONALITIES.map(p => ({ ...p, builtIn: true })),
            ...this.custom.map(p => ({ ...p, builtIn: false })),
        ];
    }

    get(id: string): Personality {
        return ALL_PERSONALITIES.find(p => p.id === id) ?? this.custom.find(p => p.id === id) ?? NEUTRAL_PERSONALITY;
    }

    has(id: string): boolean {
        return this.all().some(p => p.id === id);
    }

    static validate(value: unknown): string | null {
        if (!value || typeof value !== "object") return "Personality must be an object";
        const p = value as Partial<Personality>;
        if (typeof p.id !== "string" || !/^[a-z0-9-]{2,30}$/.test(p.id)) return "ID must be 2-30 lowercase letters, digits or dashes";
        if (typeof p.name !== "string" || !p.name.trim() || p.name.length > 40) return "Name is required (max 40 characters)";
        if (typeof p.description !== "string" || p.description.length > 120) return "Description must be text (max 120 characters)";
        if (!p.traits || typeof p.traits !== "object") return "Traits are required";
        for (const trait of TRAITS) {
            const text = p.traits[trait];
            if (typeof text !== "string" || !text.trim() || text.length > 300) return `Trait "${trait}" is required (max 300 characters)`;
        }
        return null;
    }

    upsert(personality: Personality): void {
        const problem = PersonalityStore.validate(personality);
        if (problem) throw new Error(problem);
        if (ALL_PERSONALITIES.some(p => p.id === personality.id)) throw new Error(`"${personality.id}" is a built-in personality`);
        const clean: Personality = {
            id: personality.id,
            name: personality.name.trim(),
            description: personality.description.trim(),
            traits: Object.fromEntries(TRAITS.map(t => [t, personality.traits[t].trim()])) as Personality["traits"],
        };
        const i = this.custom.findIndex(p => p.id === clean.id);
        if (i >= 0) this.custom[i] = clean; else this.custom.push(clean);
        this.save();
    }

    remove(id: string): boolean {
        const before = this.custom.length;
        this.custom = this.custom.filter(p => p.id !== id);
        if (this.custom.length === before) return false;
        this.save();
        return true;
    }

    private save(): void {
        if (!this.file) return;
        mkdirSync(dirname(this.file), { recursive: true });
        writeFileSync(this.file, JSON.stringify(this.custom, null, 2));
    }
}
