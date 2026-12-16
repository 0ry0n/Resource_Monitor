import Gtk from 'gi://Gtk?version=4.0';
import Gdk from 'gi://Gdk?version=4.0';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {parseColorEntry} from '../common.js';

export function makeColors(settings, key, list, addButton) {
    const entries = settings.get_strv(key).map(raw => ({raw, rule: parseColorEntry(raw)}));
    const save = () =>
        settings.set_strv(
            key,
            entries.map(entry => entry.raw)
        );

    function addRow(entry) {
        const {threshold, red, green, blue} = entry.rule;
        const row = new Gtk.ListBoxRow();
        const box = new Gtk.Box({spacing: 8, valign: Gtk.Align.CENTER});
        const preview = new Gtk.Label();
        preview.add_css_class('resource-monitor-threshold-preview');
        const input = new Gtk.Entry({
            input_purpose: Gtk.InputPurpose.NUMBER,
            text: String(threshold),
            width_chars: 7,
            margin_end: 8,
        });
        const color = new Gtk.ColorButton({
            rgba: new Gdk.RGBA({red, green, blue, alpha: 1}),
            margin_end: 8,
        });
        const remove = new Gtk.Button({
            icon_name: 'resource-monitor-delete-symbolic',
            tooltip_text: _('Remove Threshold'),
        });

        function showPreview() {
            const rgba = color.get_rgba();
            const hex = [rgba.red, rgba.green, rgba.blue]
                .map(c =>
                    Math.round(c * 255)
                        .toString(16)
                        .padStart(2, '0')
                )
                .join('');
            preview.set_markup(`<span foreground="#${hex}">${_('Preview')}</span>`);
        }

        function update() {
            const value = Number(input.text);
            // Leave the saved rule intact while the user is typing an incomplete number.
            if (!input.text.trim() || !Number.isFinite(value)) {
                return;
            }
            const rgba = color.get_rgba();
            entry.raw = [value, rgba.red, rgba.green, rgba.blue].join(' ');
            save();
        }

        showPreview();
        input.connect('changed', update);
        color.connect('color-set', () => {
            showPreview();
            update();
        });
        remove.connect('clicked', () => {
            entries.splice(entries.indexOf(entry), 1);
            list.remove(row);
            save();
        });

        box.append(preview);
        box.append(
            new Gtk.Label({
                label: _('Above'),
                hexpand: true,
                halign: Gtk.Align.START,
            })
        );
        box.append(input);
        box.append(color);
        box.append(remove);
        row.child = box;
        list.append(row);
    }

    // Sort the visible rows only. Preserve unedited entries and their stored order.
    entries
        .filter(e => e.rule)
        .sort((a, b) => a.rule.threshold - b.rule.threshold)
        .forEach(addRow);
    addButton.connect('clicked', () => {
        const raw = [0, 224 / 255, 27 / 255, 36 / 255].join(' ');
        const entry = {raw, rule: parseColorEntry(raw)};
        entries.push(entry);
        addRow(entry);
        save();
    });
}

// GTK reuses cells. Create widgets once in setup and populate them on each bind.
// Signal handlers must look up the current item, which can be null during teardown.
export function addTextColumn(view, title, field, expand = false) {
    const factory = new Gtk.SignalListItemFactory();
    factory.connect('setup', (_factory, row) =>
        row.set_child(new Gtk.Label({halign: Gtk.Align.START}))
    );
    factory.connect('bind', (_factory, row) => row.get_child().set_text(row.get_item()[field]));
    view.append_column(new Gtk.ColumnViewColumn({title, factory, resizable: true, expand}));
}

export function addNameColumn(view) {
    const factory = new Gtk.SignalListItemFactory();
    factory.connect('setup', (_factory, row) => {
        const entry = new Gtk.Entry();
        entry.connect('notify::text', () => row.get_item()?.edit('displayName', entry.text));
        row.set_child(entry);
    });
    factory.connect('bind', (_factory, row) => {
        row.get_child().text = row.get_item().displayName;
    });
    view.append_column(
        new Gtk.ColumnViewColumn({
            title: _('Display Name'),
            factory,
            resizable: true,
            expand: true,
        })
    );
}

export function addToggleColumn(view, title, field, sensitive = null) {
    const factory = new Gtk.SignalListItemFactory();
    factory.connect('setup', (_factory, row) => {
        const toggle = new Gtk.CheckButton({halign: Gtk.Align.CENTER});
        toggle.connect('toggled', () => row.get_item()?.edit(field, toggle.active));
        row.set_child(toggle);
    });
    factory.connect('bind', (_factory, row) => {
        const item = row.get_item();
        const toggle = row.get_child();
        toggle.active = item[field];
        toggle.sensitive = sensitive ? sensitive(item) : true;
    });
    view.append_column(
        new Gtk.ColumnViewColumn({
            title,
            factory,
            resizable: true,
            fixed_width: 110,
        })
    );
}
