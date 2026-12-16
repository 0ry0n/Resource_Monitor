import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {PreferencesPage} from './widgets.js';

export class CpuPage extends PreferencesPage {
    build() {
        const page = this.createPage({
            name: 'cpu',
            title: _('CPU'),
            iconName: 'resource-monitor-cpu-symbolic',
            heading: _('CPU Preferences'),
            subtitle: _('Configure CPU usage, frequency, and load average indicators'),
        });

        // Usage, frequency and load share a panel icon but each has its own visibility switch.
        const usageGroup = this._createSettingsGroup(
            _('Usage'),
            _('Configure how CPU usage is shown in the panel')
        );
        const usage = this.addSwitch(
            usageGroup,
            'cpustatus',
            _('Show in Panel'),
            _('Show CPU usage in the panel')
        );
        this.addNumber(
            usageGroup,
            'cpuwidth',
            _('Reserved Width'),
            _('Reserve a fixed amount of space for the CPU value'),
            usage
        );
        this.addFormatting(
            usageGroup,
            'cpu',
            usage,
            _('Choose how many decimal places are shown for CPU usage'),
            100
        );

        page.add(usageGroup);
        page.add(
            this.colorGroup(
                'cpucolors',
                _('Usage Colors'),
                _('Manage threshold colors for CPU usage')
            )
        );

        const frequencyGroup = this._createSettingsGroup(
            _('Frequency'),
            _('Configure how CPU frequency is shown in the panel')
        );
        const frequency = this.addSwitch(
            frequencyGroup,
            'cpufrequencystatus',
            _('Show in Panel'),
            _('Show the current CPU frequency in the panel')
        );
        this.addNumber(
            frequencyGroup,
            'cpufrequencywidth',
            _('Reserved Width'),
            _('Reserve a fixed amount of space for the frequency value'),
            frequency
        );
        this.addChoice(
            frequencyGroup,
            'cpufrequencyunitmeasure',
            _('Scale'),
            _('Choose how CPU frequency values are scaled'),
            [
                ['auto', _('Automatic')],
                ['k', _('kHz')],
                ['m', _('MHz')],
                ['g', _('GHz')],
            ],
            frequency
        );
        this.addFormatting(
            frequencyGroup,
            'cpuFrequency',
            frequency,
            _('Choose how many decimal places are shown for CPU frequency'),
            10000
        );

        page.add(frequencyGroup);
        page.add(
            this.colorGroup(
                'cpufrequencycolors',
                _('Frequency Colors'),
                _('Manage threshold colors for CPU frequency')
            )
        );

        const loadAverageGroup = this._createSettingsGroup(
            _('Load Average'),
            _('Configure how system load average is shown in the panel')
        );
        const load = this.addSwitch(
            loadAverageGroup,
            'cpuloadaveragestatus',
            _('Show in Panel'),
            _('Show the load average in the panel')
        );
        this.addNumber(
            loadAverageGroup,
            'cpuloadaveragewidth',
            _('Reserved Width'),
            _('Reserve a fixed amount of space for the load average value'),
            load
        );
        this.addFormatting(
            loadAverageGroup,
            'cpuLoadAverage',
            load,
            _('Choose how many decimal places are shown for load average'),
            100
        );

        page.add(loadAverageGroup);
        page.add(
            this.colorGroup(
                'cpuloadaveragecolors',
                _('Load Average Colors'),
                _('Manage threshold colors for load average')
            )
        );

        return page;
    }
}
