import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';

import {readItemsPosition} from '../common.js';
import {DiskContainer, GpuContainer} from './containers.js';
import {
    getPanelGroupVisibility,
    hasVisibleCpuFrequency,
    hasVisibleThermalCpuTemperature,
} from '../services/visibility.js';
import {setValueWidth, createLabel, getSeparatorPair} from './labels.js';

// Keep both separator labels so switching styles only changes their text.
function secondaryLabels(...labels) {
    return [createLabel('bracket', '[', true), ...labels, createLabel('bracket', ']', true)];
}

export function createMainGui(indicator, path) {
    indicator._box = new St.BoxLayout({
        x_align: Clutter.ActorAlign.CENTER,
        style_class: 'resource-monitor-box',
    });
    indicator.add_child(indicator._box);
    indicator._groups = new Map();
    function addGroup(id, name, ...children) {
        const box = new St.BoxLayout({
            x_align: Clutter.ActorAlign.CENTER,
            style_class: 'resource-monitor-group resource-monitor-group-' + name,
        });
        const icon = new St.Icon({
            gicon: Gio.icon_new_for_string(
                `${path}/icons/hicolor/scalable/actions/resource-monitor-${name}-symbolic.svg`
            ),
            style_class: 'system-status-icon resource-monitor-icon',
        });
        box.add_child(icon);
        for (const child of children) {
            box.add_child(child);
        }
        indicator._groups.set(id, {box, icon});
        indicator._box.add_child(box);
    }
    // Wait for the first sample before showing units that depend on the settings or scale.
    indicator._cpuTemperatureUnit = createLabel('unit', '', true);
    indicator._cpuFrequencyUnit = createLabel('unit', '', true);
    indicator._cpuUnit = createLabel('unit', '%');
    indicator._ramUnit = createLabel('unit', '');
    indicator._swapUnit = createLabel('unit', '');
    indicator._ethUnit = createLabel('unit', '');
    indicator._wlanUnit = createLabel('unit', '');

    indicator._cpuValue = createLabel('value', '--');
    indicator._ramValue = createLabel('value', '--');
    indicator._pressurePrefix = createLabel('name', '');
    indicator._pressureValue = createLabel('value', '--');
    indicator._pressureUnit = createLabel('unit', '');
    indicator._swapValue = createLabel('value', '--');
    indicator._ethValue = createLabel('value', '--|--');
    indicator._wlanValue = createLabel('value', '--|--');

    indicator._cpuTemperatureValue = createLabel('value', '--', true);
    indicator._cpuFrequencyValue = createLabel('value', '--', true);
    indicator._cpuLoadAverageValue = createLabel('value', '--', true);
    indicator._temperatureLabels = secondaryLabels(
        indicator._cpuTemperatureValue,
        indicator._cpuTemperatureUnit
    );
    indicator._frequencyLabels = secondaryLabels(
        indicator._cpuFrequencyValue,
        indicator._cpuFrequencyUnit
    );
    indicator._loadLabels = secondaryLabels(indicator._cpuLoadAverageValue);
    indicator._diskStatsBox = new DiskContainer('--|--');
    indicator._diskSpaceBox = new DiskContainer('--');
    indicator._gpuBox = new GpuContainer();

    addGroup(
        'cpu',
        'cpu',
        indicator._cpuValue,
        indicator._cpuUnit,
        ...indicator._temperatureLabels,
        ...indicator._frequencyLabels,
        ...indicator._loadLabels
    );
    addGroup('ram', 'ram', indicator._ramValue, indicator._ramUnit);
    addGroup(
        'pressure',
        'pressure',
        indicator._pressurePrefix,
        indicator._pressureValue,
        indicator._pressureUnit
    );
    addGroup('swap', 'swap', indicator._swapValue, indicator._swapUnit);
    addGroup('stats', 'disk-stats', indicator._diskStatsBox);
    addGroup('space', 'disk-space', indicator._diskSpaceBox);
    addGroup('eth', 'eth', indicator._ethValue, indicator._ethUnit);
    addGroup('wlan', 'wlan', indicator._wlanValue, indicator._wlanUnit);
    addGroup('gpu', 'gpu', indicator._gpuBox);
}

export function syncLayout(indicator) {
    const settings = indicator._settings;
    const showIcons = settings.get_boolean('iconsstatus');
    const left = settings.get_string('iconsposition') === 'left';
    const box = indicator._box;
    box.style_class = 'resource-monitor-box resource-monitor-icons-' + (left ? 'left' : 'right');
    if (!showIcons) {
        box.add_style_class_name('resource-monitor-icons-hidden');
    }

    const order = readItemsPosition(settings);
    let index = 0;
    for (const id of order) {
        const group = indicator._groups.get(id);
        if (!group) {
            continue;
        }
        box.set_child_at_index(group.box, index++);
        group.icon.visible = showIcons;
        group.box.set_child_at_index(group.icon, left ? 0 : group.box.get_n_children() - 1);
    }
}

export function applySecondarySeparatorStyle(indicator) {
    const style = indicator._settings.get_string('secondaryseparatorstyle');
    const {start, end} = getSeparatorPair(style);
    for (const labels of [
        indicator._temperatureLabels,
        indicator._frequencyLabels,
        indicator._loadLabels,
    ]) {
        labels[0].text = start;
        labels.at(-1).text = end;
    }
    indicator._gpuBox.set_separator_style(style);
}

export function syncWidths(indicator) {
    // Widths are stored in logical pixels and must follow the panel's scale factor.
    const width = key => indicator._settings.get_int(key) * indicator._themeContext.scale_factor;
    setValueWidth(width('cpuwidth'), indicator._cpuValue);
    setValueWidth(width('cpufrequencywidth'), indicator._cpuFrequencyValue);
    setValueWidth(width('cpuloadaveragewidth'), indicator._cpuLoadAverageValue);
    setValueWidth(width('thermalcputemperaturewidth'), indicator._cpuTemperatureValue);
    setValueWidth(width('ramwidth'), indicator._ramValue);
    setValueWidth(width('pressurewidth'), indicator._pressureValue);
    setValueWidth(width('swapwidth'), indicator._swapValue);
    setValueWidth(width('netethwidth'), indicator._ethValue);
    setValueWidth(width('netwlanwidth'), indicator._wlanValue);
    indicator._diskStatsBox.set_element_width(width('diskstatswidth'));
    indicator._diskSpaceBox.set_element_width(width('diskspacewidth'));
    indicator._gpuBox.set_element_width(width('gpuwidth'));
    indicator._gpuBox.set_element_thermal_width(width('thermalgputemperaturewidth'));
}

export function syncMainGuiVisibility(indicator) {
    const visibility = getPanelGroupVisibility(indicator);
    for (const [id, {box}] of indicator._groups) {
        box.visible = visibility[id];
    }
    // CPU usage can be hidden while another reading still needs the CPU group.
    indicator._cpuValue.visible = indicator._cpuStatus;
    indicator._cpuUnit.visible = indicator._cpuStatus;
    const temperature = hasVisibleThermalCpuTemperature(indicator);
    const frequency = hasVisibleCpuFrequency(indicator);
    for (const label of indicator._temperatureLabels) {
        label.visible = temperature;
    }
    for (const label of indicator._frequencyLabels) {
        label.visible = frequency;
    }
    for (const label of indicator._loadLabels) {
        label.visible = indicator._cpuLoadAverageStatus;
    }
}
