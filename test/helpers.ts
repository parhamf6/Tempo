import type {App, MarkdownSectionInformation} from "obsidian";
import {TFile} from "./obsidian-stub";
import {defaultSettings, TempoSettings} from "../src/settings";

// Obsidian patches these helpers onto Array.prototype at runtime.
Object.defineProperty(Array.prototype, "contains", {
    configurable: true,
    writable: true,
    value(this: unknown[], item: unknown): boolean {
        return this.includes(item);
    }
});
Object.defineProperty(Array.prototype, "remove", {
    configurable: true,
    writable: true,
    value(this: unknown[], item: unknown): void {
        const idx = this.indexOf(item);
        if (idx >= 0)
            this.splice(idx, 1);
    }
});

export function settings(overrides: Partial<TempoSettings> = {}): TempoSettings {
    return {...defaultSettings, ...overrides};
}

export interface FakeApp {
    app: App;
    files: Map<string, string>;
    writes: string[];
}

// In-memory vault: enough of App.vault for loadAllTrackers, saveSection and
// saveTracker. file content is read/written synchronously under the covers.
export function fakeApp(initial: Record<string, string> = {}): FakeApp {
    const files = new Map(Object.entries(initial));
    const writes: string[] = [];

    const app = {
        vault: {
            getAbstractFileByPath: (path: string) => files.has(path) ? new TFile(path) : null,
            cachedRead: async (file: TFile) => files.get(file.path) ?? "",
            process: async (file: TFile, fn: (content: string) => string) => {
                const next = fn(files.get(file.path) ?? "");
                files.set(file.path, next);
                writes.push(file.path);
                return next;
            }
        }
    } as unknown as App;

    return {app, files, writes};
}

export function section(lineStart: number, lineEnd: number): MarkdownSectionInformation {
    return {lineStart, lineEnd, text: ""};
}

// Guards log expected warnings/errors to the console; keep test output clean.
export async function quietly<T>(fn: () => T | Promise<T>): Promise<T> {
    const error = console.error;
    const warn = console.warn;
    console.error = () => {};
    console.warn = () => {};
    try {
        return await fn();
    } finally {
        console.error = error;
        console.warn = warn;
    }
}
