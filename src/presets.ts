// Presets the user saves from the panel, kept in the browser's localStorage. Each one holds the
// settings a built-in preset holds (see presetKeys in params.ts): the storm, not the view.

import { defaultParams, presetKeys, PRESETS, type Params } from './params';

const STORAGE_KEY = 'typhoonmaster.presets.v1';

// Saved presets by name. A Map, so any name (even "__proto__") is just a name.
export type PresetMap = Map<string, Partial<Params>>;

export function isBuiltInPreset(name: string): boolean {
    return Object.prototype.hasOwnProperty.call(PRESETS, name);
}

// Keeps only known preset settings whose type matches the default, so an entry written by an
// older version of the page (or edited by hand) can't break the storm.
function clean(raw: unknown): Partial<Params> {
    const out: Record<string, unknown> = {};
    if (!raw || typeof raw !== 'object') return out;
    const defaults = defaultParams();
    for (const key of presetKeys()) {
        const value = (raw as Record<string, unknown>)[key];
        const expected = typeof defaults[key];
        if (typeof value !== expected) continue;
        if (expected === 'number' && !Number.isFinite(value)) continue;
        out[key] = value;
    }
    return out as Partial<Params>;
}

// The saved presets, or none if storage is empty, unreadable or blocked.
export function loadUserPresets(): PresetMap {
    try {
        const text = localStorage.getItem(STORAGE_KEY);
        if (!text) return new Map();
        const raw = JSON.parse(text) as unknown;
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return new Map();
        const out: PresetMap = new Map();
        for (const [name, settings] of Object.entries(raw as Record<string, unknown>)) {
            if (!isBuiltInPreset(name)) out.set(name, clean(settings));
        }
        return out;
    } catch {
        return new Map();
    }
}

// Writes the saved presets back. Returns false if the browser refused (private mode, full or
// blocked storage).
export function storeUserPresets(presets: PresetMap): boolean {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(presets)));
        return true;
    } catch {
        return false;
    }
}

// Finds a built-in or saved preset by a loose spelling of its name, for ?preset= in the URL:
// case, spaces and punctuation don't matter, so ?preset=sheared-storm finds "Sheared storm".
export function findPreset(query: string, saved: PresetMap): { name: string; settings: Partial<Params> } | null {
    const loose = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const want = loose(query);
    if (!want) return null;
    for (const [name, settings] of [...Object.entries(PRESETS), ...saved]) {
        if (loose(name) === want) return { name, settings };
    }
    return null;
}
