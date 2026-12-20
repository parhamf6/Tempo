import test from "node:test";
import assert from "node:assert/strict";
import {existsSync, readdirSync, readFileSync} from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (...parts: string[]): string => readFileSync(path.join(root, ...parts), "utf8");

function markdownFiles(dir: string): string[] {
    return readdirSync(path.join(root, dir), {withFileTypes: true}).flatMap(d =>
        d.isDirectory()
            ? markdownFiles(path.join(dir, d.name))
            : d.name.endsWith(".md") ? [path.join(dir, d.name)] : []
    );
}

// ---------------------------------------------------------------------------
// Bug 7: the dev test-vault loads the plugin under its actual id/folder
// ---------------------------------------------------------------------------

test("manifest id, plugin folder and vault community-plugins agree on tempo", () => {
    const manifest = JSON.parse(read("manifest.json")) as {id: string; version: string};
    assert.equal(manifest.id, "tempo");

    const vaultPlugins = JSON.parse(read("test-vault/.obsidian/community-plugins.json")) as string[];
    assert.ok(vaultPlugins.includes("tempo"));
    assert.equal(vaultPlugins.includes("simple-time-tracker"), false);

    const versions = JSON.parse(read("versions.json")) as Record<string, string>;
    assert.ok(manifest.version in versions, "manifest version should be listed in versions.json");

    assert.equal(existsSync(path.join(root, "test-vault/.obsidian/plugins/tempo/.gitignore")), true);
    assert.equal(existsSync(path.join(root, "test-vault/.obsidian/plugins/tempo/data.json")), true);
    assert.equal(existsSync(path.join(root, "test-vault/.obsidian/plugins/simple-time-tracker")), false);
});

test("the dev vault settings file is valid JSON", () => {
    const data = JSON.parse(read("test-vault/.obsidian/plugins/tempo/data.json")) as Record<string, unknown>;
    assert.equal(typeof data.editableTimestampFormat, "string");
    assert.equal(typeof data.timestampFormat, "string");
});

test("dev vault sample notes use the tempo block fence and plugin id", () => {
    const notes = markdownFiles("test-vault");
    assert.ok(notes.length > 0);
    for (const note of notes) {
        const content = read(note);
        assert.equal(content.includes("simple-time-tracker"), false, note);
    }
    assert.ok(notes.some(note => read(note).includes("```tempo\n")));
});

test("esbuild and README copy targets point at the tempo vault folder", () => {
    const config = read("esbuild.config.mjs");
    assert.equal(config.includes("test-vault/.obsidian/plugins/simple-time-tracker/"), false);
    assert.equal(config.split("test-vault/.obsidian/plugins/tempo/").length - 1, 3);

    const readme = read("README.md");
    assert.ok(readme.includes("test-vault/.obsidian/plugins/tempo/"));
    assert.equal(readme.includes("plugins/simple-time-tracker/"), false);
});
