import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk?version=4.0';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {getMonitorApps, readItemsPosition} from '../common.js';
import {PreferencesPage} from './widgets.js';

export class GlobalPage extends PreferencesPage {
    build() {
        const page = this.createPage({
            name: 'global',
            title: _('General'),
            iconName: 'resource-monitor-global-symbolic',
            heading: _('General Preferences'),
            subtitle: _(
                'Control panel placement, interaction behavior, and shared formatting options'
            ),
        });

        const behaviorGroup = this._createSettingsGroup(
            _('Behavior'),
            _('Choose how the indicator behaves in GNOME Shell')
        );
        this.addNumber(
            behaviorGroup,
            'refreshtime',
            _('Refresh Interval'),
            _('Controls how often resource values are updated')
        );
        this.addChoice(
            behaviorGroup,
            'extensionposition',
            _('Panel Position'),
            _('Choose where the indicator appears in the panel'),
            [
                ['left', _('Left')],
                ['center', _('Center')],
                ['right', _('Right')],
            ]
        );
        this.addChoice(
            behaviorGroup,
            'displaymode',
            _('Display Mode'),
            _(
                'Show the indicator only on the primary panel or mirror it on every Dash to Panel panel'
            ),
            [
                ['primary', _('Primary Panel Only')],
                ['all', _('All Panels (Requires Dash to Panel)')],
            ]
        );
        this.addSwitch(
            behaviorGroup,
            'rightclickstatus',
            _('Open Preferences on Right-Click'),
            _('Open the preferences window when the indicator is right-clicked')
        );
        page.add(behaviorGroup);

        const appearanceGroup = this._createSettingsGroup(
            _('Appearance'),
            _('Adjust how values are formatted and shown in the panel')
        );
        this.addChoice(
            appearanceGroup,
            'datascalebase',
            _('Data Unit Base'),
            _('Choose whether data units use SI (1000) or IEC (1024) scaling'),
            [
                ['decimal', _('SI (1000)')],
                ['binary', _('IEC (1024)')],
            ]
        );
        const icons = this.addSwitch(
            appearanceGroup,
            'iconsstatus',
            _('Show Icons'),
            _('Display symbolic icons next to monitored resources')
        );
        this.addChoice(
            appearanceGroup,
            'iconsposition',
            _('Icon Position'),
            _('Choose whether icons appear before or after the values'),
            [
                ['left', _('Left')],
                ['right', _('Right')],
            ],
            icons
        );
        this.addChoice(
            appearanceGroup,
            'secondaryseparatorstyle',
            _('Secondary Metrics Separator'),
            _('Choose how secondary metrics are separated in the panel'),
            [
                ['dot', _('Dot')],
                ['slash', _('Slash')],
                ['brackets', _('Square Brackets')],
            ]
        );
        page.add(appearanceGroup);

        const launchGroup = this._createSettingsGroup(
            _('Launch Action'),
            _('Choose what happens when you left-click the indicator')
        );
        const monitors = getMonitorApps(id => Gio.DesktopAppInfo.new(id));
        const automatic = monitors.get('auto');
        const action = new Gtk.ComboBoxText({valign: Gtk.Align.CENTER});
        const label = _('Automatic');
        action.append('auto', automatic ? `${label} (${automatic.get_display_name()})` : label);
        for (const [id, app] of monitors) {
            if (id !== 'auto' && app) {
                action.append(id, app.get_display_name());
            }
        }
        action.append('custom', _('Custom Command'));
        launchGroup.add(
            this._createActionRow(
                _('Left-Click Action'),
                _('Choose which app or command runs on left-click'),
                action
            )
        );
        const command = new Gtk.Entry({
            input_purpose: Gtk.InputPurpose.TERMINAL,
            width_chars: 28,
            hexpand: true,
        });
        launchGroup.add(
            this._createActionRow(
                _('Custom Command'),
                _('Used when Left-Click Action is set to Custom Command'),
                command
            )
        );
        this._bindLaunchAction(action, command, monitors);
        page.add(launchGroup);

        const orderingGroup = this._createSettingsGroup(
            _('Resource Order'),
            _('Reorder the resources shown in the panel')
        );
        orderingGroup.add(this._wrapList(this._orderList()));
        page.add(orderingGroup);

        return page;
    }

    _bindLaunchAction(action, command, monitors) {
        const settings = this._settings;
        // Remember the last custom command even while a preset is active.
        const active = settings.get_string('leftclickstatus');
        const saved = settings.get_string('customleftclickstatus');
        const preset = monitors.has(active);
        if (preset) {
            action.set_active_id(monitors.get(active) ? active : 'auto');
        } else {
            action.set_active_id('custom');
        }
        if (saved && saved !== 'custom-program') {
            command.text = saved;
        } else if (!preset && active !== 'custom-program') {
            command.text = active;
        } else {
            command.text = '';
        }
        command.sensitive = !preset;
        // Connect after initialization so opening preferences never saves a fallback choice.
        action.connect('changed', () => {
            const selected = action.get_active_id();
            command.sensitive = selected === 'custom';
            settings.set_string('leftclickstatus', command.sensitive ? command.text : selected);
        });
        command.connect('changed', () => {
            settings.set_string('customleftclickstatus', command.text);
            if (action.get_active_id() === 'custom') {
                settings.set_string('leftclickstatus', command.text);
            }
        });
    }

    _orderList() {
        const list = this._createListBox();
        const items = readItemsPosition(this._settings);
        const labels = {
            cpu: _('CPU'),
            ram: _('RAM'),
            pressure: _('Pressure'),
            swap: _('Swap'),
            stats: _('Disk Activity'),
            space: _('Disk Space'),
            eth: _('Ethernet'),
            wlan: _('Wi-Fi'),
            gpu: _('GPU'),
        };
        const diskIcons = {stats: 'disk-stats', space: 'disk-space'};
        for (const element of items) {
            const iconName = labels[element] ? (diskIcons[element] ?? element) : 'global';
            const row = new Gtk.ListBoxRow();
            row.add_css_class('resource-monitor-reorder-row');
            const box = new Gtk.Box({spacing: 8});
            const label = new Gtk.Label({
                label: labels[element] ?? element,
                hexpand: true,
                halign: Gtk.Align.START,
            });
            label.add_css_class('resource-monitor-reorder-label');
            const icon = new Gtk.Image({
                icon_name: `resource-monitor-${iconName}-symbolic`,
                pixel_size: 16,
                valign: Gtk.Align.CENTER,
            });
            icon.add_css_class('resource-monitor-reorder-icon');
            box.append(icon);
            box.append(label);
            for (const [direction, offset, tooltip] of [
                ['up', -1, _('Move Up')],
                ['down', 1, _('Move Down')],
            ]) {
                const button = new Gtk.Button({
                    icon_name: `resource-monitor-${direction}-symbolic`,
                    tooltip_text: tooltip,
                    valign: Gtk.Align.CENTER,
                });
                button.add_css_class('flat');
                button.add_css_class('resource-monitor-reorder-button');
                button.connect('clicked', () => {
                    // Previous moves may have changed the row index since the button was created.
                    const from = row.get_index();
                    const to = from + offset;
                    if (to < 0 || to >= items.length) {
                        return;
                    }
                    [items[from], items[to]] = [items[to], items[from]];
                    list.remove(row);
                    list.insert(row, to);
                    this._settings.set_strv('itemsposition', items);
                });
                box.append(button);
            }
            row.child = box;
            list.append(row);
        }
        return list;
    }
}
