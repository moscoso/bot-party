import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export interface LocationPack {
    location: string;
    roles: string[];
}

/** The 30 locations from the original Spyfall */
export const BUILT_IN_LOCATIONS: readonly LocationPack[] = [
    { location: "Airplane", roles: ["Business Class Passenger", "Coach Passenger", "Cockpit Crew", "Flight Attendant", "Flight Engineer", "Pilot", "Stowaway"] },
    { location: "Amusement Park", roles: ["Clown", "Kid", "Mechanic", "Ride Operator", "Tourist", "Vendor", "Visitor"] },
    { location: "Bank", roles: ["Armored Car Driver", "Branch Manager", "Consultant", "Customer", "Security Guard", "Robber", "Teller"] },
    { location: "Beach", roles: ["Entertainment Director", "Food Vendor", "Lifeguard", "Photographer", "Paraglider", "Thief", "Vacationer"] },
    { location: "Carnival", roles: ["Customer", "Photographer", "Reenactor", "Reporter", "Roleplayer", "Game Fan", "Tourist", "Vendor"] },
    { location: "Casino", roles: ["Administrator", "Bartender", "Bouncer", "Cardsharp", "Dealer", "Head of Security", "Gambler"] },
    { location: "Circus Tent", roles: ["Acrobat", "Animal Tamer", "Circus Goer", "Clown", "Juggler", "Knife Thrower", "Magician"] },
    { location: "Corporate Party", roles: ["Accountant", "Administrative Assistant", "CEO", "Courier", "Emcee", "Manager", "Party Crasher"] },
    { location: "Crusader Army", roles: ["Archer", "Bishop", "Captive", "Saracen", "Knight", "Monk", "Servant", "Squire"] },
    { location: "Day Spa", roles: ["Beautician", "Customer", "Dermatologist", "Makeup Specialist", "Masseur", "Nail Specialist", "Stylist"] },
    { location: "Embassy", roles: ["Ambassador", "Bureaucrat", "Diplomat", "Refugee", "Secretary", "Security Guard", "Tourist"] },
    { location: "Hospital", roles: ["Head Physician", "Intern", "Nurse", "Pathologist", "Patient", "Physician", "Surgeon"] },
    { location: "Hotel", roles: ["Bartender", "Doorman", "Guest", "Hotel Manager", "Housekeeper", "Receptionist", "Security Guard"] },
    { location: "Military Base", roles: ["Colonel", "Deserter", "Medic", "Non-Commissioned Officer", "Private", "Sales Clerk", "Sentry"] },
    { location: "Movie Studio", roles: ["Actor", "Cameraman", "Costume Designer", "Director", "Extra", "Sound Engineer", "Stuntman"] },
    { location: "Night Club", roles: ["Barman", "Bouncer", "Dancer", "DJ", "Model", "Pickup Artist", "Regular"] },
    { location: "Ocean Liner", roles: ["Attendant", "Bartender", "Captain", "Cook", "Musician", "Radio Operator", "Wealthy Passenger"] },
    { location: "Passenger Train", roles: ["Conductor", "Dining Car Cook", "Passenger", "Passenger Car Attendant", "Stoker", "Ticket Taker", "Vendor"] },
    { location: "Pirate Ship", roles: ["Cabin Boy", "Cook", "Gunner", "Seaman", "Shackled Prisoner", "Slave", "Swashbuckling Captain"] },
    { location: "Polar Station", roles: ["Biologist", "Expedition Leader", "Geoscientist", "Hydrologist", "Medic", "Meteorologist", "Radio Operator"] },
    { location: "Police Station", roles: ["Attorney", "Beat Cop", "Criminal", "Detective", "Journalist", "Lieutenant", "Suspect"] },
    { location: "Restaurant", roles: ["Busboy", "Chef", "Customer", "Food Critic", "Maître d’", "Musician", "Waiter"] },
    { location: "School", roles: ["Gym Teacher", "Janitor", "Math Teacher", "Principal", "Security Guard", "Student", "Vice Principal"] },
    { location: "Service Station", roles: ["Biker", "Car Washer", "Driver", "Electrical Technician", "Manager", "Service Receptionist", "Tire Service Technician"] },
    { location: "Space Station", roles: ["Alien", "Doctor", "Mechanical Engineer", "Mission Commander", "Pilot", "Research Engineer", "Space Tourist"] },
    { location: "Submarine", roles: ["Commander", "Cook", "Electrical Officer", "Navigator", "Radio Operator", "Sailor", "Sonar Operator"] },
    { location: "Supermarket", roles: ["Butcher", "Cashier", "Customer", "Delivery Man", "Janitor", "Merchandiser", "Security Guard"] },
    { location: "Theatre", roles: ["Actor", "Audience Member", "Coatroom Attendant", "Director", "Prompter", "Stage Hand", "Usher"] },
    { location: "University", roles: ["Campus Security", "Dean", "Graduate Student", "President", "Professor", "Researcher", "Student"] },
    { location: "Zoo", roles: ["Caretaker", "General Manager", "Guide", "Janitor", "Vendor", "Veterinarian", "Visitor"] }
];

/**
 * Built-in locations plus custom ones, persisted to a JSON file so they survive restarts.
 * Every part of the game (setup, prompts, the location picker) reads from here.
 */
export class LocationStore {
    private customPacks: LocationPack[] = [];

    /** @param file JSON file for custom locations; omit to keep them in memory only */
    constructor(private readonly file?: string) {
        if (file && existsSync(file)) {
            const parsed = JSON.parse(readFileSync(file, "utf8"));
            this.customPacks = Array.isArray(parsed) ? parsed.filter(p => !LocationStore.validate(p)) : [];
        }
    }

    builtIns(): LocationPack[] {
        return BUILT_IN_LOCATIONS.map(p => ({ ...p, roles: [...p.roles] }));
    }

    custom(): LocationPack[] {
        return this.customPacks.map(p => ({ ...p, roles: [...p.roles] }));
    }

    all(): LocationPack[] {
        return [...this.builtIns(), ...this.custom()];
    }

    names(): string[] {
        return this.all().map(p => p.location);
    }

    find(name: string): LocationPack | undefined {
        const wanted = name.trim().toLowerCase();
        return this.all().find(p => p.location.toLowerCase() === wanted);
    }

    isBuiltIn(name: string): boolean {
        return BUILT_IN_LOCATIONS.some(p => p.location.toLowerCase() === name.trim().toLowerCase());
    }

    /** Returns a problem description, or null when the pack is valid */
    static validate(pack: unknown): string | null {
        if (!pack || typeof pack !== "object") return "Location must be an object with location and roles";
        const { location, roles } = pack as Partial<LocationPack>;
        if (typeof location !== "string" || !location.trim()) return "Location name is required";
        if (location.length > 60) return "Location name is too long";
        if (!Array.isArray(roles) || roles.length < 3) return `"${location}" needs at least 3 roles`;
        if (roles.some(r => typeof r !== "string" || !r.trim())) return `"${location}" has an empty role`;
        if (new Set(roles.map(r => r.trim().toLowerCase())).size !== roles.length) return `"${location}" has duplicate roles`;
        return null;
    }

    /** Add or replace custom locations. All-or-nothing: throws if any pack is invalid. */
    upsert(packs: LocationPack[]): void {
        for (const pack of packs) {
            const problem = LocationStore.validate(pack);
            if (problem) throw new Error(problem);
            if (this.isBuiltIn(pack.location)) throw new Error(`"${pack.location}" is a built-in location`);
        }
        for (const pack of packs) {
            const clean = { location: pack.location.trim(), roles: pack.roles.map(r => r.trim()) };
            const index = this.customPacks.findIndex(p => p.location.toLowerCase() === clean.location.toLowerCase());
            if (index >= 0) this.customPacks[index] = clean;
            else this.customPacks.push(clean);
        }
        this.save();
    }

    remove(name: string): boolean {
        const before = this.customPacks.length;
        this.customPacks = this.customPacks.filter(p => p.location.toLowerCase() !== name.trim().toLowerCase());
        if (this.customPacks.length === before) return false;
        this.save();
        return true;
    }

    private save(): void {
        if (!this.file) return;
        mkdirSync(dirname(this.file), { recursive: true });
        writeFileSync(this.file, JSON.stringify(this.customPacks, null, 2));
    }
}
