import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {parseCpuUsage, cpuFrequency, parseLoadAverage} from '../runtime/cpu.js';
import {throughput, getUsageColor, getBaseStorageUnit} from '../runtime/metrics.js';
import {parseMeminfo, buildMemoryDisplay} from '../runtime/memory.js';
import {parsePressure, updatePressureState, pickWorstPressure} from '../runtime/pressure.js';
import {parseDiskStats, buildDiskSpaceDisplay} from '../runtime/disk.js';
import {parseNetworkTotals} from '../runtime/network.js';
import {buildGpuDisplay, parseGpuSmiOutput} from '../runtime/gpu.js';
import {buildCpuTemperatureDisplay} from '../runtime/thermal.js';
import {executeCommand, loadFile, queryFilesystemInfo} from '../runtime/io.js';
import {readMounts} from './runtime.js';
import {hasVisibleCpuFrequency, hasVisibleThermalCpuTemperature} from './visibility.js';

function resetCpuFrequencyDisplay(indicator) {
    indicator._cpuFrequencyValue.style = '';
    indicator._cpuFrequencyValue.text = '--';
    indicator._cpuFrequencyUnit.text = 'kHz';
}

function resetCpuTemperatureDisplay(indicator) {
    indicator._cpuTemperatureValue.style = '';
    indicator._cpuTemperatureValue.text = '--';
    indicator._cpuTemperatureUnit.text = indicator._thermalTemperatureUnit === 'f' ? '°F' : '°C';
}

function displayGpu(indicator, entries) {
    // Visit every selected GPU so missing samples clear stale values and colors.
    for (const {device} of indicator._gpuDevices) {
        const sample = entries.get(device);
        function update(metric, value, unit, format, colors) {
            const available = Number.isFinite(value);
            indicator._gpuBox.updateReading(
                device,
                metric,
                available ? indicator._getValueFixed(value, format) : '--',
                unit,
                available ? getUsageColor(value, colors) : ''
            );
        }
        update('usage', sample?.usage, '%', 'gpu', indicator._gpuColors);
        update(
            'memory',
            sample?.memoryValue,
            sample?.memoryUnit ?? getBaseStorageUnit(indicator._dataScaleBase),
            'gpuMemory',
            indicator._gpuMemoryColors
        );
        update(
            'temperature',
            sample?.temperatureValue,
            sample?.temperatureUnit ?? (indicator._thermalTemperatureUnit === 'f' ? '°F' : '°C'),
            'thermalGpu',
            indicator._thermalGpuColors
        );
    }
}

function gpuOptions(indicator) {
    return {
        memoryMonitor: indicator._gpuMemoryMonitor,
        memoryUnitType: indicator._gpuMemoryUnitType,
        memoryUnitMeasure: indicator._gpuMemoryUnitMeasure,
        memoryScaleBase: indicator._dataScaleBase,
        temperatureUnit: indicator._thermalTemperatureUnit,
    };
}

async function _readNumericFile(path, cancellable) {
    if (!path) {
        return null;
    }

    try {
        const contents = await loadFile(path, cancellable);
        const value = parseInt(new TextDecoder().decode(contents).trim(), 10);
        return Number.isFinite(value) ? value : null;
    } catch (error) {
        if (cancellable.is_cancelled()) {
            throw error;
        }
        return null;
    }
}

async function _readSysfsGpuSamples(indicator, descriptors, cancellable) {
    const samples = await Promise.all(
        descriptors.map(async descriptor => {
            const [usagePercent, memoryTotalBytes, memoryUsedBytes, temperatureMilliCelsius] =
                await Promise.all([
                    _readNumericFile(descriptor.usagePath, cancellable),
                    _readNumericFile(descriptor.memoryTotalPath, cancellable),
                    _readNumericFile(descriptor.memoryUsedPath, cancellable),
                    _readNumericFile(descriptor.temperaturePath, cancellable),
                ]);

            return {
                id: descriptor.device,
                usage: usagePercent,
                memoryTotalBytes,
                memoryUsedBytes,
                temperatureCelsius: Number.isFinite(temperatureMilliCelsius)
                    ? temperatureMilliCelsius / 1000
                    : null,
            };
        })
    );

    const options = gpuOptions(indicator);
    return samples.map(sample => buildGpuDisplay(sample, options));
}

function refreshCpuValue(indicator) {
    indicator._tasks.run(
        'cpu',
        cancellable => loadFile('/proc/stat', cancellable),
        contents => {
            const {usage, sample} = parseCpuUsage(contents, indicator._cpuSample);
            indicator._cpuSample = sample;
            indicator._cpuValue.style = getUsageColor(usage, indicator._cpuColors);
            indicator._cpuValue.text = indicator._getValueFixed(usage, 'cpu');
        }
    );
}

// Use one snapshot for both RAM and swap, including their alert thresholds.
function refreshMemory(indicator) {
    indicator._tasks.run(
        'meminfo',
        cancellable => loadFile('/proc/meminfo', cancellable),
        contents => {
            const info = parseMeminfo(contents);
            function update(id, total = 0, available = 0, options, valueLabel, unitLabel) {
                if (!options.enabled) {
                    return;
                }
                const display = buildMemoryDisplay(
                    total,
                    available,
                    options,
                    indicator._dataScaleBase
                );
                valueLabel.style = getUsageColor(display.value, options.colors);
                valueLabel.text = indicator._getValueFixed(display.value, id);
                unitLabel.text = display.unit;

                // All panels share the active alerts, including during panel rebuilds.
                const alerts = indicator._memoryAlerts;
                if (!options.alert || !total || (100 * available) / total >= options.threshold) {
                    alerts.delete(id);
                } else if (!alerts.has(id)) {
                    alerts.add(id);
                    const ram = id === 'ram';
                    // Translators: %s is the extension name, Resource Monitor.
                    const title = ram ? _('%s — Low Memory') : _('%s — Low Swap');
                    const message = ram
                        ? _(
                              'Available RAM is below %d%%. Close unused applications to free memory.'
                          )
                        : _(
                              'Free swap is below %d%%. Close unused applications to reduce memory usage.'
                          );
                    Main.notify(
                        title.format('Resource Monitor'),
                        message.format(options.threshold)
                    );
                }
            }
            update(
                'ram',
                info.MemTotal,
                info.MemAvailable,
                indicator._ram,
                indicator._ramValue,
                indicator._ramUnit
            );
            update(
                'swap',
                info.SwapTotal,
                info.SwapFree,
                indicator._swap,
                indicator._swapValue,
                indicator._swapUnit
            );
        }
    );
}

export function displayPressure(indicator) {
    const worst = pickWorstPressure(indicator._pressureSources, indicator._pressureMeasurement);
    const prefix = indicator._pressurePrefix;
    const value = indicator._pressureValue;
    const unit = indicator._pressureUnit;
    // Keep a numeric reading when the user has hidden all icons.
    const quiet =
        indicator._pressureAutoHide &&
        worst?.level === 0 &&
        indicator._groups.get('pressure').icon.visible;
    prefix.text = worst?.label ?? '';
    prefix.visible = !quiet && !!prefix.text;
    value.visible = !quiet;
    unit.visible = !quiet;
    value.text = worst ? indicator._getValueFixed(worst.value, 'pressure') : '--';
    value.style = worst ? getUsageColor(worst.value, worst.colors) : '';
    unit.text = worst ? '%' : '';
}

function refreshPressure(indicator) {
    const sources = indicator._pressureSources;
    indicator._tasks.run(
        'pressure',
        cancellable =>
            Promise.allSettled(
                sources.map(async ({id}) => {
                    const contents = await loadFile('/proc/pressure/' + id, cancellable);
                    return parsePressure(contents);
                })
            ),
        results => {
            const now = GLib.get_monotonic_time();
            // A missing kernel file should not suppress the other sources.
            results.forEach((result, index) => {
                const source = sources[index];
                if (result.status === 'fulfilled') {
                    updatePressureState(source.state, result.value, now);
                } else {
                    source.state.sample = null;
                    source.state.avg10 = null;
                    source.state.interval = null;
                }
            });
            displayPressure(indicator);
            if (results.every(result => result.status === 'rejected')) {
                throw results[0].reason;
            }
        }
    );
}

export function refreshDiskStatsValue(indicator) {
    if (!indicator._diskDevices.some(disk => disk.stats)) {
        return;
    }
    indicator._tasks.run(
        'diskstats',
        cancellable => loadFile('/proc/diskstats', cancellable),
        contents => {
            const box = indicator._diskStatsBox;
            // Use elapsed time between reads because a busy main loop can delay timer ticks.
            const time = GLib.get_monotonic_time() / 1_000_000;
            function update(id, totals) {
                const sample = {time, totals};
                const previous = box.recordSample(id, sample);
                const {values, unit} = throughput(
                    sample,
                    previous,
                    indicator._diskStatsUnitMeasure,
                    indicator._dataScaleBase
                );
                box.update_element_value(
                    id,
                    values.map(value => indicator._getValueFixed(value, 'diskStats')).join('|'),
                    unit,
                    getUsageColor(values, indicator._diskStatsColors)
                );
            }

            // Sum raw counters before computing the combined rate so all disks share one scale.
            const combined = indicator._diskStatsMode === 'single';
            const totals = [0, 0];
            for (const {device, readBytes, writeBytes} of parseDiskStats(contents)) {
                const id = box.get_filesystem(device);
                if (!id) {
                    continue;
                }
                if (combined) {
                    totals[0] += readBytes;
                    totals[1] += writeBytes;
                } else {
                    update(id, [readBytes, writeBytes]);
                }
            }
            if (combined) {
                update('single', totals);
            }
        }
    );
}

function refreshNetwork(indicator) {
    indicator._tasks.run(
        'network',
        cancellable => loadFile('/proc/net/dev', cancellable),
        contents => {
            const {eth, wlan} = parseNetworkTotals(contents);
            const time = GLib.get_monotonic_time() / 1_000_000;
            function update(id, totals, previous, label, unitLabel, colors) {
                const sample = {time, totals};
                const {values, unit} = throughput(
                    sample,
                    previous,
                    indicator._netUnitMeasure,
                    indicator._dataScaleBase,
                    indicator._netUnit === 'bits'
                );
                unitLabel.text = unit;
                label.style = getUsageColor(values, colors);
                label.text = values.map(value => indicator._getValueFixed(value, id)).join('|');
                return sample;
            }
            if (indicator._netEthStatus) {
                indicator._ethSample = update(
                    'netEth',
                    eth,
                    indicator._ethSample,
                    indicator._ethValue,
                    indicator._ethUnit,
                    indicator._netEthColors
                );
            }
            if (indicator._netWlanStatus) {
                indicator._wlanSample = update(
                    'netWlan',
                    wlan,
                    indicator._wlanSample,
                    indicator._wlanValue,
                    indicator._wlanUnit,
                    indicator._netWlanColors
                );
            }
        }
    );
}

function refreshCpuLoadAverageValue(indicator) {
    indicator._tasks.run(
        'loadavg',
        cancellable => loadFile('/proc/loadavg', cancellable),
        contents => {
            const values = parseLoadAverage(contents);
            // Only the one-minute average controls the color of the three load values.
            indicator._cpuLoadAverageValue.style = getUsageColor(
                values[0],
                indicator._cpuLoadAverageColors
            );
            indicator._cpuLoadAverageValue.text = values
                .map(value => indicator._getValueFixed(value, 'cpuLoadAverage'))
                .join(' ');
        }
    );
}

export function refreshDiskSpaceValue(indicator) {
    const devices = indicator._diskDevices.filter(device => device.space && device.mountPoint);
    if (!devices.length) {
        return;
    }
    indicator._tasks.run(
        'disk space',
        async cancellable => {
            // After unmounting, the directory may still exist on the parent filesystem.
            // Check the mount table first to avoid reporting the parent's free space.
            const mounts = await readMounts(cancellable);
            const mounted = new Set(mounts.map(entry => entry.mountPoint));
            return Promise.allSettled(
                devices.map(({mountPoint}) => {
                    if (!mounted.has(mountPoint)) {
                        return null;
                    }
                    return queryFilesystemInfo(mountPoint, cancellable);
                })
            );
        },
        results => {
            for (const [index, result] of results.entries()) {
                const {mountPoint} = devices[index];
                if (result.status === 'rejected' || !result.value) {
                    indicator._diskSpaceBox.update_element_value(mountPoint, '--', '');
                    continue;
                }
                const {size, free} = result.value;
                const entry = {
                    mountPoint,
                    usedBytes: Math.max(0, size - free),
                    availableBytes: Math.max(0, free),
                    usedPercent: size > 0 ? Math.round((100 * (size - free)) / size) : 0,
                };
                const display = buildDiskSpaceDisplay(entry, {
                    monitor: indicator._diskSpaceMonitor,
                    unitType: indicator._diskSpaceUnitType,
                    unitMeasure: indicator._diskSpaceUnitMeasure,
                    scaleBase: indicator._dataScaleBase,
                });

                indicator._diskSpaceBox.update_element_value(
                    entry.mountPoint,
                    indicator._getValueFixed(display.value, 'diskSpace'),
                    display.unit,
                    getUsageColor(display.value, indicator._diskSpaceColors)
                );
            }
        }
    );
}

export function refreshCpuFrequencyValue(indicator) {
    indicator._tasks.run(
        'cpu frequency',
        cancellable =>
            Promise.allSettled(indicator._frequencyPaths.map(path => loadFile(path, cancellable))),
        results => {
            const display = cpuFrequency(results, indicator._cpuFrequencyUnitMeasure);
            if (!display) {
                resetCpuFrequencyDisplay(indicator);
                return;
            }
            indicator._cpuFrequencyValue.style = getUsageColor(
                display.value,
                indicator._cpuFrequencyColors
            );
            indicator._cpuFrequencyValue.text = indicator._getValueFixed(
                display.value,
                'cpuFrequency'
            );
            indicator._cpuFrequencyUnit.text = display.unit;
        },
        () => resetCpuFrequencyDisplay(indicator)
    );
}

export function refreshCpuTemperatureValue(indicator) {
    indicator._tasks.run(
        'cpu temperature',
        cancellable =>
            Promise.allSettled(indicator._sensorPaths.map(path => loadFile(path, cancellable))),
        results => {
            const display = buildCpuTemperatureDisplay(results, indicator._thermalTemperatureUnit);
            if (!display) {
                resetCpuTemperatureDisplay(indicator);
                return;
            }
            indicator._cpuTemperatureValue.text = indicator._getValueFixed(
                display.value,
                'thermalCpu'
            );
            indicator._cpuTemperatureUnit.text = display.unit;
            indicator._cpuTemperatureValue.style = getUsageColor(
                display.value,
                indicator._thermalCpuColors
            );
        },
        () => resetCpuTemperatureDisplay(indicator)
    );
}

async function readNvidia(indicator, cancellable) {
    const output = await executeCommand(
        [
            'nvidia-smi',
            '--query-gpu=uuid,memory.total,memory.used,memory.free,utilization.gpu,temperature.gpu',
            '--format=csv,noheader,nounits',
        ],
        cancellable
    );
    return parseGpuSmiOutput(output, gpuOptions(indicator));
}

// Preference changes bypass the polling interval. The task queue still skips duplicate reads.
export function refreshGpuValue(indicator, force = false) {
    const now = GLib.get_monotonic_time();
    if (
        !force &&
        indicator._lastGpuRefreshAtUsec &&
        now - indicator._lastGpuRefreshAtUsec < indicator._gpuRefreshIntervalUsec
    ) {
        return;
    }

    indicator._gpuTasks.run(
        'gpu',
        cancellable => {
            indicator._lastGpuRefreshAtUsec = now;
            const sources = [];
            const selected = new Set(indicator._gpuDevices.map(gpu => gpu.device));
            if (indicator._gpuDevices.some(gpu => gpu.device.startsWith('GPU-'))) {
                sources.push(readNvidia(indicator, cancellable));
            }
            const cards = (indicator._cards ?? []).filter(card => selected.has(card.device));
            if (cards.length) {
                sources.push(_readSysfsGpuSamples(indicator, cards, cancellable));
            }
            // Keep samples from one driver even if the other driver fails.
            return Promise.allSettled(sources);
        },
        results => {
            const entryMap = new Map();
            for (const result of results) {
                if (result.status === 'fulfilled') {
                    result.value.forEach(entry => entryMap.set(entry.uuid, entry));
                }
            }
            if (!entryMap.size) {
                throw (
                    results.find(result => result.status === 'rejected')?.reason ??
                    new Error('No GPU samples')
                );
            }

            displayGpu(indicator, entryMap);
        },
        () => displayGpu(indicator, new Map())
    );
}

// Timer ticks sample everything enabled. Preference changes only resample affected metrics.
export function refreshHandler(indicator, key = null) {
    const all = !key || key === 'datascalebase';
    const changed = prefix => all || key.startsWith(prefix);
    if (changed('cpu')) {
        if (indicator._cpuStatus) {
            refreshCpuValue(indicator);
        }
        if (hasVisibleCpuFrequency(indicator)) {
            refreshCpuFrequencyValue(indicator);
        }
        if (indicator._cpuLoadAverageStatus) {
            refreshCpuLoadAverageValue(indicator);
        }
    }
    if (
        (changed('ram') || changed('swap')) &&
        (indicator._ram.enabled || indicator._swap.enabled)
    ) {
        refreshMemory(indicator);
    }
    if (changed('pressure') && indicator._pressureSources.length) {
        if (key) {
            displayPressure(indicator);
        }
        if (!key || indicator._pressureSources.some(source => !source.state.sample)) {
            refreshPressure(indicator);
        }
    }
    if (changed('diskstats') && indicator._diskStatsStatus) {
        refreshDiskStatsValue(indicator);
    }
    if (changed('diskspace') && indicator._diskSpaceStatus) {
        refreshDiskSpaceValue(indicator);
    }
    if (changed('net') && (indicator._netEthStatus || indicator._netWlanStatus)) {
        refreshNetwork(indicator);
    }
    const unitChanged = key === 'thermaltemperatureunit';
    if ((changed('thermalcpu') || unitChanged) && hasVisibleThermalCpuTemperature(indicator)) {
        refreshCpuTemperatureValue(indicator);
    }

    const gpuChanged = changed('gpu') || changed('thermalgpu') || unitChanged;
    if (gpuChanged && indicator._gpuDevices.length) {
        refreshGpuValue(indicator, key !== null);
    }
    return GLib.SOURCE_CONTINUE;
}
