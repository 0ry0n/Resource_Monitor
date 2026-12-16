import {parseColorEntry} from '../common.js';

export function formatValue(value, {decimals, renderMode, renderStep}) {
    if (renderMode === 'step') {
        value = Math.floor(value / renderStep) * renderStep;
    }
    return value.toFixed(decimals);
}

export function readColorRules(entries) {
    return entries
        .map(parseColorEntry)
        .filter(Boolean)
        .map(({threshold, red, green, blue}) => {
            const rgb = [red, green, blue].map(channel => Math.round(channel * 255));
            return {threshold, style: `color: rgb(${rgb.join(', ')});`};
        })
        .sort((a, b) => a.threshold - b.threshold)
        .reverse();
}

// Paired readings share a color. Use the highest threshold below the larger value.
export function getUsageColor(value, rules) {
    const sample = Array.isArray(value) ? Math.max(...value.filter(Number.isFinite)) : value;
    if (!Number.isFinite(sample)) {
        return '';
    }
    return rules.find(rule => sample > rule.threshold)?.style ?? '';
}

const DECIMAL_FACTOR = 1000;
const BINARY_FACTOR = 1024;

export function getDataScaleFactor(scaleBase = 'decimal') {
    return scaleBase === 'binary' ? BINARY_FACTOR : DECIMAL_FACTOR;
}

function getStorageUnitSuffixes(scaleBase = 'decimal') {
    return scaleBase === 'binary' ? ['KiB', 'MiB', 'GiB', 'TiB'] : ['KB', 'MB', 'GB', 'TB'];
}

function getThroughputUnitSuffixes(scaleBase = 'decimal', isBits = false) {
    if (isBits) {
        return scaleBase === 'binary'
            ? ['b', 'Kib', 'Mib', 'Gib', 'Tib']
            : ['b', 'kb', 'Mb', 'Gb', 'Tb'];
    }

    return ['B', ...getStorageUnitSuffixes(scaleBase)];
}

export function getBaseStorageUnit(scaleBase = 'decimal') {
    return getStorageUnitSuffixes(scaleBase)[0];
}

function scaleExponent(value, measure, units, factor) {
    const fixed = units.indexOf(measure);
    if (fixed >= 0) {
        return fixed;
    }
    let exponent = 0;
    while (exponent < units.length - 1 && value >= factor ** (exponent + 1)) {
        exponent++;
    }
    return exponent;
}

// Callers supply kHz for frequency and KB or KiB for storage.
export function convertValueToUnit(value, measure, isHertz = false, scaleBase = 'decimal') {
    const factor = isHertz ? DECIMAL_FACTOR : getDataScaleFactor(scaleBase);
    const suffixes = isHertz ? ['kHz', 'MHz', 'GHz', 'THz'] : getStorageUnitSuffixes(scaleBase);
    const index = scaleExponent(value, measure, ['k', 'm', 'g', 't'], factor);
    return [value / factor ** index, suffixes[index]];
}

// Samples hold cumulative byte counts and a monotonic timestamp in seconds.
export function throughput(sample, previous, measure, scaleBase, bits = false) {
    const seconds = previous ? sample.time - previous.time : 0;
    const rates = sample.totals.map((total, i) => {
        // The first reading and counters reset by a disconnected device have no rate.
        if (seconds <= 0) {
            return 0;
        }
        const bytes = Math.max(0, total - previous.totals[i]);
        return (bytes * (bits ? 8 : 1)) / seconds;
    });
    const factor = getDataScaleFactor(scaleBase);
    // Both rates share one unit label, so choose the scale using the faster direction.
    const index = scaleExponent(Math.max(...rates), measure, ['b', 'k', 'm', 'g', 't'], factor);
    return {
        values: rates.map(rate => rate / factor ** index),
        unit: getThroughputUnitSuffixes(scaleBase, bits)[index],
    };
}

export function convertTemperature(tempCelsius, preferredUnit) {
    return preferredUnit === 'f' ? [tempCelsius * 1.8 + 32, '°F'] : [tempCelsius, '°C'];
}
