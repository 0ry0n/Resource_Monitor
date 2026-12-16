import {convertValueToUnit} from './metrics.js';

// The first /proc/stat line aggregates all CPUs. Usage needs two cumulative samples.
export function parseCpuUsage(contents, previous) {
    const [label, ...fields] = new TextDecoder()
        .decode(contents)
        .split('\n', 1)[0]
        .trim()
        .split(/\s+/);
    // Linux includes guest and guest_nice in user and nice already.
    const counters = fields.slice(0, 8).map(Number);
    if (label !== 'cpu' || counters.length < 4 || !counters.every(Number.isFinite)) {
        return {usage: 0, sample: previous};
    }
    const total = counters.reduce((sum, value) => sum + value, 0);
    // Treat I/O wait as idle when calculating the busy percentage.
    const idle = counters[3] + (counters[4] ?? 0);
    const elapsed = previous ? total - previous.total : 0;
    const idleTime = previous ? Math.max(0, idle - previous.idle) : 0;
    const usage = elapsed > 0 ? (100 * Math.max(0, elapsed - idleTime)) / elapsed : 0;
    return {usage, sample: {total, idle}};
}

// Report the highest readable frequency even if some cores went offline.
export function cpuFrequency(results, measure) {
    const frequencies = results
        .filter(result => result.status === 'fulfilled')
        .map(result => parseInt(new TextDecoder().decode(result.value), 10))
        .filter(Number.isFinite);
    if (!frequencies.length) {
        return null;
    }
    const [value, unit] = convertValueToUnit(Math.max(...frequencies), measure, true);
    return {value, unit};
}

export function parseLoadAverage(contents) {
    const line = new TextDecoder().decode(contents);
    const [one, five, fifteen] = line.trim().split(/\s+/).slice(0, 3).map(parseFloat);

    return [one, five, fifteen].map(value => (Number.isFinite(value) ? value : 0));
}
