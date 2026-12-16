import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk?version=4.0';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {makeColors} from './helpers.js';

export class PreferencesPage {
    constructor(settings, cancellable) {
        this._settings = settings;
        this._ioCancellable = cancellable;
    }

    _createActionRow(title, subtitle, suffix) {
        const row = new Adw.ActionRow({
            title,
            subtitle,
        });

        row.add_suffix(suffix);
        row.set_activatable_widget(suffix);

        return row;
    }

    createPage({name, title, iconName, heading, subtitle}) {
        const page = new Adw.PreferencesPage({name, title, icon_name: iconName});
        const intro = new Adw.PreferencesGroup({
            margin_start: 10,
            margin_end: 10,
        });
        const row = new Adw.ActionRow({
            title: heading,
            subtitle,
            activatable: false,
            selectable: false,
        });
        row.add_css_class('resource-monitor-page-intro');
        row.add_prefix(
            new Gtk.Image({
                icon_name: iconName,
                pixel_size: 28,
                valign: Gtk.Align.CENTER,
            })
        );
        intro.add(row);
        page.add(intro);
        return page;
    }

    _createSettingsGroup(title, description = null) {
        return new Adw.PreferencesGroup({
            title,
            description,
            margin_start: 10,
            margin_end: 10,
        });
    }

    _addRow(group, row, controller) {
        if (controller) {
            // Initialize sensitivity immediately, even if the controller never changes.
            controller.bind_property('active', row, 'sensitive', GObject.BindingFlags.SYNC_CREATE);
        }
        group.add(row);
    }

    addSwitch(group, key, title, subtitle, controller = null) {
        const row = new Adw.SwitchRow({title, subtitle});
        this._settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
        this._addRow(group, row, controller);
        return row;
    }

    addNumber(group, key, title, subtitle, controller = null, range = null) {
        // Read the limits from the schema unless the caller supplies a metric-specific range.
        if (!range) {
            const schemaKey = this._settings.settings_schema.get_key(key);
            [, range] = schemaKey.get_range().recursiveUnpack();
        }
        const [lower, upper] = range;
        const adjustment = new Gtk.Adjustment({
            lower,
            upper,
            step_increment: 1,
            page_increment: upper > 100 ? 10 : 1,
        });
        const row = new Adw.SpinRow({title, subtitle, adjustment, numeric: true});
        this._settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
        this._addRow(group, row, controller);
        return row;
    }

    addChoice(group, key, title, subtitle, items, controller = null) {
        const combo = this._createComboBox(items);
        // Store stable IDs so translated labels and their order can change freely.
        this._settings.bind(key, combo, 'active-id', Gio.SettingsBindFlags.DEFAULT);
        const row = this._createActionRow(title, subtitle, combo);
        this._addRow(group, row, controller);
        return combo;
    }

    _createComboBox(items) {
        const widget = new Gtk.ComboBoxText({
            valign: Gtk.Align.CENTER,
        });

        for (const [id, label] of items) {
            widget.append(id, label);
        }

        return widget;
    }

    _getNumericOrPercentOptions() {
        return [
            ['numeric', _('Numeric')],
            ['perc', '%'],
        ];
    }

    _getDataScaleOptions() {
        return [
            ['auto', _('Automatic')],
            ['k', _('Kilo')],
            ['m', _('Mega')],
            ['g', _('Giga')],
            ['t', _('Tera')],
        ];
    }

    _getMemoryMonitorOptions() {
        return [
            ['used', _('Used Memory')],
            ['free', _('Free Memory')],
        ];
    }

    addFormatting(group, id, display, subtitle, stepUpper) {
        const prefix = id.toLowerCase();
        this.addNumber(group, prefix + 'decimals', _('Decimal Places'), subtitle, display);
        const mode = this.addChoice(
            group,
            prefix + 'rendermode',
            _('Rounding Mode'),
            _('Show values with the selected decimal places, or round down to fixed steps'),
            [
                ['precise', _('Precise')],
                ['step', _('Step')],
            ],
            display
        );
        const step = this.addNumber(
            group,
            prefix + 'renderstep',
            _('Step Size'),
            _('Round down to multiples of this value in step mode'),
            null,
            [1, stepUpper]
        );
        const sync = () => {
            step.sensitive = display.active && mode.get_active_id() === 'step';
        };
        display.connect('notify::active', sync);
        mode.connect('changed', sync);
        sync();
    }

    _appendDataScaleBaseHint(text) {
        const base = this._settings.get_string('datascalebase');
        const label = base === 'binary' ? _('IEC (1024)') : _('SI (1000)');
        return `${text} ${_('Current unit base: %s').format(label)}`;
    }

    _createListBox() {
        return new Gtk.ListBox({
            selection_mode: Gtk.SelectionMode.NONE,
            hexpand: true,
        });
    }

    _createColumnView(model) {
        return new Gtk.ColumnView({
            model: new Gtk.NoSelection({model}),
            hexpand: true,
            vexpand: true,
            reorderable: false,
            show_column_separators: true,
        });
    }

    _wrapList(list) {
        list.add_css_class('boxed-list');
        list.add_css_class('resource-monitor-list');
        const box = new Gtk.Box({
            orientation: Gtk.Orientation.VERTICAL,
            hexpand: true,
        });
        box.add_css_class('embedded-widget');
        box.append(list);
        return box;
    }

    _createColumnViewContainer(view) {
        const container = new Gtk.ScrolledWindow({
            hscrollbar_policy: Gtk.PolicyType.AUTOMATIC,
            vscrollbar_policy: Gtk.PolicyType.AUTOMATIC,
            min_content_height: 240,
            hexpand: true,
            vexpand: true,
            has_frame: true,
        });
        container.add_css_class('embedded-widget');
        view.add_css_class('resource-monitor-column-view');
        container.set_child(view);
        return container;
    }

    colorGroup(key, title, description) {
        const listbox = this._createListBox();
        const addButton = new Gtk.Button({
            icon_name: 'resource-monitor-add-symbolic',
            tooltip_text: _('Add Threshold'),
            valign: Gtk.Align.CENTER,
        });
        makeColors(this._settings, key, listbox, addButton);
        const group = this._createSettingsGroup(title, description);

        group.add(
            this._createActionRow(
                _('Threshold Colors'),
                _(
                    'Rules are matched from the highest threshold downward. Values that do not go higher than any threshold keep the default color.'
                ),
                addButton
            )
        );
        const expander = new Adw.ExpanderRow({
            title: _('Threshold Rules'),
            subtitle: _('Expand to manage thresholds and colors for this metric'),
        });
        expander.add_row(this._wrapList(listbox));
        addButton.connect('clicked', () => {
            expander.expanded = true;
        });
        group.add(expander);

        return group;
    }
}
