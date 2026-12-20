import type {Entry} from "../tracker";
import {formatDuration} from "../tracker";
import {TempoSettings} from "../settings";
import {computeStatsForPeriod, StatsViewConfig} from "./aggregate";
import {StatsBucket, StatsGroupBy, StatsResult} from "./types";

function csvCell(content: string): string {
    return `"${content.replace(/"/g, '""')}"`;
}

// The CSV button exports what the block is showing: a drilled-down day when
// the view is filtered to one bucket, otherwise the whole (offset) window.
export function statsForCsv(
    result: StatsResult,
    entries: Entry[],
    selected: StatsBucket | null,
    filterActive: boolean,
    fileCount: number,
    config?: StatsViewConfig
): StatsResult {
    return selected && filterActive
        ? computeStatsForPeriod(entries, selected.start, selected.end, fileCount, config)
        : result;
}

export function buildStatsCsv(result: StatsResult, settings: TempoSettings, groupBy: StatsGroupBy = "name"): string {
    const dimension = groupBy === "category" ? "Category" : groupBy === "tag" ? "Tag" : "Name";
    let ret = [dimension, "Duration"].map(csvCell).join(settings.csvDelimiter) + "\n";
    for (const row of result.leaderboard) {
        ret += [row.name, formatDuration(row.durationMs, settings)]
            .map(csvCell)
            .join(settings.csvDelimiter) + "\n";
    }
    return ret;
}
