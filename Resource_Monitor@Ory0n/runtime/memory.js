import {convertValueToUnit} from './metrics.js';

// For RAM, MemAvailable includes memory the kernel can reclaim from caches.
export function parseMeminfo(contents) {
    const values = {};
    for (const line of new TextDecoder().decode(contents).split('\n')) {
        const match = line.match(/^(MemTotal|MemAvailable|SwapTotal|SwapFree):\s+(\d+)/);
        if (match) {
            values[match[1]] = Number(match[2]);
        }
    }
    return values;
}

export function buildMemoryDisplay(total, available, options, scaleBase) {
    const amount = options.monitor === 'free' ? available : total - available;
    if (options.unitType === 'perc') {
        const value = total > 0 ? (100 * amount) / total : 0;
        return {value, unit: '%'};
    }

    // /proc/meminfo always reports KiB.
    const base = scaleBase === 'binary' ? amount : (amount * 1024) / 1000;
    const [value, unit] = convertValueToUnit(base, options.unitMeasure, false, scaleBase);
    return {value, unit};
}
