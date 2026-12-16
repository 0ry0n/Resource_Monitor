import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {PreferencesPage} from './widgets.js';

export class MemoryPage extends PreferencesPage {
    build(id) {
        const swap = id === 'swap';
        const page = this.createPage({
            name: id,
            title: swap ? _('Swap') : _('RAM'),
            iconName: `resource-monitor-${id}-symbolic`,
            heading: swap ? _('Swap Preferences') : _('RAM Preferences'),
            subtitle: swap
                ? _('Configure swap metrics, scale, and low-swap alerts')
                : _('Configure memory metrics, scale, and alert thresholds'),
        });

        const monitorGroup = this._createSettingsGroup(
            swap ? _('Swap') : _('Memory'),
            swap
                ? _('Configure how swap usage is shown in the panel')
                : _('Configure how RAM usage is shown in the panel')
        );
        const display = this.addSwitch(
            monitorGroup,
            id + 'status',
            _('Show in Panel'),
            swap ? _('Show swap usage in the panel') : _('Show RAM usage in the panel')
        );
        this.addNumber(
            monitorGroup,
            id + 'width',
            _('Reserved Width'),
            swap
                ? _('Reserve a fixed amount of space for the swap value')
                : _('Reserve a fixed amount of space for the RAM value'),
            display
        );
        this.addChoice(
            monitorGroup,
            id + 'unit',
            _('Value Format'),
            _('Choose between percentage and numeric values'),
            this._getNumericOrPercentOptions(),
            display
        );
        this.addChoice(
            monitorGroup,
            id + 'unitmeasure',
            _('Scale'),
            this._appendDataScaleBaseHint(
                swap
                    ? _('Choose how numeric swap values are formatted')
                    : _('Choose how numeric RAM values are formatted')
            ),
            this._getDataScaleOptions(),
            display
        );
        this.addChoice(
            monitorGroup,
            id + 'monitor',
            _('Tracked Value'),
            swap
                ? _('Choose whether to monitor used or free swap')
                : _('Choose whether to monitor used or free memory'),
            this._getMemoryMonitorOptions(),
            display
        );
        this.addFormatting(
            monitorGroup,
            id,
            display,
            swap
                ? _('Choose how many decimal places are shown for swap values')
                : _('Choose how many decimal places are shown for RAM values'),
            1000
        );

        page.add(monitorGroup);
        page.add(
            this.colorGroup(
                id + 'colors',
                swap ? _('Swap Colors') : _('Memory Colors'),
                swap
                    ? _('Manage threshold colors for swap usage')
                    : _('Manage threshold colors for RAM usage')
            )
        );

        // Alerts always use the available percentage, even when the panel shows used memory.
        const alertGroup = this._createSettingsGroup(
            _('Alert'),
            swap
                ? _('Configure the low-swap warning threshold')
                : _('Configure the low-memory warning threshold')
        );
        const alert = this.addSwitch(
            alertGroup,
            id + 'alert',
            _('Enable Alert'),
            swap
                ? _('Show a notification when available swap drops below the configured limit')
                : _('Show a notification when available memory drops below the configured limit'),
            display
        );
        const threshold = this.addNumber(
            alertGroup,
            id + 'alertthreshold',
            _('Threshold'),
            swap
                ? _('Trigger the alert when free swap is lower than this percentage')
                : _('Show an alert when available memory falls below this percentage')
        );
        const syncThreshold = () => {
            threshold.sensitive = display.active && alert.active;
        };
        display.connect('notify::active', syncThreshold);
        alert.connect('notify::active', syncThreshold);
        syncThreshold();
        page.add(alertGroup);

        return page;
    }
}
