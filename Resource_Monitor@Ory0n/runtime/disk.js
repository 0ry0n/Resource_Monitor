import {convertValueToUnit, getDataScaleFactor} from './metrics.js';

export function buildDiskSpaceDisplay(entry, options) {
    const {monitor, unitType, unitMeasure, scaleBase = 'decimal'} = options;

    if (unitType === 'perc') {
        const value = monitor === 'free' ? 100 - entry.usedPercent : entry.usedPercent;
        return {value, unit: '%'};
    }

    const bytes = monitor === 'free' ? entry.availableBytes : entry.usedBytes;
    const base = bytes / getDataScaleFactor(scaleBase);
    const [value, unit] = convertValueToUnit(base, unitMeasure, false, scaleBase);
    return {value, unit};
}

// The sector counters in /proc/diskstats use 512-byte units regardless of block size.
const DISKSTAT_SECTOR_BYTES = 512;

export function parseDiskStats(contents) {
    return new TextDecoder()
        .decode(contents)
        .split('\n')
        .map(line => line.trim().split(/\s+/))
        .filter(entry => entry.length >= 10 && entry[2] && !/^loop/.test(entry[2]))
        .map(entry => {
            const readSectors = parseInt(entry[5], 10);
            const writeSectors = parseInt(entry[9], 10);

            if (!Number.isFinite(readSectors) || !Number.isFinite(writeSectors)) {
                return null;
            }

            return {
                device: entry[2],
                readBytes: readSectors * DISKSTAT_SECTOR_BYTES,
                writeBytes: writeSectors * DISKSTAT_SECTOR_BYTES,
            };
        })
        .filter(Boolean);
}
