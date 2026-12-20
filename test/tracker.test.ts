import test from "node:test";
import assert from "node:assert/strict";
import {
    EditableTimestampField,
    Entry,
    formatDuration,
    getDuration,
    getTotalDuration,
    loadAllTrackers,
    loadTracker,
    removeEntry,
    saveSection,
    saveTracker,
    unformatEditableTimestamp
} from "../src/tracker";
import {moment} from "../src/moment";
import {FakeEl} from "./obsidian-stub";
import {fakeApp, quietly, section, settings} from "./helpers";

const s = settings();
const ISO = "2026-12-20T09:30:00.000Z";
const EDITABLE = "2026-12-20 09:30:00";

// ---------------------------------------------------------------------------
// Bug 1: invalid timestamp edits are rejected instead of stored as null
// ---------------------------------------------------------------------------

test("unformatEditableTimestamp parses valid editable input", () => {
    const expected = moment(EDITABLE, s.editableTimestampFormat).toISOString();
    assert.equal(unformatEditableTimestamp(EDITABLE, s), expected);
});

test("unformatEditableTimestamp returns undefined for unparseable input", () => {
    for (const bad of ["garbage", "2026-13-40 25:61:61", "2026-02-30 10:00:00", "", "   "])
        assert.equal(unformatEditableTimestamp(bad, s), undefined, `expected "${bad}" to be rejected`);
});

test("EditableTimestampField blocks invalid input and preserves display on cancel", () => {
    const row = new FakeEl("tr");
    const field = new EditableTimestampField(row as unknown as HTMLTableRowElement, ISO, s);
    const display = field.label.textContent;
    assert.ok(display.length > 0);

    field.beginEdit(ISO);
    assert.equal(field.editing(), true);

    field.box.inputEl.value = "not a timestamp";
    assert.equal(field.hasInvalidInput(), true);
    assert.equal(field.getTimestamp(), undefined);

    field.setInvalid(true);
    assert.equal(field.box.inputEl.hasClass("is-invalid"), true);
    assert.equal(field.box.inputEl.getAttribute("aria-invalid"), "true");
    assert.match(field.box.inputEl.getAttribute("title") ?? "", /Invalid date/);

    // the cancel/end path must not blank or corrupt the displayed timestamp
    field.endEdit();
    assert.equal(field.label.textContent, display);
    assert.equal(field.label.hidden, false);

    field.setInvalid(false);
    assert.equal(field.box.inputEl.hasClass("is-invalid"), false);
    assert.equal(field.box.inputEl.getAttribute("aria-invalid"), null);

    field.beginEdit(ISO);
    field.box.inputEl.value = EDITABLE;
    assert.equal(field.hasInvalidInput(), false);
    assert.equal(field.getTimestamp(), moment(EDITABLE, s.editableTimestampFormat).toISOString());
    field.endEdit();
    assert.equal(field.label.hidden, false);
});

test("EditableTimestampField treats empty input as clear, not invalid", () => {
    const row = new FakeEl("tr");
    const field = new EditableTimestampField(row as unknown as HTMLTableRowElement, ISO, s);
    field.beginEdit(ISO);
    field.box.inputEl.value = "   ";
    assert.equal(field.hasInvalidInput(), false);
    assert.equal(field.getTimestamp(), undefined);
});

// ---------------------------------------------------------------------------
// Bug 5: deleting a sub-entry only flattens a plain lone leaf
// ---------------------------------------------------------------------------

function entry(name: string, start: string, end: string, extra: Partial<Entry> = {}): Entry {
    return {name, startTime: start, endTime: end, ...extra};
}

test("removeEntry flattens a lone remaining plain leaf into its parent", () => {
    const a = entry("Part 1", "2026-01-01T01:00:00.000Z", "2026-01-01T02:00:00.000Z");
    const b = entry("Part 2", "2026-01-01T02:00:00.000Z", "2026-01-01T03:00:00.000Z");
    const parent: Entry = {name: "Parent", subEntries: [a, b]};

    assert.equal(removeEntry([parent], b), true);
    assert.equal(parent.subEntries, undefined);
    assert.equal(parent.startTime, a.startTime);
    assert.equal(parent.endTime, a.endTime);
    assert.equal(parent.name, "Parent");
});

test("removeEntry does not flatten a remaining child that carries metadata or a subtree", () => {
    const drop = entry("Drop", "2026-01-01T02:00:00.000Z", "2026-01-01T03:00:00.000Z");
    const variants: Array<[string, Partial<Entry>]> = [
        ["tags", {tags: ["keep"]}],
        ["null category", {category: null}],
        ["category", {category: "Work"}],
        ["color", {color: "--color-red"}],
        ["note", {note: "keep this"}],
        ["subtree", {subEntries: [entry("Grandchild", "2026-01-01T01:00:00.000Z", "2026-01-01T01:30:00.000Z")]}]
    ];

    for (const [label, extra] of variants) {
        const keep = entry("Keep", "2026-01-01T01:00:00.000Z", "2026-01-01T02:00:00.000Z", extra);
        const parent: Entry = {name: "Parent", subEntries: [keep, {...drop}]};

        assert.equal(removeEntry([parent], parent.subEntries![1]!), true, label);
        assert.equal(parent.subEntries?.length, 1, label);
        assert.equal(parent.subEntries?.[0], keep, label);
        assert.equal(parent.startTime, undefined, label);
        assert.equal(parent.endTime, undefined, label);
        assert.deepEqual(keep.tags, extra.tags, label);
        assert.equal(keep.category, extra.category, label);
        assert.equal(keep.subEntries, extra.subEntries, label);
    }
});

test("removeEntry keeps a group when more than one child remains", () => {
    const children = [
        entry("A", "2026-01-01T01:00:00.000Z", "2026-01-01T02:00:00.000Z"),
        entry("B", "2026-01-01T02:00:00.000Z", "2026-01-01T03:00:00.000Z"),
        entry("C", "2026-01-01T03:00:00.000Z", "2026-01-01T04:00:00.000Z")
    ];
    const [a, , c] = children;
    const parent: Entry = {name: "Parent", subEntries: children};

    assert.equal(removeEntry([parent], children[1]!), true);
    assert.equal(parent.subEntries?.length, 2);
    assert.deepEqual(parent.subEntries, [a, c]);
    assert.equal(parent.startTime, undefined);
});

test("removeEntry removes top-level entries and reports misses", () => {
    const a = entry("A", "2026-01-01T01:00:00.000Z", "2026-01-01T02:00:00.000Z");
    const b = entry("B", "2026-01-01T02:00:00.000Z", "2026-01-01T03:00:00.000Z");
    const list = [a, b];

    assert.equal(removeEntry(list, a), true);
    assert.deepEqual(list, [b]);
    assert.equal(removeEntry(list, a), false);
});

// ---------------------------------------------------------------------------
// Loading and saving trackers
// ---------------------------------------------------------------------------

test("loadTracker preserves category null and normalizes metadata", () => {
    const tracker = loadTracker(JSON.stringify({
        entries: [{
            name: "Work",
            startTime: "2026-01-01T00:00:00.000Z",
            endTime: "2026-01-01T01:00:00.000Z",
            category: null,
            tags: [" a ", "#b", "A", ""],
            subEntries: []
        }]
    }));

    assert.equal(tracker.entries.length, 1);
    const e = tracker.entries[0]!;
    assert.equal(e.category, null);
    assert.deepEqual(e.tags, ["a", "b"]);
    assert.equal(e.subEntries, undefined);
});

test("loadTracker upgrades legacy unix timestamps and rejects malformed JSON", async () => {
    const legacy = loadTracker(JSON.stringify({
        entries: [{name: "Old", startTime: 1600000000, endTime: 1600003600}]
    }));
    assert.equal(legacy.entries[0]!.startTime, moment.unix(1600000000).toISOString());
    assert.equal(legacy.entries[0]!.endTime, moment.unix(1600003600).toISOString());

    assert.deepEqual(loadTracker(""), {entries: []});
    assert.deepEqual(await quietly(() => loadTracker("{broken")), {entries: []});
});

test("loadAllTrackers extracts only tempo code blocks", async () => {
    const content = [
        "Intro",
        "```tempo",
        '{"entries":[{"name":"A"}]}',
        "```",
        "plain text",
        "```tempo-stats",
        "{}",
        "```",
        "```tempo",
        '{"entries":[{"name":"B"}]}',
        "```",
        "Outro"
    ].join("\n");
    const {app} = fakeApp({"note.md": content});

    const found = await loadAllTrackers(app, "note.md");
    assert.equal(found.length, 2);
    assert.equal(found[0]!.tracker.entries[0]!.name, "A");
    assert.equal(found[1]!.tracker.entries[0]!.name, "B");
    assert.deepEqual({lineStart: found[0]!.section.lineStart, lineEnd: found[0]!.section.lineEnd}, {lineStart: 2, lineEnd: 2});
    assert.deepEqual(await loadAllTrackers(app, "missing.md"), []);
});

test("saveSection replaces only the target block and tolerates both section bounds styles", async () => {
    const content = [
        "Intro",
        "```tempo",
        '{"entries":[]}',
        "```",
        "Outro"
    ].join("\n");

    for (const bounds of [[2, 2], [1, 3]]) {
        const {app, files} = fakeApp({"note.md": content});
        await saveSection(app, "note.md", section(bounds[0]!, bounds[1]!), '{"entries":[{"name":"A"}]}');
        assert.equal(files.get("note.md"), [
            "Intro",
            "```tempo",
            '{"entries":[{"name":"A"}]}',
            "```",
            "Outro"
        ].join("\n"));
    }
});

test("saveSection refuses stale bounds and non-tracker block contents", async () => {
    const content = [
        "Intro",
        "```tempo",
        '{"entries":[]}',
        "```"
    ].join("\n");

    const stale = fakeApp({"note.md": content});
    await quietly(() => saveSection(stale.app, "note.md", section(0, 1), '{"entries":[{"name":"X"}]}'));
    assert.equal(stale.files.get("note.md"), content);

    const other = [
        "```js",
        "console.log(1)",
        "```"
    ].join("\n");
    const foreign = fakeApp({"note.md": other});
    await quietly(() => saveSection(foreign.app, "note.md", section(1, 1), '{"entries":[]}'));
    assert.equal(foreign.files.get("note.md"), other);
});

test("saveTracker writes pretty JSON that round-trips through loadTracker", async () => {
    const {app, files} = fakeApp({"note.md": "```tempo\n{\"entries\":[]}\n```"});
    const tracker = {entries: [
        entry("Work", "2026-01-01T01:00:00.000Z", "2026-01-01T02:00:00.000Z", {
            category: null,
            tags: ["a"],
            subEntries: [entry("Child", "2026-01-01T01:00:00.000Z", "2026-01-01T01:30:00.000Z")]
        })
    ]};

    await saveTracker(app, tracker, "note.md", section(1, 1), settings({prettyPrintJson: true}));
    const lines = files.get("note.md")!.split("\n");
    assert.equal(lines[0], "```tempo");
    assert.equal(lines[lines.length - 1], "```");
    assert.match(lines[2]!, /^ {2}"entries": \[$/);
    const extracted = lines.slice(1, -1).join("\n");
    const loaded = loadTracker(extracted);
    assert.deepEqual(JSON.parse(JSON.stringify(loaded)), JSON.parse(JSON.stringify(tracker)));
    assert.equal(loaded.entries[0]!.category, null);
    assert.equal(loaded.entries[0]!.subEntries![0]!.category, undefined);
});

// ---------------------------------------------------------------------------
// Durations (used by tracker, exports and stats)
// ---------------------------------------------------------------------------

test("getDuration and formatDuration handle completed, grouped and running entries", () => {
    const completed = entry("A", "2026-01-01T00:00:00.000Z", "2026-01-01T01:30:00.000Z");
    assert.equal(getDuration(completed), 5_400_000);

    const grouped: Entry = {
        name: "G",
        subEntries: [
            entry("P1", "2026-01-01T00:00:00.000Z", "2026-01-01T01:00:00.000Z"),
            entry("P2", "2026-01-01T01:00:00.000Z", "2026-01-01T01:30:00.000Z")
        ]
    };
    assert.equal(getDuration(grouped), 5_400_000);
    assert.equal(getTotalDuration([completed, grouped]), 10_800_000);

    const running = entry("R", new Date(Date.now() - 2000).toISOString(), "");
    delete running.endTime;
    const runningMs = getDuration(running);
    assert.ok(runningMs >= 2000 && runningMs < 10_000);

    assert.equal(formatDuration(5_400_000, settings({fineGrainedDurations: true, timestampDurations: false})), "1h 30m 0s");
    assert.equal(formatDuration(3_600_000, settings({fineGrainedDurations: false, timestampDurations: true})), "01:00:00");
});
