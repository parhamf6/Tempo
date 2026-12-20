import test from "node:test";
import assert from "node:assert/strict";
import {computeStats, computeStatsForPeriod, resolveRange} from "../src/stats/aggregate";
import {buildStatsCsv, statsForCsv} from "../src/stats/export";
import {RefreshGate} from "../src/stats/refresh";
import {loadStatsState, saveStatsState} from "../src/stats/state";
import {removeSource, StatsResult, StatsSource, StatsState} from "../src/stats/types";
import {moment} from "../src/moment";
import type {Entry} from "../src/tracker";
import {fakeApp, quietly, section, settings} from "./helpers";

const today = moment().startOf("day");
const yesterday = today.clone().subtract(1, "day");

function at(day: typeof today, hours: number, minutes = 0): string {
    return moment(day.valueOf() + (hours * 60 + minutes) * 60_000).toISOString();
}

const entries: Entry[] = [
    {name: "Today A", startTime: at(today, 9), endTime: at(today, 10)},
    {name: "Yesterday B", startTime: at(yesterday, 9), endTime: at(yesterday, 9, 30)}
];

// ---------------------------------------------------------------------------
// Date ranges and the date navigator offset
// ---------------------------------------------------------------------------

test("resolveRange applies offset to presets and ignores it for custom ranges", () => {
    const base = resolveRange({type: "today"});
    const prev = resolveRange({type: "today", offset: 1});
    assert.equal(prev.start.valueOf(), base.start.clone().subtract(1, "day").valueOf());
    assert.equal(prev.end.valueOf(), base.end.clone().subtract(1, "day").valueOf());

    const week = resolveRange({type: "days", days: 7, offset: 2});
    assert.equal(week.start.format("YYYY-MM-DD"), moment().subtract(8, "days").format("YYYY-MM-DD"));
    assert.equal(week.end.format("YYYY-MM-DD"), moment().subtract(2, "days").format("YYYY-MM-DD"));

    const custom = resolveRange({type: "custom", start: "2026-01-01", end: "2026-01-03", offset: 5});
    assert.equal(custom.start.format("YYYY-MM-DD"), "2026-01-01");
    assert.equal(custom.end.format("YYYY-MM-DD"), "2026-01-03");
});

test("computeStats builds day buckets and totals", () => {
    const result = computeStats(entries, {type: "days", days: 7}, 3);
    assert.equal(result.totalMs, 5_400_000);
    assert.equal(result.fileCount, 3);
    assert.equal(result.buckets.length, 7);

    const todayBucket = result.buckets[6]!;
    assert.equal(todayBucket.durationMs, 3_600_000);
    assert.deepEqual(todayBucket.leaderboard.map(r => r.name), ["Today A"]);

    const yesterdayBucket = result.buckets[5]!;
    assert.equal(yesterdayBucket.durationMs, 1_800_000);
    assert.deepEqual(yesterdayBucket.leaderboard.map(r => r.name), ["Yesterday B"]);

    assert.deepEqual(result.leaderboard.map(r => r.name).sort(), ["Today A", "Yesterday B"]);
});

test("computeStats shifts the whole window when offset is set", () => {
    const shifted = computeStats(entries, {type: "days", days: 7, offset: 1}, 3);
    assert.equal(shifted.totalMs, 1_800_000);
    assert.deepEqual(shifted.leaderboard.map(r => r.name), ["Yesterday B"]);

    const shiftedToday = computeStats(entries, {type: "today", offset: 1}, 1);
    assert.equal(shiftedToday.totalMs, 1_800_000);
    assert.equal(shiftedToday.buckets.length, 1);
    assert.deepEqual(shiftedToday.leaderboard.map(r => r.name), ["Yesterday B"]);
});

test("computeStatsForPeriod aggregates only the selected bucket", () => {
    const full = computeStats(entries, {type: "days", days: 7}, 2);
    const bucket = full.buckets[5]!;
    const period = computeStatsForPeriod(entries, bucket.start, bucket.end, 2);
    assert.equal(period.totalMs, 1_800_000);
    assert.deepEqual(period.leaderboard.map(r => r.name), ["Yesterday B"]);
});

// ---------------------------------------------------------------------------
// Bug 3: CSV export matches the visible (offset / filtered) stats
// ---------------------------------------------------------------------------

test("statsForCsv exports only the filtered day when drill-down filtering is active", () => {
    const full = computeStats(entries, {type: "days", days: 7}, 2);
    const selected = full.buckets[5]!;

    const filtered = statsForCsv(full, entries, selected, true, 2);
    assert.equal(filtered.totalMs, 1_800_000);
    assert.deepEqual(filtered.leaderboard.map(r => r.name), ["Yesterday B"]);
    assert.equal(filtered.totalMs, computeStatsForPeriod(entries, selected.start, selected.end, 2).totalMs);

    assert.equal(statsForCsv(full, entries, selected, false, 2), full);
    assert.equal(statsForCsv(full, entries, null, true, 2), full);

    const csv = buildStatsCsv(filtered, settings());
    assert.ok(csv.includes("Yesterday B"));
    assert.equal(csv.includes("Today A"), false);
});

test("statsForCsv combines the navigator offset with a drill-down selection", () => {
    const shifted = computeStats(entries, {type: "days", days: 7, offset: 1}, 2);
    const shiftedSelected = shifted.buckets[shifted.buckets.length - 1]!;
    const exported = statsForCsv(shifted, entries, shiftedSelected, true, 2);
    assert.equal(exported.totalMs, 1_800_000);
    assert.deepEqual(exported.leaderboard.map(r => r.name), ["Yesterday B"]);
});

test("buildStatsCsv writes the group-by header, delimiter and CSV escaping", () => {
    const custom: StatsResult = {
        totalMs: 0,
        fileCount: 0,
        buckets: [],
        facets: {categories: [], tags: []},
        leaderboard: [{name: 'A "q", x', durationMs: 0}]
    };
    const s = settings({csvDelimiter: ";"});
    const csv = buildStatsCsv(custom, s, "category");
    assert.equal(csv.split("\n")[0], '"Category";"Duration"');
    assert.equal(csv.split("\n")[1], '"A ""q"", x";"0s"');
    assert.equal(buildStatsCsv(custom, s, "tag").split("\n")[0], '"Tag";"Duration"');
    assert.equal(buildStatsCsv(custom, s, "name").split("\n")[0], '"Name";"Duration"');
});

// ---------------------------------------------------------------------------
// Category grouping and filters
// ---------------------------------------------------------------------------

test("category grouping honors explicit null stopping inheritance and chip filters", () => {
    const parented: Entry[] = [{
        name: "Parent",
        category: "Work",
        subEntries: [
            {name: "Inherited", startTime: at(today, 8), endTime: at(today, 8, 30)},
            {name: "Cleared", category: null, startTime: at(today, 8, 30), endTime: at(today, 9)}
        ]
    }];

    const grouped = computeStats(parented, {type: "today"}, 1, {
        groupBy: "category",
        categories: [{name: "Work", color: "--color-red"}]
    });
    assert.equal(grouped.totalMs, 3_600_000);
    const work = grouped.leaderboard.find(r => r.name === "Work");
    const uncategorized = grouped.leaderboard.find(r => r.name === "Uncategorized");
    assert.equal(work?.durationMs, 1_800_000);
    assert.equal(work?.color, "--color-red");
    assert.equal(uncategorized?.durationMs, 1_800_000);

    const filtered = computeStats(parented, {type: "today"}, 1, {
        groupBy: "category",
        categories: [{name: "Work", color: "--color-red"}],
        filters: {categories: ["Work"]}
    });
    assert.equal(filtered.totalMs, 1_800_000);
    assert.deepEqual(filtered.leaderboard.map(r => r.name), ["Work"]);
});

// ---------------------------------------------------------------------------
// Bug 2: source removal mutates the shared array in place
// ---------------------------------------------------------------------------

test("removeSource mutates the array in place so live settings references update", () => {
    const sources: StatsSource[] = [
        {id: "a", type: "folder", path: "notes"},
        {id: "b", type: "file", path: "note.md"}
    ];
    const liveSettings = {statusBarSources: sources};

    removeSource(liveSettings.statusBarSources, "a");
    assert.equal(liveSettings.statusBarSources, sources);
    assert.deepEqual(sources.map(s => s.id), ["b"]);

    removeSource(sources, "missing");
    assert.deepEqual(sources.map(s => s.id), ["b"]);

    removeSource(sources, "b");
    assert.deepEqual(sources, []);
});

// ---------------------------------------------------------------------------
// Bug 6: mid-scan refresh requests are replayed instead of dropped
// ---------------------------------------------------------------------------

test("RefreshGate replays a request arriving mid-task once, coalescing duplicates", async () => {
    let runs = 0;
    const resolvers: Array<() => void> = [];
    const gate = new RefreshGate(() => {
        runs++;
        return new Promise<void>(resolve => resolvers.push(resolve));
    });

    const first = gate.request();
    await gate.request();
    await gate.request();
    assert.equal(runs, 1);

    resolvers.shift()!();
    await first;
    assert.equal(runs, 2);

    resolvers.shift()!();
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    assert.equal(runs, 2);

    const next = gate.request();
    assert.equal(runs, 3);
    resolvers.shift()!();
    await next;
});

// ---------------------------------------------------------------------------
// Stats block state round-trip
// ---------------------------------------------------------------------------

test("loadStatsState parses valid state and falls back safely on bad input", async () => {
    const parsed = loadStatsState(JSON.stringify({
        sources: [{id: "a", type: "file", path: "note.md"}],
        range: {type: "days", days: 30},
        groupBy: "category"
    }));
    assert.equal(parsed.groupBy, "category");
    assert.equal(parsed.range.days, 30);
    assert.equal(parsed.sources.length, 1);

    assert.equal(loadStatsState("").groupBy, "name");
    assert.equal(loadStatsState("").sources.length, 0);

    const badGroup = loadStatsState(JSON.stringify({sources: "nope", groupBy: "invalid"}));
    assert.equal(badGroup.groupBy, "name");
    assert.deepEqual(badGroup.sources, []);

    const fallback = await quietly(() => loadStatsState("{bad"));
    assert.deepEqual(fallback, {sources: [], range: {type: "days", days: 7}, groupBy: "name"});
});

test("saveStatsState persists the state JSON back into the block", async () => {
    const {app, files} = fakeApp({"note.md": "```tempo-stats\n{}\n```"});
    const state: StatsState = {
        sources: [{id: "s", type: "folder", path: "notes"}],
        range: {type: "days", days: 7},
        groupBy: "tag"
    };
    await saveStatsState(app, state, "note.md", section(1, 1), settings());
    const lines = files.get("note.md")!.split("\n");
    assert.equal(lines[0], "```tempo-stats");
    assert.equal(lines[2], "```");
    assert.deepEqual(JSON.parse(lines[1]!), state);
});
