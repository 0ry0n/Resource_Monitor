import {readColorRules} from '../runtime/metrics.js';
import {
    parseSettingsArray,
    parseGpuEntry,
    parseThermalCpuEntry,
    parseThermalGpuEntry,
} from '../common.js';

function memorySettings(settings, id) {
    return {
        enabled: settings.get_boolean(id + 'status'),
        colors: readColorRules(settings.get_strv(id + 'colors')),
        unitType: settings.get_string(id + 'unit'),
        unitMeasure: settings.get_string(id + 'unitmeasure'),
        monitor: settings.get_string(id + 'monitor'),
        alert: settings.get_boolean(id + 'alert'),
        threshold: settings.get_int(id + 'alertthreshold'),
    };
}

function pressureSources(settings, previous = []) {
    if (!settings.get_boolean('pressurestatus')) {
        return [];
    }

    const sources = [];
    for (const id of ['memory', 'cpu', 'io']) {
        if (settings.get_boolean('pressure' + id)) {
            // Keep the baseline across color edits, but discard it while a source is off.
            const state = previous.find(source => source.id === id)?.state ?? {};
            const colors = readColorRules(settings.get_strv('pressure' + id + 'colors'));
            const label = settings.get_string('pressure' + id + 'prefix').trim();
            sources.push({id, label, colors, state});
        }
    }
    return sources;
}

// Load all groups at startup, then reload only the group owning the changed key.
export function readDisplaySettings(indicator, key = null) {
    const settings = indicator._settings;
    if (!key || key === 'datascalebase') {
        indicator._dataScaleBase = settings.get_string('datascalebase');
    }
    if (!key || key.startsWith('cpu')) {
        indicator._cpuStatus = settings.get_boolean('cpustatus');
        indicator._cpuColors = readColorRules(settings.get_strv('cpucolors'));
        indicator._cpuFrequencyStatus = settings.get_boolean('cpufrequencystatus');
        indicator._cpuFrequencyColors = readColorRules(settings.get_strv('cpufrequencycolors'));
        indicator._cpuFrequencyUnitMeasure = settings.get_string('cpufrequencyunitmeasure');
        indicator._cpuLoadAverageStatus = settings.get_boolean('cpuloadaveragestatus');
        indicator._cpuLoadAverageColors = readColorRules(settings.get_strv('cpuloadaveragecolors'));
    }
    if (!key || key.startsWith('ram')) {
        indicator._ram = memorySettings(settings, 'ram');
    }
    if (!key || key.startsWith('pressure')) {
        indicator._pressureSources = pressureSources(settings, indicator._pressureSources);
        indicator._pressureAutoHide = settings.get_boolean('pressureautohide');
        indicator._pressureMeasurement = settings.get_string('pressuremeasurement');
    }
    if (!key || key.startsWith('swap')) {
        indicator._swap = memorySettings(settings, 'swap');
    }
    if (!key || key.startsWith('disk')) {
        indicator._diskStatsStatus = settings.get_boolean('diskstatsstatus');
        indicator._diskStatsColors = readColorRules(settings.get_strv('diskstatscolors'));
        indicator._diskStatsMode = settings.get_string('diskstatsmode');
        indicator._diskStatsUnitMeasure = settings.get_string('diskstatsunitmeasure');
        indicator._diskSpaceStatus = settings.get_boolean('diskspacestatus');
        indicator._diskSpaceColors = readColorRules(settings.get_strv('diskspacecolors'));
        indicator._diskSpaceUnitType = settings.get_string('diskspaceunit');
        indicator._diskSpaceUnitMeasure = settings.get_string('diskspaceunitmeasure');
        indicator._diskSpaceMonitor = settings.get_string('diskspacemonitor');
    }
    if (!key || key.startsWith('net')) {
        indicator._netAutoHideStatus = settings.get_boolean('netautohidestatus');
        indicator._netUnit = settings.get_string('netunit');
        indicator._netUnitMeasure = settings.get_string('netunitmeasure');
        indicator._netEthStatus = settings.get_boolean('netethstatus');
        indicator._netEthColors = readColorRules(settings.get_strv('netethcolors'));
        indicator._netWlanStatus = settings.get_boolean('netwlanstatus');
        indicator._netWlanColors = readColorRules(settings.get_strv('netwlancolors'));
    }
    if (!key || key.startsWith('thermal')) {
        indicator._thermalTemperatureUnit = settings.get_string('thermaltemperatureunit');
        indicator._thermalCpuTemperatureStatus = settings.get_boolean(
            'thermalcputemperaturestatus'
        );
        indicator._thermalCpuColors = readColorRules(settings.get_strv('thermalcpucolors'));
        indicator._thermalGpuColors = readColorRules(settings.get_strv('thermalgpucolors'));
    }
    if (!key || key.startsWith('gpu')) {
        indicator._gpuColors = readColorRules(settings.get_strv('gpucolors'));
        indicator._gpuMemoryColors = readColorRules(settings.get_strv('gpumemorycolors'));
        indicator._gpuMemoryUnitType = settings.get_string('gpumemoryunit');
        indicator._gpuMemoryUnitMeasure = settings.get_string('gpumemoryunitmeasure');
        indicator._gpuMemoryMonitor = settings.get_string('gpumemorymonitor');
    }
}

// hwmon numbers may change after a reboot. Only read paths found on this machine.
export function selectedCpuSensors(settings, sensors) {
    const entries = parseSettingsArray(
        settings,
        'thermalcputemperaturedeviceslist',
        parseThermalCpuEntry
    );
    const paths = new Set();
    for (const entry of entries) {
        if (!entry.monitor) {
            continue;
        }
        const sensor =
            sensors.find(s => s.name === entry.name && s.device === entry.path) ??
            sensors.find(s => s.name === entry.name) ??
            sensors.find(s => s.device === entry.path);
        if (sensor) {
            paths.add(sensor.device);
        }
    }
    return [...paths];
}

// Merge both preferences pages by device ID so a temperature-only GPU also gets a row.
export function selectedGpus(settings) {
    const devices = new Map();
    if (settings.get_boolean('gpustatus')) {
        for (const gpu of parseSettingsArray(settings, 'gpudeviceslist', parseGpuEntry)) {
            if (gpu.usage || gpu.memory) {
                devices.set(gpu.device, gpu);
            }
        }
    }
    if (settings.get_boolean('thermalgputemperaturestatus')) {
        for (const sensor of parseSettingsArray(
            settings,
            'thermalgputemperaturedeviceslist',
            parseThermalGpuEntry
        )) {
            if (!sensor.monitor) {
                continue;
            }
            const gpu = devices.get(sensor.device) ?? {
                device: sensor.device,
                displayName: sensor.name,
            };
            gpu.thermal = true;
            devices.set(sensor.device, gpu);
        }
    }
    return [...devices.values()];
}

export function readFormatting(settings) {
    const formatting = {};
    for (const id of [
        'cpu',
        'cpuFrequency',
        'cpuLoadAverage',
        'ram',
        'pressure',
        'swap',
        'diskStats',
        'diskSpace',
        'netEth',
        'netWlan',
        'thermalCpu',
        'thermalGpu',
        'gpu',
        'gpuMemory',
    ]) {
        // Formatting IDs use camel case in the panel and lowercase prefixes in GSettings.
        const prefix = id.toLowerCase();
        formatting[id] = {
            decimals: settings.get_int(prefix + 'decimals'),
            renderMode: settings.get_string(prefix + 'rendermode'),
            renderStep: Math.max(1, settings.get_int(prefix + 'renderstep')),
        };
    }
    return formatting;
}
