/*
 * Resource_Monitor is Copyright © 2018-2026 Giuseppe Silvestro
 *
 * This file is part of Resource_Monitor.
 *
 * Resource_Monitor is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * any later version.
 *
 * Resource_Monitor is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with Resource_Monitor. If not, see <http://www.gnu.org/licenses/>.
 */

import GObject from 'gi://GObject';
import Atk from 'gi://Atk';
import St from 'gi://St';
import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as Util from 'resource:///org/gnome/shell/misc/util.js';

import {getMonitorApps, parseDiskEntry, parseSettingsArray} from '../common.js';
import {formatValue} from '../runtime/metrics.js';
import {RefreshTasks} from '../services/refreshTasks.js';
import {
    applySecondarySeparatorStyle,
    syncLayout,
    syncWidths,
    createMainGui,
    syncMainGuiVisibility,
} from './mainGui.js';
import {
    getGpuDescriptors,
    getCpuFrequencyPaths,
    readCpuSensors,
    scanDisks,
    resolveDiskDevicePath,
} from '../services/runtime.js';
import {
    readDisplaySettings,
    readFormatting,
    selectedCpuSensors,
    selectedGpus,
} from '../services/settings.js';
import {hasVisibleCpuFrequency, hasVisibleThermalCpuTemperature} from '../services/visibility.js';
import {
    displayPressure,
    refreshCpuFrequencyValue,
    refreshCpuTemperatureValue,
    refreshDiskSpaceValue,
    refreshDiskStatsValue,
    refreshGpuValue,
    refreshHandler,
} from '../services/refreshers.js';

const GPU_MIN_REFRESH_INTERVAL_SECONDS = 5;

export const ResourceMonitor = GObject.registerClass(
    class ResourceMonitor extends PanelMenu.Button {
        constructor({settings, openPreferences, path, metadata, memoryAlerts}) {
            // The button handles clicks directly. The third argument skips the popup menu.
            super(0.0, metadata.name, true);
            this._settings = settings;
            this._openPreferences = openPreferences;
            this._themeContext = St.ThemeContext.get_for_stage(global.stage);
            this._ioCancellable = new Gio.Cancellable();
            this._tasks = new RefreshTasks(this._ioCancellable);
            this._frequencyPaths = [];
            this._cpuSensors = [];
            this._sensorPaths = [];
            this._cards = null;
            this._gpuDevices = [];

            this._diskDevices = [];
            this._diskReadGeneration = 0;
            this._nmClient = null;
            this._nmRequested = false;
            this._nmClientId = 0;
            this._memoryAlerts = memoryAlerts;
            this._lastGpuRefreshAtUsec = 0;

            this._nmEthStatus = false;
            this._nmWlanStatus = false;

            this._cpuSample = null;
            this._ethSample = null;
            this._wlanSample = null;

            createMainGui(this, path);
            this.accessible_name = metadata.name;
            this.accessible_role = Atk.Role.PUSH_BUTTON;
            this._box.accessible_name = metadata.name;

            this.connect('destroy', () => this._disposeIndicator());
            this._settingsId = settings.connect('changed', (_settings, key) =>
                this._settingsChanged(key)
            );
            this._themeContextHandlerId = this._themeContext.connect('notify::scale-factor', () =>
                syncWidths(this)
            );
            readDisplaySettings(this);
            this._indicatorFormatting = readFormatting(settings);
            syncLayout(this);
            syncWidths(this);
            applySecondarySeparatorStyle(this);
            syncMainGuiVisibility(this);
            this._diskDevicesListChanged();
            this.connect('button-press-event', this._clickManager.bind(this));
            this.connect('key-press-event', this._onKeyPressEvent.bind(this));

            this._initNetworkMonitor();
            this._discoverCpu();
            this._syncGpuDevices();
            this._restartTimer();
            refreshHandler(this);
        }

        // A panel can disappear while the extension stays enabled on other monitors.
        _disposeIndicator() {
            this._stopTimer();
            this._gpuCancellable?.cancel();
            this._ioCancellable.cancel();
            this._settings.disconnect(this._settingsId);
            if (this._nmClientId) {
                this._nmClient.disconnect(this._nmClientId);
            }
            this._nmClient = null;
            this._themeContext.disconnect(this._themeContextHandlerId);
            this._settings = null;
            this._openPreferences = null;
        }

        // Traffic counters come from /proc. Only auto-hide needs NetworkManager.
        async _initNetworkMonitor() {
            const networkEnabled = this._netEthStatus || this._netWlanStatus;
            if (this._nmRequested || !this._netAutoHideStatus || !networkEnabled) {
                return;
            }
            this._nmRequested = true;
            const cancellable = this._ioCancellable;
            const nm = await import('gi://NM').then(module => module.default).catch(() => null);
            if (cancellable.is_cancelled() || !nm) {
                return;
            }
            try {
                const client = await new Promise((resolve, reject) => {
                    nm.Client.new_async(this._ioCancellable, (source, result) => {
                        try {
                            resolve(nm.Client.new_finish(result));
                        } catch (error) {
                            reject(error);
                        }
                    });
                });

                if (cancellable.is_cancelled()) {
                    return;
                }

                this._nmClient = client;
                const sync = () => {
                    const devices = client
                        .get_active_connections()
                        .flatMap(connection => connection.get_devices());
                    this._nmEthStatus = devices.some(
                        d => d.get_device_type() === nm.DeviceType.ETHERNET
                    );
                    this._nmWlanStatus = devices.some(
                        d => d.get_device_type() === nm.DeviceType.WIFI
                    );
                    syncMainGuiVisibility(this);
                };
                this._nmClientId = client.connect('notify::active-connections', sync);
                sync();
            } catch (error) {
                if (!cancellable.is_cancelled()) {
                    console.error('[Resource_Monitor] Error initializing NM client', error);
                }
            }
        }

        _discoverCpu() {
            if (this._cpuFrequencyStatus && !this._frequencyPaths.length) {
                this._tasks.run('cpu frequency discovery', getCpuFrequencyPaths, paths => {
                    this._frequencyPaths = paths;
                    syncMainGuiVisibility(this);
                    if (hasVisibleCpuFrequency(this)) {
                        refreshCpuFrequencyValue(this);
                    }
                });
            }
            if (this._thermalCpuTemperatureStatus && !this._cpuSensors.length) {
                this._tasks.run('cpu sensors', readCpuSensors, sensors => {
                    this._cpuSensors = sensors;
                    this._syncCpuSensors();
                });
            }
        }

        _syncCpuSensors() {
            this._sensorPaths = selectedCpuSensors(this._settings, this._cpuSensors);
            syncMainGuiVisibility(this);
            if (hasVisibleThermalCpuTemperature(this)) {
                refreshCpuTemperatureValue(this);
            }
        }

        _clickManager(actor, event) {
            switch (event.get_button()) {
                case 3: // Right-click
                    if (this._settings.get_boolean('rightclickstatus')) {
                        this._openPreferences();
                    }

                    return Clutter.EVENT_STOP;

                case 1: // Left-click
                    this._launchPrimaryAction();

                    return Clutter.EVENT_STOP;

                default:
                    return Clutter.EVENT_PROPAGATE;
            }
        }

        _onKeyPressEvent(actor, event) {
            switch (event.get_key_symbol()) {
                case Clutter.KEY_Return:
                case Clutter.KEY_KP_Enter:
                case Clutter.KEY_space:
                    this._launchPrimaryAction();
                    return Clutter.EVENT_STOP;

                case Clutter.KEY_Menu:
                    if (this._settings.get_boolean('rightclickstatus')) {
                        this._openPreferences();
                        return Clutter.EVENT_STOP;
                    }
                    return Clutter.EVENT_PROPAGATE;

                default:
                    return Clutter.EVENT_PROPAGATE;
            }
        }

        _launchPrimaryAction() {
            const action = this._settings.get_string('leftclickstatus').trim();
            if (!action || action === 'custom-program') {
                return;
            }

            const appSystem = Shell.AppSystem.get_default();
            const monitors = getMonitorApps(id => appSystem.lookup_app(id));
            // Keep a missing monitor ID out of the custom command path.
            if (monitors.has(action)) {
                const monitor = monitors.get(action) ?? monitors.get('auto');
                if (monitor) {
                    monitor.activate();
                } else {
                    this._openPreferences();
                }
                return;
            }

            const appId = action.endsWith('.desktop') ? action : `${action}.desktop`;
            const app = appSystem.lookup_app(appId);

            if (app) {
                app.activate();
                return;
            }

            Util.spawnCommandLine(action);
        }

        _stopTimer() {
            if (!this._mainTimer) {
                return;
            }
            GLib.Source.remove(this._mainTimer);
            this._mainTimer = 0;
        }

        _restartTimer() {
            this._stopTimer();
            const seconds = this._settings.get_int('refreshtime');
            // Limit GPU polling independently because it can start a subprocess.
            this._gpuRefreshIntervalUsec =
                Math.max(seconds, GPU_MIN_REFRESH_INTERVAL_SECONDS) * 1_000_000;
            this._mainTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, () =>
                refreshHandler(this)
            );
        }

        _settingsChanged(key) {
            if (key.endsWith('width')) {
                return syncWidths(this);
            }
            if (/(decimals|rendermode|renderstep)$/.test(key)) {
                this._indicatorFormatting = readFormatting(this._settings);
                refreshHandler(this, key);
                return;
            }

            switch (key) {
                case 'extensionposition':
                case 'displaymode':
                case 'leftclickstatus':
                case 'customleftclickstatus':
                case 'rightclickstatus':
                case 'diskdevicesdisplayall':
                    return;
                case 'refreshtime':
                    return this._restartTimer();
                case 'iconsstatus':
                    syncLayout(this);
                    return displayPressure(this);
                case 'itemsposition':
                case 'iconsposition':
                    return syncLayout(this);
                case 'secondaryseparatorstyle':
                    return applySecondarySeparatorStyle(this);
                case 'diskshowdevicename':
                    return this._syncDiskNames();
                case 'diskdeviceslist':
                    this._diskDevicesListChanged();
                    return;
                case 'thermalcputemperaturedeviceslist':
                    return this._syncCpuSensors();
                case 'gpudeviceslist':
                case 'gpudisplaydevicename':
                case 'thermalgputemperaturedeviceslist':
                case 'thermalgputemperaturestatus':
                case 'gpustatus':
                    return this._syncGpuDevices();
            }

            readDisplaySettings(this, key);
            syncMainGuiVisibility(this);

            switch (key) {
                case 'cpufrequencystatus':
                case 'thermalcputemperaturestatus':
                    this._discoverCpu();
                    break;
                case 'netautohidestatus':
                case 'netethstatus':
                case 'netwlanstatus':
                    this._initNetworkMonitor();
                    break;
                case 'diskstatsstatus':
                case 'diskspacestatus':
                    this._diskDevicesListChanged();
                    return;
                case 'diskstatsmode':
                    this._diskStatsBox.update_mode(this._diskStatsMode);
                    break;
            }
            refreshHandler(this, key);
        }

        _syncDiskNames() {
            const show = this._settings.get_boolean('diskshowdevicename');
            this._diskStatsBox.set_element_name_visibility(show);
            this._diskSpaceBox.set_element_name_visibility(show);
        }

        async _resolveConfiguredDiskDevices(devices) {
            if (!this._diskStatsStatus || !devices.some(d => d.stats)) {
                return devices;
            }
            const {entries, stableIds} = await scanDisks(this._ioCancellable);
            const paths = new Map();
            for (const [path, id] of stableIds) {
                if (!paths.has(id)) {
                    paths.set(id, path);
                }
            }
            return Promise.all(
                devices.map(async disk => {
                    if (!disk.stats) {
                        return disk;
                    }
                    // Device names can change on reboot. Try the stable ID before the mount point.
                    const device =
                        paths.get(disk.stableId) ??
                        entries.find(entry => entry.mountPoint === disk.mountPoint)?.filesystem ??
                        (await resolveDiskDevicePath(disk.device, this._ioCancellable));
                    return {...disk, device};
                })
            );
        }

        async _diskDevicesListChanged() {
            // Several edits can start overlapping scans. Only the newest one may replace the rows.
            const generation = ++this._diskReadGeneration;
            const configuredDevices = parseSettingsArray(
                this._settings,
                'diskdeviceslist',
                parseDiskEntry
            ).filter(
                disk =>
                    (this._diskStatsStatus && disk.stats) ||
                    (this._diskSpaceStatus && disk.space && disk.mountPoint)
            );
            let devices = configuredDevices;
            try {
                devices = await this._resolveConfiguredDiskDevices(configuredDevices);
            } catch (error) {
                if (!this._ioCancellable.is_cancelled()) {
                    console.error('[Resource_Monitor] Error resolving disks.', error);
                }
            }
            if (this._ioCancellable.is_cancelled() || generation !== this._diskReadGeneration) {
                return;
            }
            this._diskDevices = devices;

            this._diskStatsBox.cleanup_elements();
            this._diskSpaceBox.cleanup_elements();

            // Activity belongs to the block device, but space is reported per mount point.
            for (const device of devices) {
                if (device.stats) {
                    this._diskStatsBox.add_element(device.device, device.displayName);
                }

                if (device.space) {
                    this._diskSpaceBox.add_element(device.mountPoint, device.displayName);
                }
            }

            this._diskStatsBox.add_element('single', null);
            this._diskStatsBox.update_mode(this._diskStatsMode);

            syncWidths(this);
            this._syncDiskNames();
            syncMainGuiVisibility(this);
            if (this._diskStatsStatus) {
                refreshDiskStatsValue(this);
            }
            if (this._diskSpaceStatus) {
                refreshDiskSpaceValue(this);
            }
        }

        _syncGpuDevices() {
            const selected = selectedGpus(this._settings);
            // Cache an empty result too, so a failed scan cannot trigger another scan here.
            if (!this._cards && selected.some(gpu => /^(amd|intel):/.test(gpu.device))) {
                this._tasks.run(
                    'gpu discovery',
                    getGpuDescriptors,
                    cards => {
                        this._cards = cards;
                        this._syncGpuDevices();
                    },
                    () => {
                        this._cards = [];
                        this._syncGpuDevices();
                    }
                );
                return;
            }
            const nvidia =
                selected.some(gpu => /^GPU-/.test(gpu.device)) &&
                GLib.find_program_in_path('nvidia-smi') !== null;
            this._gpuDevices = selected.filter(
                gpu =>
                    (nvidia && /^GPU-/.test(gpu.device)) ||
                    this._cards?.some(card => card.device === gpu.device)
            );
            // Cancel queries for the old selection before replacing the labels they target.
            this._gpuCancellable?.cancel();
            const showNames = this._settings.get_boolean('gpudisplaydevicename');
            this._gpuBox.cleanup_elements();
            for (const gpu of this._gpuDevices) {
                this._gpuBox.add_element(
                    gpu.device,
                    showNames ? gpu.displayName : null,
                    gpu.usage,
                    gpu.memory,
                    gpu.thermal
                );
            }
            syncWidths(this);
            applySecondarySeparatorStyle(this);
            syncMainGuiVisibility(this);
            if (this._gpuDevices.length) {
                this._gpuCancellable = new Gio.Cancellable();
                this._gpuTasks = new RefreshTasks(this._gpuCancellable);
                refreshGpuValue(this, true);
            }
        }

        _getValueFixed(value, indicatorId) {
            return formatValue(value, this._indicatorFormatting[indicatorId]);
        }
    }
);
