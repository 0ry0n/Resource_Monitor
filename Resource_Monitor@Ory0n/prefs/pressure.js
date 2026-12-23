import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk?version=4.0';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {PreferencesPage} from './widgets.js';

export class PressurePage extends PreferencesPage {
    build() {
        const page = this.createPage({
            name: 'pressure',
            title: _('Pressure'),
            iconName: 'resource-monitor-pressure-symbolic',
            heading: _('Pressure Preferences'),
            subtitle: _('Configure pressure readings for memory, CPU, and disk I/O'),
        });

        const group = this._createSettingsGroup(
            _('Pressure'),
            _('Configure how system pressure is shown in the panel')
        );
        const display = this.addSwitch(
            group,
            'pressurestatus',
            _('Show in Panel'),
            _('Show system pressure in the panel')
        );
        this.addSwitch(
            group,
            'pressureautohide',
            _('Hide Value Below Threshold'),
            _('Show only the icon when no source exceeds a threshold and icons are enabled'),
            display
        );
        this.addChoice(
            group,
            'pressuremeasurement',
            _('Measurement'),
            _('Choose the time period used to calculate pressure'),
            [
                ['interval', _('Since Last Refresh')],
                ['avg10', _('10-Second Average')],
            ],
            display
        );
        this.addNumber(
            group,
            'pressurewidth',
            _('Reserved Width'),
            _('Reserve a fixed amount of space for the pressure value'),
            display
        );
        this.addFormatting(
            group,
            'pressure',
            display,
            _('Choose how many decimal places are shown for pressure'),
            100
        );
        page.add(group);

        const sources = this._createSettingsGroup(
            _('Sources'),
            _('Choose which resources to monitor. Leave a prefix empty to show only the value.')
        );
        for (const [key, title] of [
            ['pressurememory', _('Memory')],
            ['pressurecpu', _('CPU')],
            ['pressureio', _('Disk')],
        ]) {
            const row = this.addSwitch(sources, key, title, '', display);
            const prefix = new Gtk.Entry({
                valign: Gtk.Align.CENTER,
                width_chars: 8,
                max_length: 8,
                tooltip_text: _('Panel Prefix'),
            });
            this._settings.bind(
                key + 'prefix',
                prefix,
                'text',
                Gio.SettingsBindFlags.NO_SENSITIVITY
            );
            this._settings.bind(key, prefix, 'sensitive', Gio.SettingsBindFlags.GET);
            row.add_suffix(prefix);
        }
        page.add(sources);

        page.add(
            this.colorGroup(
                'pressurememorycolors',
                _('Memory Pressure Colors'),
                _('Manage threshold colors for memory pressure')
            )
        );
        page.add(
            this.colorGroup(
                'pressurecpucolors',
                _('CPU Pressure Colors'),
                _('Manage threshold colors for CPU pressure')
            )
        );
        page.add(
            this.colorGroup(
                'pressureiocolors',
                _('Disk Pressure Colors'),
                _('Manage threshold colors for disk I/O pressure')
            )
        );
        return page;
    }
}
