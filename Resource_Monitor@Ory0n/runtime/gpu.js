import {
    convertTemperature,
    convertValueToUnit,
    getBaseStorageUnit,
    getDataScaleFactor,
} from './metrics.js';

const BYTES_PER_MIB = 1024 * 1024;

// Each metric can be unavailable independently. Keep null distinct from a real zero.
export function buildGpuDisplay(raw, options) {
    const {
        memoryMonitor,
        memoryUnitType,
        memoryUnitMeasure,
        temperatureUnit,
        memoryScaleBase = 'decimal',
    } = options;
    const {
        id,
        usage,
        memoryTotalBytes,
        memoryUsedBytes,
        memoryFreeBytes = null,
        temperatureCelsius,
    } = raw;

    let memoryValue = null;
    let memoryUnit = getBaseStorageUnit(memoryScaleBase);

    if (
        Number.isFinite(memoryTotalBytes) &&
        memoryTotalBytes > 0 &&
        Number.isFinite(memoryUsedBytes) &&
        memoryUsedBytes >= 0
    ) {
        const clampedUsedBytes = Math.min(memoryUsedBytes, memoryTotalBytes);
        const freeBytes = Number.isFinite(memoryFreeBytes)
            ? Math.max(0, memoryFreeBytes)
            : Math.max(0, memoryTotalBytes - clampedUsedBytes);

        if (memoryUnitType === 'perc') {
            const usedPercent = (100 * clampedUsedBytes) / memoryTotalBytes;
            memoryValue = memoryMonitor === 'free' ? 100 - usedPercent : usedPercent;
            memoryUnit = '%';
        } else {
            const factor = getDataScaleFactor(memoryScaleBase);
            const memoryBytes = memoryMonitor === 'free' ? freeBytes : clampedUsedBytes;
            const baseValue = memoryBytes / factor;
            [memoryValue, memoryUnit] = convertValueToUnit(
                baseValue,
                memoryUnitMeasure,
                false,
                memoryScaleBase
            );
        }
    }

    let temperatureValue = null;
    let temperatureDisplayUnit = temperatureUnit === 'f' ? '°F' : '°C';
    if (Number.isFinite(temperatureCelsius)) {
        [temperatureValue, temperatureDisplayUnit] = convertTemperature(
            temperatureCelsius,
            temperatureUnit
        );
    }

    return {
        uuid: id,
        usage: Number.isFinite(usage) ? usage : null,
        memoryValue,
        memoryUnit,
        temperatureValue,
        temperatureUnit: temperatureDisplayUnit,
    };
}

export function parseGpuSmiOutput(contents, options) {
    const entries = [];
    for (const line of contents.trim().split('\n')) {
        const [id, total, used, free, usage, temperature] = line.trim().split(/,\s*/);
        if (!id || !total || !used || !free || !usage || !temperature) {
            continue;
        }
        // Normalize nvidia-smi memory values from MiB to the byte units used by sysfs.
        const sample = {
            id,
            memoryTotalBytes: parseInt(total, 10) * BYTES_PER_MIB,
            memoryUsedBytes: parseInt(used, 10) * BYTES_PER_MIB,
            memoryFreeBytes: parseInt(free, 10) * BYTES_PER_MIB,
            usage: parseInt(usage, 10),
            temperatureCelsius: parseInt(temperature, 10),
        };
        entries.push(buildGpuDisplay(sample, options));
    }
    return entries;
}
