import Adw from 'gi://Adw';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {parseGpuEntry, serializeGpuEntry} from '../common.js';
import {addTextColumn, addToggleColumn, addNameColumn} from './helpers.js';
import {DeviceList} from './models.js';
import {PreferencesPage} from './widgets.js';

export class GpuPage extends PreferencesPage {
    build(gpus) {
        const page = this.createPage({
            name: 'gpu',
            title: _('GPU'),
            iconName: 'resource-monitor-gpu-symbolic',
            heading: _('GPU Preferences'),
            subtitle: _('Configure GPU usage, memory, devices, and diagnostics'),
        });

        const usageGroup = this._createSettingsGroup(
            _('Usage'),
            _('Configure how GPU usage is shown in the panel')
        );
        const usage = this.addSwitch(
            usageGroup,
            'gpustatus',
            _('Show in Panel'),
            _('Show GPU usage in the panel')
        );
        this.addNumber(
            usageGroup,
            'gpuwidth',
            _('Reserved Width'),
            _('Reserve a fixed amount of space for GPU usage values'),
            usage
        );
        this.addSwitch(
            usageGroup,
            'gpudisplaydevicename',
            _('Show Device Name'),
            _('Show the selected GPU name next to the panel values'),
            usage
        );
        this.addFormatting(
            usageGroup,
            'gpu',
            usage,
            _('Choose how many decimal places are shown for GPU usage'),
            100
        );

        page.add(usageGroup);
        page.add(
            this.colorGroup(
                'gpucolors',
                _('Usage Colors'),
                _('Manage threshold colors for GPU usage')
            )
        );

        const memoryGroup = this._createSettingsGroup(
            _('Memory'),
            _('Configure how GPU memory is shown in the panel')
        );
        this.addChoice(
            memoryGroup,
            'gpumemoryunit',
            _('Value Format'),
            _('Choose between percentage and numeric values'),
            this._getNumericOrPercentOptions(),
            usage
        );
        this.addChoice(
            memoryGroup,
            'gpumemoryunitmeasure',
            _('Scale'),
            this._appendDataScaleBaseHint(_('Choose how numeric GPU memory values are formatted')),
            this._getDataScaleOptions(),
            usage
        );
        this.addChoice(
            memoryGroup,
            'gpumemorymonitor',
            _('Tracked Value'),
            _('Choose whether to monitor used or free GPU memory'),
            this._getMemoryMonitorOptions(),
            usage
        );
        this.addFormatting(
            memoryGroup,
            'gpuMemory',
            usage,
            _('Choose how many decimal places are shown for GPU memory'),
            1000
        );

        page.add(memoryGroup);
        page.add(
            this.colorGroup(
                'gpumemorycolors',
                _('Memory Colors'),
                _('Manage threshold colors for GPU memory')
            )
        );

        const devicesGroup = this._createSettingsGroup(
            _('Devices'),
            _('Choose which GPUs to monitor')
        );
        const devices = new DeviceList(
            this._settings,
            'gpudeviceslist',
            parseGpuEntry,
            serializeGpuEntry
        );
        const view = this._createColumnView(devices.model);
        addNameColumn(view);
        addTextColumn(view, _('Device'), 'device');
        addTextColumn(view, _('Name'), 'name', true);
        addToggleColumn(view, _('Monitor Usage'), 'usage', gpu => gpu.hasUsage);
        addToggleColumn(view, _('Monitor Memory'), 'memory', gpu => gpu.hasMemory);
        devicesGroup.add(this._createColumnViewContainer(view));
        page.add(devicesGroup);

        const diagnosticsGroup = this._createSettingsGroup(
            _('Diagnostics'),
            _('View GPU monitoring sources and available readings')
        );

        const scanning = new Adw.ActionRow({
            title: _('Detected GPUs'),
            subtitle: _('Scanning…'),
        });
        diagnosticsGroup.add(scanning);
        page.add(diagnosticsGroup);
        gpus.then(result => {
            if (this._ioCancellable.is_cancelled()) {
                return;
            }
            diagnosticsGroup.remove(scanning);
            this._showDiagnostics(diagnosticsGroup, result);
            // Temperature-only cards appear in diagnostics and on the Temperature page.
            for (const gpu of result.devices) {
                if (!gpu.hasUsage && !gpu.hasMemory) {
                    continue;
                }
                const saved = devices.saved.find(item => item.device === gpu.device);
                devices.append(
                    {
                        ...gpu,
                        displayName: saved?.displayName || gpu.name,
                        usage: saved?.usage ?? false,
                        memory: saved?.memory ?? false,
                    },
                    saved
                );
            }
        });
        return page;
    }

    _showDiagnostics(group, {nvidia, amd, intel, devices, error}) {
        // Treat names supplied by the driver as plain text, even if they contain markup.
        const add = (title, subtitle) =>
            group.add(new Adw.ActionRow({title, subtitle, use_markup: false}));
        const yesNo = value => (value ? _('Yes') : _('No'));
        if (error) {
            add(_('GPU Diagnostics Error'), _('Could not read GPU diagnostics on this system'));
            return;
        }
        const backends = [];
        if (nvidia) {
            backends.push(_('NVIDIA (nvidia-smi)'));
        }
        if (amd) {
            backends.push(_('AMD (sysfs)'));
        }
        if (intel) {
            backends.push(_('Intel (sysfs)'));
        }
        add(_('Monitoring Sources'), backends.join(', ') || _('None'));
        add(_('Detected GPUs'), String(devices.length));
        if (!devices.length) {
            add(
                _('GPU Monitoring Unavailable'),
                _('No supported monitoring source was found for an NVIDIA, AMD, or Intel GPU')
            );
        }
        for (const gpu of devices) {
            let source;
            if (gpu.device.startsWith('amd:')) {
                source = _('AMD (sysfs)');
            } else if (gpu.device.startsWith('intel:')) {
                source = _('Intel (sysfs)');
            } else {
                source = _('NVIDIA (nvidia-smi)');
            }
            add(
                gpu.name,
                _('Device: %s | Source: %s | Usage: %s | Memory: %s | Temperature: %s').format(
                    gpu.device,
                    source,
                    yesNo(gpu.hasUsage),
                    yesNo(gpu.hasMemory),
                    yesNo(gpu.hasThermal)
                )
            );
        }
    }
}
