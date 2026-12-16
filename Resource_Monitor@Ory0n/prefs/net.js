import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {PreferencesPage} from './widgets.js';

export class NetPage extends PreferencesPage {
    build() {
        const page = this.createPage({
            name: 'net',
            title: _('Network'),
            iconName: 'resource-monitor-network-symbolic',
            heading: _('Network Preferences'),
            subtitle: _('Configure throughput units and per-interface indicators'),
        });

        const commonGroup = this._createSettingsGroup(
            _('Common'),
            _('Configure shared network display settings')
        );
        this.addSwitch(
            commonGroup,
            'netautohidestatus',
            _('Auto-Hide Inactive'),
            _('Hide interfaces that do not have an active NetworkManager connection')
        );
        this.addChoice(
            commonGroup,
            'netunit',
            _('Base Unit'),
            _('Choose whether throughput is displayed in bytes or bits'),
            [
                ['bytes', _('B/s')],
                ['bits', _('b/s')],
            ]
        );
        this.addChoice(
            commonGroup,
            'netunitmeasure',
            _('Scale'),
            this._appendDataScaleBaseHint(_('Choose how network throughput values are formatted')),
            [
                ['auto', _('Automatic')],
                ['b', _('Base Unit')],
                ['k', _('Kilo')],
                ['m', _('Mega')],
                ['g', _('Giga')],
                ['t', _('Tera')],
            ]
        );
        page.add(commonGroup);

        // Ethernet and Wi-Fi share units but keep separate formatting and color rules.
        for (const id of ['netEth', 'netWlan']) {
            const wifi = id === 'netWlan';
            const prefix = id.toLowerCase();
            const group = this._createSettingsGroup(
                wifi ? _('Wi-Fi') : _('Ethernet'),
                wifi
                    ? _('Configure how Wi-Fi traffic is shown in the panel')
                    : _('Configure how wired traffic is shown in the panel')
            );
            const display = this.addSwitch(
                group,
                prefix + 'status',
                _('Show in Panel'),
                wifi
                    ? _('Show Wi-Fi traffic in the panel')
                    : _('Show Ethernet traffic in the panel')
            );
            this.addNumber(
                group,
                prefix + 'width',
                _('Reserved Width'),
                wifi
                    ? _('Reserve a fixed amount of space for Wi-Fi throughput')
                    : _('Reserve a fixed amount of space for Ethernet throughput'),
                display
            );
            this.addFormatting(
                group,
                id,
                display,
                wifi
                    ? _('Choose how many decimal places are shown for Wi-Fi throughput')
                    : _('Choose how many decimal places are shown for Ethernet throughput'),
                10000
            );
            page.add(group);
            page.add(
                this.colorGroup(
                    prefix + 'colors',
                    wifi ? _('Wi-Fi Colors') : _('Ethernet Colors'),
                    wifi
                        ? _('Manage threshold colors for Wi-Fi throughput')
                        : _('Manage threshold colors for Ethernet throughput')
                )
            );
        }

        return page;
    }
}
