import test from "node:test";
import assert from "node:assert/strict";
import {buildJson, buildToml, buildYaml} from "../src/export";
import {createCsv, createMarkdownTable, Entry, loadTracker, Tracker} from "../src/tracker";
import {settings} from "./helpers";

const tracker: Tracker = {
    entries: [
        {
            name: "Plain",
            startTime: "2026-01-01T00:00:00.000Z",
            endTime: "2026-01-01T01:00:00.000Z"
        },
        {
            name: "None",
            category: null,
            collapsed: true
        },
        {
            name: "Work",
            category: "Work",
            tags: ["a", "b"],
            color: "--color-red",
            note: 'line "q"\nnext',
            subEntries: [
                {name: "Child", category: null},
                {name: "Child Work", category: "Work"}
            ]
        }
    ]
};

// ---------------------------------------------------------------------------
// Bug 4: explicit category null survives every export format
// ---------------------------------------------------------------------------

test("buildJson keeps category: null, omits inherited categories and drops collapsed", () => {
    const compact = buildJson(tracker, settings({prettyPrintJson: false}));
    assert.equal(compact.includes("\n"), false);

    const parsed = JSON.parse(compact) as {entries: Entry[]};
    assert.deepEqual(parsed.entries, [
        {
            name: "Plain",
            startTime: "2026-01-01T00:00:00.000Z",
            endTime: "2026-01-01T01:00:00.000Z"
        },
        {name: "None", category: null},
        {
            name: "Work",
            category: "Work",
            tags: ["a", "b"],
            color: "--color-red",
            note: 'line "q"\nnext',
            subEntries: [
                {name: "Child", category: null},
                {name: "Child Work", category: "Work"}
            ]
        }
    ]);

    const pretty = buildJson(tracker, settings({prettyPrintJson: true}));
    assert.match(pretty, /\n {2}"entries": \[\n/);

    // round-trip through the tracker loader keeps explicit null intact
    const loaded = loadTracker(compact);
    assert.equal(loaded.entries[1]!.category, null);
    assert.equal(loaded.entries[2]!.subEntries![0]!.category, null);
    assert.equal(loaded.entries[0]!.category, undefined);
});

test("buildYaml emits category: null for explicit none and omits unset categories", () => {
    const yaml = buildYaml(tracker);
    assert.ok(yaml.startsWith("entries:\n"));
    assert.ok(yaml.includes("  - name: Plain\n    startTime: \"2026-01-01T00:00:00.000Z\"\n    endTime: \"2026-01-01T01:00:00.000Z\"\n"));
    assert.ok(yaml.includes("  - name: None\n    category: null\n"));
    assert.ok(yaml.includes("  - name: Work\n    category: Work\n"));
    assert.ok(yaml.includes("      - name: Child\n        category: null\n"));
    assert.ok(yaml.includes("      - name: Child Work\n        category: Work\n"));
    // unset category never gets a key
    const plainBlock = yaml.split("  - name: Plain\n")[1]!.split("  - name: None")[0]!;
    assert.equal(plainBlock.includes("category"), false);
});

test("buildYaml quotes and escapes unsafe names and notes", () => {
    const yaml = buildYaml({
        entries: [{name: "A: b", note: 'say "hi"\nbye', category: null}]
    });
    assert.ok(yaml.includes('  - name: "A: b"\n'));
    assert.ok(yaml.includes('    category: null\n'));
    assert.ok(yaml.includes('    note: "say \\"hi\\"\\nbye"\n'));
});

test("buildToml maps explicit none to an empty string and keeps unset absent", () => {
    const toml = buildToml(tracker);
    assert.ok(toml.includes('[[entries]]\nname = "Plain"\n'));
    assert.ok(toml.includes('[[entries]]\nname = "None"\ncategory = ""\n'));
    assert.ok(toml.includes('[[entries]]\nname = "Work"\ntags = ["a", "b"]\ncategory = "Work"\n'));
    assert.ok(toml.includes('[[entries.subEntries]]\nname = "Child"\ncategory = ""\n'));
    assert.ok(toml.includes('[[entries.subEntries]]\nname = "Child Work"\ncategory = "Work"\n'));

    const plainSection = toml.split('[[entries]]\nname = "Plain"')[1]!.split('[[entries]]')[0]!;
    assert.equal(plainSection.includes("category"), false);
});

test("buildToml escapes strings in names and notes", () => {
    const toml = buildToml({
        entries: [{name: 'A "quoted"\nname', note: "line1\nline2", tags: ['t"1']}]
    });
    assert.ok(toml.includes('name = "A \\"quoted\\"\\nname"\n'));
    assert.ok(toml.includes('tags = ["t\\"1"]\n'));
    assert.ok(toml.includes('note = "line1\\nline2"\n'));
});

test("tracker table and CSV exports include metadata and treat null category as empty", () => {
    const s = settings();
    const md = createMarkdownTable({
        entries: [{name: "Work", category: "Work", tags: ["a"], startTime: "2026-01-01T00:00:00.000Z", endTime: "2026-01-01T01:00:00.000Z"}]
    }, s);
    assert.ok(md.includes("Work (Work) #a"));

    const csv = createCsv({
        entries: [{name: 'A "x"', category: null, tags: ["t1", "t2"], note: "n"}]
    }, s);
    assert.ok(csv.startsWith("Segment,Category,Tags,Note,Start time,End time,Duration\n"));
    assert.ok(csv.includes('" A ""x""","","t1 t2","n"'));
});
