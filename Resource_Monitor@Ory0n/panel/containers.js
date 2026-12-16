import GObject from 'gi://GObject';
import St from 'gi://St';

import {createLabel, getSeparatorPair, setValueWidth} from './labels.js';

function updateReading(reading, text, unit, style) {
    if (!reading) {
        return;
    }
    reading.value.text = text;
    reading.value.style = style;
    reading.unit.text = unit;
}

export const DiskContainer = GObject.registerClass(
    class DiskContainer extends St.BoxLayout {
        constructor(initial, unit) {
            super();
            this._initial = initial;
            this._unit = unit;
            this._rows = new Map();
            this._showNames = true;
        }

        add_element(id, label) {
            if (this._rows.has(id)) {
                return;
            }
            const row = {
                name: label === null ? null : createLabel('name', ` ${label}: `),
                value: createLabel('value', this._initial),
                unit: createLabel('unit', this._unit),
            };
            this._rows.set(id, row);
            if (row.name) {
                this.add_child(row.name);
            }
            this.add_child(row.value);
            this.add_child(row.unit);
        }

        set_element_width(width) {
            for (const row of this._rows.values()) {
                setValueWidth(width, row.value);
            }
        }

        set_element_name_visibility(show) {
            this._showNames = show;
            for (const row of this._rows.values()) {
                if (row.name) {
                    row.name.visible = show && row.value.visible;
                }
            }
        }

        update_element_value(id, value, unit, style = '') {
            updateReading(this._rows.get(id), value, unit, style);
        }

        cleanup_elements() {
            this._rows.clear();
            this.destroy_all_children();
        }

        // Keep the combined row and per-device rows alive when switching display modes.
        update_mode(mode) {
            for (const [id, row] of this._rows) {
                const visible = (mode === 'single') === (id === 'single');
                if (row.name) {
                    row.name.visible = visible && this._showNames;
                }
                row.value.visible = visible;
                row.unit.visible = visible;
            }
        }

        get_filesystem(name) {
            const path = '/dev/' + name;
            return this._rows.has(path) ? path : null;
        }

        // Each row needs its own previous counters to compute rates between samples.
        recordSample(id, sample) {
            const row = this._rows.get(id);
            const previous = row.sample;
            row.sample = sample;
            return previous;
        }
    }
);

export const GpuContainer = GObject.registerClass(
    class GpuContainer extends St.BoxLayout {
        constructor() {
            super();
            this._devices = new Map();
        }

        _addReading(unit, secondary) {
            const reading = {
                start: createLabel('bracket', '[', secondary),
                value: createLabel('value', '--', secondary),
                unit: createLabel('unit', unit, secondary),
                end: createLabel('bracket', ']', secondary),
            };
            this.add_child(reading.start);
            this.add_child(reading.value);
            this.add_child(reading.unit);
            this.add_child(reading.end);
            return reading;
        }

        add_element(uuid, label, usage, memory, thermal) {
            if (!usage && !memory && !thermal) {
                return;
            }
            if (label !== null) {
                this.add_child(createLabel('name', ` ${label}: `));
            }
            const readings = {};
            if (usage) {
                readings.usage = this._addReading('%', false);
            }
            if (memory) {
                readings.memory = this._addReading('KB', true);
            }
            if (thermal) {
                readings.temperature = this._addReading('°C', true);
            }
            this._devices.set(uuid, readings);
        }

        set_element_width(width) {
            for (const {usage, memory} of this._devices.values()) {
                if (usage) {
                    setValueWidth(width, usage.value);
                }
                if (memory) {
                    setValueWidth(width, memory.value);
                }
            }
        }

        set_element_thermal_width(width) {
            for (const {temperature} of this._devices.values()) {
                if (temperature) {
                    setValueWidth(width, temperature.value);
                }
            }
        }

        set_separator_style(style) {
            const {start, end} = getSeparatorPair(style);
            for (const readings of this._devices.values()) {
                for (const reading of Object.values(readings)) {
                    reading.start.text = start;
                    reading.end.text = end;
                }
            }
        }

        updateReading(uuid, metric, value, unit, style = '') {
            updateReading(this._devices.get(uuid)?.[metric], value, unit, style);
        }

        cleanup_elements() {
            this._devices.clear();
            this.destroy_all_children();
        }
    }
);
