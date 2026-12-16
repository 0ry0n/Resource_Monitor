import Gio from 'gi://Gio';
import GObject from 'gi://GObject';

import {parseSettingsArray} from '../common.js';

const DeviceRow = GObject.registerClass(
    class DeviceRow extends GObject.Object {
        constructor(values, save) {
            super();
            Object.assign(this, values);
            this._save = save;
        }

        edit(field, value) {
            // Binding a recycled GTK cell can emit a change even without a user edit.
            if (this[field] === value) {
                return;
            }
            this[field] = value;
            this._save(this);
        }
    }
);

export class DeviceList {
    constructor(settings, key, parse, serialize) {
        this.model = new Gio.ListStore({item_type: DeviceRow});
        this._settings = settings;
        this._key = key;
        this._serialize = serialize;
        // Keep the exact serialized value as the lookup key, including any optional fields.
        this.saved = parseSettingsArray(settings, key, raw => ({
            ...parse(raw),
            raw,
        }));
    }

    append(values, previous) {
        let original = previous?.raw;
        const {_settings: settings, _key: key, _serialize: serialize} = this;
        const row = new DeviceRow(values, item => {
            // Only replace this device. The view can omit unmounted or disconnected devices.
            const entries = settings.get_strv(key);
            const index = entries.indexOf(original);
            const updated = serialize(item);
            if (index < 0) {
                entries.push(updated);
            } else {
                entries[index] = updated;
            }
            settings.set_strv(key, entries);
            // The next edit must match the entry written by this one.
            original = updated;
        });
        this.model.append(row);
    }
}
