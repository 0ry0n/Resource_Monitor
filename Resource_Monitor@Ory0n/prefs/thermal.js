import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    parseThermalCpuEntry,
    parseThermalGpuEntry,
    serializeThermalCpuEntry,
    serializeThermalGpuEntry,
} from '../common.js';
import {addTextColumn, addToggleColumn} from './helpers.js';
import {DeviceList} from './models.js';
import {readCpuSensors} from '../services/runtime.js';
import {PreferencesPage} from './widgets.js';

export class ThermalPage extends PreferencesPage {
    build(gpus) {
        const page = this.createPage({
            name: 'thermal',
            title: _('Temperature'),
            iconName: 'resource-monitor-thermal-symbolic',
            heading: _('Temperature Preferences'),
            subtitle: _('Configure CPU and GPU temperature units, sensors, and visibility'),
        });

        const commonGroup = this._createSettingsGroup(
            _('Common'),
            _('Configure shared temperature display settings')
        );
        this.addChoice(
            commonGroup,
            'thermaltemperatureunit',
            _('Temperature Unit'),
            _('Use Celsius or Fahrenheit for all temperatures'),
            [
                ['c', _('°C')],
                ['f', _('°F')],
            ]
        );
        page.add(commonGroup);

        const cpuGroup = this._createSettingsGroup(
            _('CPU Temperature'),
            _('Configure how CPU temperature is shown in the panel')
        );
        const cpu = this.addSwitch(
            cpuGroup,
            'thermalcputemperaturestatus',
            _('Show in Panel'),
            _('Show CPU temperature in the panel')
        );
        this.addNumber(
            cpuGroup,
            'thermalcputemperaturewidth',
            _('Reserved Width'),
            _('Reserve a fixed amount of space for CPU temperature values'),
            cpu
        );
        this.addFormatting(
            cpuGroup,
            'thermalCpu',
            cpu,
            _('Choose how many decimal places are shown for CPU temperature'),
            200
        );

        page.add(cpuGroup);
        page.add(
            this.colorGroup(
                'thermalcpucolors',
                _('CPU Temperature Colors'),
                _('Manage threshold colors for CPU temperature')
            )
        );

        const cpuDevicesGroup = this._createSettingsGroup(
            _('CPU Sensors'),
            _('Choose which CPU temperature sensors to monitor')
        );
        const cpuSensors = new DeviceList(
            this._settings,
            'thermalcputemperaturedeviceslist',
            parseThermalCpuEntry,
            serializeThermalCpuEntry
        );
        readCpuSensors(this._ioCancellable)
            .then(sensors => {
                if (this._ioCancellable.is_cancelled()) {
                    return;
                }
                for (const {device, name} of sensors) {
                    // Prefer an exact match when labels repeat. A reboot can change the hwmon path.
                    const saved =
                        cpuSensors.saved.find(s => s.name === name && s.path === device) ??
                        cpuSensors.saved.find(s => s.name === name);
                    cpuSensors.append(
                        {device, path: device, name, monitor: saved?.monitor ?? false},
                        saved
                    );
                }
            })
            .catch(error => {
                if (!this._ioCancellable.is_cancelled()) {
                    console.error('[Resource_Monitor] Cannot read CPU sensors', error);
                }
            });
        cpuDevicesGroup.add(this._sensorView(cpuSensors.model));
        page.add(cpuDevicesGroup);

        const gpuGroup = this._createSettingsGroup(
            _('GPU Temperature'),
            _('Configure how GPU temperature is shown in the panel')
        );
        const gpu = this.addSwitch(
            gpuGroup,
            'thermalgputemperaturestatus',
            _('Show in Panel'),
            _('Show GPU temperature in the panel')
        );
        this.addNumber(
            gpuGroup,
            'thermalgputemperaturewidth',
            _('Reserved Width'),
            _('Reserve a fixed amount of space for GPU temperature values'),
            gpu
        );
        this.addFormatting(
            gpuGroup,
            'thermalGpu',
            gpu,
            _('Choose how many decimal places are shown for GPU temperature'),
            200
        );

        page.add(gpuGroup);
        page.add(
            this.colorGroup(
                'thermalgpucolors',
                _('GPU Temperature Colors'),
                _('Manage threshold colors for GPU temperature')
            )
        );

        const gpuDevicesGroup = this._createSettingsGroup(
            _('GPU Sensors'),
            _('Choose which GPU temperature sensors to monitor')
        );
        const gpuSensors = new DeviceList(
            this._settings,
            'thermalgputemperaturedeviceslist',
            parseThermalGpuEntry,
            serializeThermalGpuEntry
        );
        gpus.then(({devices}) => {
            if (this._ioCancellable.is_cancelled()) {
                return;
            }
            for (const {device, name, hasThermal} of devices) {
                if (!hasThermal) {
                    continue;
                }
                const saved = gpuSensors.saved.find(s => s.device === device);
                gpuSensors.append({device, name, monitor: saved?.monitor ?? false}, saved);
            }
        });
        gpuDevicesGroup.add(this._sensorView(gpuSensors.model));
        page.add(gpuDevicesGroup);

        return page;
    }

    _sensorView(model) {
        const view = this._createColumnView(model);
        addTextColumn(view, _('Device'), 'device');
        addTextColumn(view, _('Name'), 'name', true);
        addToggleColumn(view, _('Monitor'), 'monitor');
        return this._createColumnViewContainer(view);
    }
}
