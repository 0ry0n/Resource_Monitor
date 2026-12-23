import Gio from 'gi://Gio';

import {parseCpuUsage, cpuFrequency} from '../Resource_Monitor@Ory0n/runtime/cpu.js';
import {
    parsePressure,
    updatePressureState,
    pickWorstPressure,
} from '../Resource_Monitor@Ory0n/runtime/pressure.js';
import {parseDiskStats} from '../Resource_Monitor@Ory0n/runtime/disk.js';
import {parseNetworkTotals} from '../Resource_Monitor@Ory0n/runtime/network.js';
import {parseMeminfo, buildMemoryDisplay} from '../Resource_Monitor@Ory0n/runtime/memory.js';
import {
    readDisplaySettings,
    readFormatting,
    selectedCpuSensors,
    selectedGpus,
} from '../Resource_Monitor@Ory0n/services/settings.js';
import {readMounts} from '../Resource_Monitor@Ory0n/services/runtime.js';
import {getPanelGroupVisibility} from '../Resource_Monitor@Ory0n/services/visibility.js';
import {RefreshTasks} from '../Resource_Monitor@Ory0n/services/refreshTasks.js';
import {
    executeCommand,
    listFiles,
    loadFile,
    queryLink,
} from '../Resource_Monitor@Ory0n/runtime/io.js';
import {
    getMonitorApps,
    readItemsPosition,
    serializeThermalCpuEntry,
    serializeThermalGpuEntry,
    serializeGpuEntry,
    parseDiskEntry,
    serializeDiskEntry,
} from '../Resource_Monitor@Ory0n/common.js';
import {DeviceList} from '../Resource_Monitor@Ory0n/prefs/models.js';
import {
    formatValue,
    readColorRules,
    getUsageColor,
    throughput,
} from '../Resource_Monitor@Ory0n/runtime/metrics.js';
import {buildCpuTemperatureDisplay} from '../Resource_Monitor@Ory0n/runtime/thermal.js';
import {parseGpuSmiOutput, buildGpuDisplay} from '../Resource_Monitor@Ory0n/runtime/gpu.js';

function check(condition, message) {
    if (!condition) {
        throw new Error(message);
    }
}

function testColors() {
    const rules = readColorRules(['80 255 0 0', 'invalid', '20 0 0.5 0']);
    check(getUsageColor(20, rules) === '', 'Do not match the threshold itself');
    check(getUsageColor(80, rules) === 'color: rgb(0, 128, 0);', 'Choose the next lower threshold');
    check(
        getUsageColor([5, 81], rules) === 'color: rgb(255, 0, 0);',
        'Use the highest matching threshold across readings'
    );
}

async function testRefreshTasks() {
    const cancellable = new Gio.Cancellable();
    let errors = 0;
    const tasks = new RefreshTasks(cancellable, {error: () => errors++});
    let reads = 0;
    const values = [];
    const display = value => values.push(value);
    // Hold one CPU request open to test overlapping refreshes without relying on timers.
    let complete;
    const pending = tasks.run(
        'cpu',
        () => {
            reads++;
            return new Promise(resolve => {
                complete = resolve;
            });
        },
        display
    );
    await tasks.run('cpu', () => ++reads, display);
    await tasks.run('memory', () => 10, display);
    check(reads === 1 && values.join() === '10', 'Independent refresh and duplicate prevention');
    complete(20);
    await pending;
    const fail = () => Promise.reject(new Error('Missing sample'));
    await tasks.run('cpu', fail, display);
    await tasks.run('cpu', fail, display);
    await tasks.run('cpu', () => 30, display);
    check(
        errors === 1 && values.join() === '10,20,30',
        'Read failure should release the lock and log once'
    );
    // Cancel between resolving the promise and running the display callback.
    const last = tasks.run('cpu', () => Promise.resolve(40), display);
    cancellable.cancel();
    await last;
    await tasks.run('memory', () => ++reads, display);
    check(
        reads === 1 && values.length === 3 && errors === 1,
        'No reads or display after cancellation'
    );
}

async function checkCancelled(operation, message) {
    try {
        await operation;
    } catch (error) {
        if (error.matches(Gio.io_error_quark(), Gio.IOErrorEnum.CANCELLED)) {
            return;
        }
        throw error;
    }
    throw new Error(message);
}

async function testFileAccess() {
    const io = new Gio.Cancellable();
    const mounted = new Set((await readMounts(io)).map(entry => entry.mountPoint));
    check(
        mounted.has('/') && !mounted.has('/proc/self/stat'),
        'Only use mounted paths for free space'
    );
    const entries = await listFiles('Resource_Monitor@Ory0n', io);
    check(
        entries.some(file => file.get_name() === 'extension.js'),
        'Directory enumeration'
    );
    check(
        (await listFiles('Resource_Monitor@Ory0n/no-such-directory', io)).length === 0,
        'Missing sysfs directory'
    );
    check(await queryLink('/proc/self', io), 'Symlink resolution');
    const bytes = await loadFile('/proc/stat', io);
    check(parseCpuUsage(bytes, null).sample.total > 0, 'Live CPU counters');
    io.cancel();
    await checkCancelled(loadFile('/proc/stat', io), 'Cancelled GIO read');

    // Use a long-lived command so cancellation is independent of GPU hardware.
    const command = new Gio.Cancellable();
    const output = executeCommand(['sleep', '3'], command);
    command.cancel();
    await checkCancelled(output, 'Cancel pending subprocess communication');
}

function testCpuAndMemory(encoder) {
    const first = parseCpuUsage(encoder.encode('cpu  10 5 5 80 0 0 0 0 5 2'));
    const second = parseCpuUsage(encoder.encode('cpu  20 10 10 160 0 0 0 0 10 4'), first.sample);
    check(
        first.usage === 0 && second.usage === 20,
        'Guest CPU time is already included in user and nice'
    );
    const speed = cpuFrequency(
        [{status: 'rejected'}, {status: 'fulfilled', value: encoder.encode('3500000')}],
        'auto'
    );
    check(speed.value === 3.5 && speed.unit === 'GHz', 'CPU frequency skips unavailable cores');
    const info = parseMeminfo(
        encoder.encode('MemTotal: 2048 kB\nMemAvailable: 512 kB\nSwapTotal: 0 kB\nSwapFree: 0 kB')
    );
    check(
        buildMemoryDisplay(info.MemTotal, info.MemAvailable, {unitType: 'perc'}).value === 75,
        'RAM usage'
    );
    check(
        buildMemoryDisplay(info.SwapTotal, info.SwapFree, {unitType: 'perc'}).value === 0,
        'Disabled swap'
    );
}

function testPressure(settings, encoder) {
    const panel = {
        _settings: settings,
        _gpuDevices: [],
        _diskDevices: [],
        _frequencyPaths: [],
        _sensorPaths: [],
    };
    readDisplaySettings(panel);
    check(
        !getPanelGroupVisibility(panel).pressure &&
            !panel._pressureSources.length &&
            panel._pressureAutoHide,
        'Pressure is opt-in'
    );

    const order = settings
        .get_strv('itemsposition')
        .filter(id => id !== 'pressure')
        .reverse();
    settings.set_strv('itemsposition', order);
    const updated = readItemsPosition(settings);
    check(
        updated[updated.indexOf('ram') + 1] === 'pressure' &&
            updated.filter(id => id !== 'pressure').join() === order.join() &&
            settings.get_strv('itemsposition').join() === order.join(),
        'Extend saved resource order without rewriting it'
    );
    settings.reset('itemsposition');

    settings.set_boolean('pressurestatus', true);
    readDisplaySettings(panel, 'pressurestatus');
    const sources = panel._pressureSources;
    check(
        getPanelGroupVisibility(panel).pressure && sources.length === 3,
        'Enable all pressure sources'
    );
    check(!pickWorstPressure(sources, 'interval'), 'Missing pressure data has no reading');
    const [memory, cpu, io] = sources;
    const first = parsePressure(
        encoder.encode(
            'some avg10=1.00 avg60=2.00 avg300=3.00 total=500000\nfull avg10=0.25 avg60=0.00 avg300=0.00 total=50\n'
        )
    );
    updatePressureState(memory.state, first, 1_000_000);
    const quiet = pickWorstPressure(sources, 'interval');
    check(
        quiet.value === 1 && quiet.level === 0,
        'First sample uses avg10 and exact thresholds stay quiet'
    );
    updatePressureState(memory.state, {avg10: 2, total: 501000}, 1_010_000);
    updatePressureState(memory.state, {avg10: 3, total: 900000}, 3_000_000);
    check(memory.state.interval === 20, 'Measure elapsed stall time across short extra reads');
    cpu.state.avg10 = 25;
    check(
        pickWorstPressure(sources, 'interval').label === 'M',
        'Threshold level takes priority over percentage'
    );
    check(
        pickWorstPressure(sources, 'avg10').label === 'C',
        'Break ties using the larger percentage'
    );
    io.state.avg10 = 45;
    check(pickWorstPressure(sources, 'interval').label === 'D', 'I/O uses separate thresholds');
    updatePressureState(memory.state, {avg10: 0, total: 1}, 4_000_000);
    check(memory.state.interval === null, 'Discard stale readings after a counter reset');

    settings.set_string('pressurecpuprefix', 'CPU');
    settings.set_string('pressureioprefix', '');
    settings.set_boolean('pressureautohide', false);
    readDisplaySettings(panel, 'pressureautohide');
    check(!panel._pressureAutoHide, 'Allow readings below the first threshold');
    check(
        pickWorstPressure(panel._pressureSources, 'interval').label === '',
        'Allow a blank pressure prefix'
    );
    settings.set_boolean('pressureio', false);
    readDisplaySettings(panel, 'pressureio');
    const custom = pickWorstPressure(panel._pressureSources, 'avg10');
    check(custom.label === 'CPU' && custom.value === 25, 'Keep readings when changing prefixes');
    settings.reset('pressureio');
    settings.reset('pressurecpuprefix');
    settings.reset('pressureioprefix');
    settings.reset('pressureautohide');
    settings.set_boolean('pressurememory', false);
    readDisplaySettings(panel, 'pressurememory');
    check(panel._pressureSources.length === 2, 'Read only selected pressure sources');
    settings.set_boolean('pressurememory', true);
    readDisplaySettings(panel, 'pressurememory');
    check(!panel._pressureSources[0].state.sample, 'Re-enabled sources need a fresh baseline');
    settings.reset('pressurestatus');
}

function testThroughput(encoder) {
    // One counter resets while the other advances by 2048 bytes over two seconds.
    const start = {totals: [200, 50], time: 1};
    const end = {totals: [100, 2098], time: 3};
    const rates = throughput(end, start, 'auto', 'binary');
    check(
        rates.values.join() === '0,1' && rates.unit === 'KiB',
        'Counter reset and binary scaling'
    );
    check(
        throughput(end, null, 'auto', 'decimal').values.join() === '0,0',
        'First throughput sample'
    );
    check(throughput(end, start, 'b', 'decimal', true).values[1] === 8192, 'Bits per second');
    const disks = parseDiskStats(encoder.encode('8 0 sda 1 0 4 0 2 0 6 0'));
    check(disks[0].readBytes === 2048 && disks[0].writeBytes === 3072, 'Disk counters');
    const net = encoder.encode(
        'header\nheader\neth0: 42 0 0 0 0 0 0 0 84 0\nwlan0: 7 0 0 0 0 0 0 0 8 0'
    );
    const {eth, wlan} = parseNetworkTotals(net);
    check(eth.join() === '42,84' && wlan.join() === '7,8', 'Network interface selection');
}

function testSensors(encoder) {
    const temperature = buildCpuTemperatureDisplay(
        [{status: 'rejected'}, {status: 'fulfilled', value: encoder.encode('42000')}],
        'c'
    );
    check(temperature.value === 42, 'Partially available thermal sensors');
    const options = {
        memoryUnitType: 'perc',
        memoryMonitor: 'used',
        temperatureUnit: 'c',
    };
    const [gpu] = parseGpuSmiOutput('GPU-a, 8192, 2048, 6144, 33, 47', options);
    check(gpu.usage === 33 && gpu.memoryValue === 25, 'NVIDIA metrics');
    const [partial] = parseGpuSmiOutput('GPU-b, N/A, N/A, N/A, 33, 47', options);
    check(
        partial.usage === 33 &&
            partial.temperatureValue === 47 &&
            partial.memoryValue === null &&
            partial.memoryUnit === '',
        'Missing memory data leaves GPU usage and temperature available'
    );
    const card = buildGpuDisplay({id: 'amd:card1', temperatureCelsius: 45, usage: 12}, options);
    check(card.usage === 12 && card.temperatureValue === 45, 'Partial sysfs GPU metrics');
}

function testMonitorApps(settings) {
    check(
        settings.get_string('leftclickstatus') === 'auto',
        'Detect the system monitor by default'
    );
    // Add apps in reverse priority order to exercise each fallback without launching any.
    const installed = new Set();
    const monitors = () => getMonitorApps(id => (installed.has(id) ? id : null));
    check(!monitors().get('auto'), 'No known system monitor installed');
    installed.add('org.gnome.Usage.desktop');
    check(monitors().get('auto') === 'org.gnome.Usage.desktop', 'Detect GNOME Usage');
    installed.add('net.nokyan.Resources.desktop');
    check(monitors().get('auto') === 'net.nokyan.Resources.desktop', 'Detect Resources');
    installed.add('org.gnome.SystemMonitor.desktop');
    check(
        monitors().get('auto') === 'org.gnome.SystemMonitor.desktop',
        'Prefer GNOME System Monitor'
    );
    check(monitors().get('gnome-usage') === 'org.gnome.Usage.desktop', 'Keep the chosen app');
}

function testDiskSettings(settings) {
    const data = {
        device: '/dev/sda',
        stableId: '/dev/disk/by-uuid/test',
        mountPoint: '/my disk',
        stats: true,
        space: false,
    };
    const hidden = serializeDiskEntry({device: '/dev/sdb', stats: true});
    const original = [hidden, serializeDiskEntry(data)];
    settings.set_strv('diskdeviceslist', original);
    const diskList = new DeviceList(
        settings,
        'diskdeviceslist',
        parseDiskEntry,
        serializeDiskEntry
    );
    // The first visible row corresponds to the second saved device.
    diskList.append(data, diskList.saved[1]);
    const row = diskList.model.get_item(0);
    row.edit('space', false);
    check(
        settings.get_strv('diskdeviceslist').join() === original.join(),
        'Discovery and binding leave saved disks untouched'
    );
    row.edit('space', true);
    row.edit('displayName', 'Data');
    const stored = settings.get_strv('diskdeviceslist');
    const updated = parseDiskEntry(stored[1]);
    check(
        stored.length === 2 &&
            stored[0] === hidden &&
            updated.space &&
            updated.displayName === 'Data' &&
            updated.stableId === data.stableId &&
            updated.mountPoint === data.mountPoint,
        'Editing a disk preserves its identity and hidden devices'
    );
    diskList.append({device: '/dev/sdc', stats: false});
    diskList.model.get_item(1).edit('stats', true);
    check(
        settings.get_strv('diskdeviceslist').length === 3,
        'A new selection is saved on its first edit'
    );
}

function testFormatting(settings) {
    settings.set_int('cpuloadaveragedecimals', 3);
    settings.set_string('cpuloadaveragerendermode', 'step');
    settings.set_int('cpuloadaveragerenderstep', 5);
    check(
        formatValue(17.2, readFormatting(settings).cpuLoadAverage) === '15.000',
        'Round to the configured step and precision'
    );
    settings.set_int('cpuloadaveragerenderstep', 0);
    check(
        formatValue(17.2, readFormatting(settings).cpuLoadAverage) === '17.000',
        'Ignore an invalid rounding step'
    );
}

function testDeviceSelection(settings) {
    const savedSensor = serializeThermalCpuEntry({
        name: 'Core 1',
        monitor: true,
        path: '/old',
    });
    settings.set_strv('thermalcputemperaturedeviceslist', [savedSensor]);
    const paths = selectedCpuSensors(settings, [{name: 'Core 1', device: '/new'}]);
    check(
        paths.join() === '/new' &&
            settings.get_strv('thermalcputemperaturedeviceslist')[0] === savedSensor,
        'Resolve changed sensor paths without saving them'
    );
    check(selectedCpuSensors(settings, []).length === 0, 'Ignore missing sensors');
    settings.set_boolean('gpustatus', false);
    settings.set_boolean('thermalgputemperaturestatus', true);
    const device = {device: 'GPU-test', name: 'Example'};
    settings.set_strv('thermalgputemperaturedeviceslist', [
        serializeThermalGpuEntry({...device, monitor: true}),
    ]);
    settings.set_strv('gpudeviceslist', [serializeGpuEntry({...device, usage: true})]);
    const [thermal] = selectedGpus(settings);
    check(thermal.thermal && !thermal.usage, 'Temperature works independently of GPU usage');
    settings.set_boolean('gpustatus', true);
    const combined = selectedGpus(settings);
    check(
        combined.length === 1 && combined[0].usage && combined[0].thermal,
        'Merge GPU readings into one row'
    );
}

function testPanelVisibility(settings) {
    const panel = {
        _settings: settings,
        _gpuDevices: [],
        _diskDevices: [],
        _frequencyPaths: [],
        _sensorPaths: [],
        _nmEthStatus: false,
    };
    readDisplaySettings(panel);
    const groups = getPanelGroupVisibility(panel);
    const visibleIds = readItemsPosition(settings).filter(id => groups[id]);
    check(visibleIds.join() === 'cpu,ram', 'Show only CPU and RAM on a fresh install');
    const ram = buildMemoryDisplay(1000, 256, panel._ram, panel._dataScaleBase);
    const format = readFormatting(settings);
    check(
        formatValue(ram.value, format.ram) + ram.unit === '74%' &&
            formatValue(23.7, format.cpu) === '24',
        'Display CPU and used RAM as whole percentages'
    );

    settings.set_boolean('netethstatus', true);
    readDisplaySettings(panel, 'netethstatus');
    check(
        getPanelGroupVisibility(panel).eth,
        'Keep network readings when NetworkManager is unavailable'
    );
    panel._diskDevices = [{stats: true, space: true, mountPoint: '/'}];
    const visible = getPanelGroupVisibility(panel);
    check(visible.stats && visible.space, 'Show disk groups for selected devices');
    panel._nmClient = {};
    check(!getPanelGroupVisibility(panel).eth, 'Hide inactive Ethernet with NetworkManager');
    settings.reset('netethstatus');
}

const encoder = new TextEncoder();
// Use the real schema with a private backend so tests cannot alter user preferences.
const settings = new Gio.Settings({
    schema_id: 'org.gnome.shell.extensions.resource-monitor',
    backend: Gio.memory_settings_backend_new(),
});

testPanelVisibility(settings);
testColors();
await testRefreshTasks();
await testFileAccess();
testCpuAndMemory(encoder);
testPressure(settings, encoder);
testThroughput(encoder);
testSensors(encoder);
testMonitorApps(settings);
testDiskSettings(settings);
testFormatting(settings);
testDeviceSelection(settings);
print('Resource Monitor runtime checks passed');
