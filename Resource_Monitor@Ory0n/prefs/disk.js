import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {parseDiskEntry, serializeDiskEntry} from '../common.js';
import {addTextColumn, addToggleColumn, addNameColumn} from './helpers.js';
import {DeviceList} from './models.js';
import {scanDisks} from '../services/runtime.js';
import {PreferencesPage} from './widgets.js';

export class DiskPage extends PreferencesPage {
    build() {
        const page = this.createPage({
            name: 'disk',
            title: _('Disk'),
            iconName: 'resource-monitor-disk-space-symbolic',
            heading: _('Disk Preferences'),
            subtitle: _('Configure activity, space monitoring, and device selection'),
        });

        const commonGroup = this._createSettingsGroup(
            _('Common'),
            _('Configure shared disk settings for panel indicators')
        );
        this.addSwitch(
            commonGroup,
            'diskshowdevicename',
            _('Show Device Name'),
            _('Display the configured disk label in the panel')
        );
        page.add(commonGroup);

        const statsGroup = this._createSettingsGroup(
            _('Activity'),
            _('Configure disk activity indicators')
        );
        const stats = this.addSwitch(
            statsGroup,
            'diskstatsstatus',
            _('Show in Panel'),
            _('Show disk activity statistics in the panel')
        );
        this.addNumber(
            statsGroup,
            'diskstatswidth',
            _('Reserved Width'),
            _('Reserve a fixed amount of space for disk activity values'),
            stats
        );
        this.addChoice(
            statsGroup,
            'diskstatsmode',
            _('Aggregation'),
            _('Choose between a single combined value and per-device values'),
            [
                ['single', _('Combined')],
                ['multiple', _('Per Device')],
            ],
            stats
        );
        this.addChoice(
            statsGroup,
            'diskstatsunitmeasure',
            _('Scale'),
            this._appendDataScaleBaseHint(_('Choose how disk activity values are formatted')),
            this._getDataScaleOptions(),
            stats
        );
        this.addFormatting(
            statsGroup,
            'diskStats',
            stats,
            _('Choose how many decimal places are shown for disk activity'),
            10000
        );

        page.add(statsGroup);
        page.add(
            this.colorGroup(
                'diskstatscolors',
                _('Activity Colors'),
                _('Manage threshold colors for disk activity')
            )
        );

        const spaceGroup = this._createSettingsGroup(
            _('Space'),
            _('Configure disk space indicators')
        );
        const space = this.addSwitch(
            spaceGroup,
            'diskspacestatus',
            _('Show in Panel'),
            _('Show disk space usage in the panel')
        );
        this.addNumber(
            spaceGroup,
            'diskspacewidth',
            _('Reserved Width'),
            _('Reserve a fixed amount of space for disk space values'),
            space
        );
        this.addChoice(
            spaceGroup,
            'diskspaceunit',
            _('Value Format'),
            _('Choose between percentage and numeric values'),
            this._getNumericOrPercentOptions(),
            space
        );
        this.addChoice(
            spaceGroup,
            'diskspaceunitmeasure',
            _('Scale'),
            this._appendDataScaleBaseHint(_('Choose how numeric disk space values are formatted')),
            this._getDataScaleOptions(),
            space
        );
        this.addChoice(
            spaceGroup,
            'diskspacemonitor',
            _('Tracked Value'),
            _('Choose whether to monitor used or free space'),
            [
                ['used', _('Used Space')],
                ['free', _('Free Space')],
            ],
            space
        );
        this.addFormatting(
            spaceGroup,
            'diskSpace',
            space,
            _('Choose how many decimal places are shown for disk space values'),
            1000
        );

        page.add(spaceGroup);
        page.add(
            this.colorGroup(
                'diskspacecolors',
                _('Space Colors'),
                _('Manage threshold colors for disk space usage')
            )
        );

        const devicesGroup = this._createSettingsGroup(
            _('Devices'),
            _('Choose which disks to monitor')
        );
        const showAll = this.addSwitch(
            devicesGroup,
            'diskdevicesdisplayall',
            _('Show All Devices'),
            _('Include every detected device in the device list')
        );
        const view = this._createColumnView(null);
        addNameColumn(view);
        addTextColumn(view, _('Device'), 'device');
        addTextColumn(view, _('Mount Point'), 'mountPoint', true);
        addToggleColumn(view, _('Activity'), 'stats');
        // An unmounted device can still report activity, but it has no space reading.
        addToggleColumn(view, _('Space'), 'space', item => !!item.mountPoint);
        this._diskReadGeneration = 0;
        const rescan = () => this._readDiskDevices(view, showAll.active);
        showAll.connect('notify::active', rescan);
        rescan();
        devicesGroup.add(this._createColumnViewContainer(view));
        page.add(devicesGroup);

        return page;
    }

    async _readDiskDevices(view, loadAll) {
        // A second toggle of Show All Devices can start a scan before the first one finishes.
        const generation = ++this._diskReadGeneration;
        try {
            const {entries} = await scanDisks(this._ioCancellable, loadAll);
            if (this._ioCancellable.is_cancelled() || generation !== this._diskReadGeneration) {
                return;
            }
            const disks = new DeviceList(
                this._settings,
                'diskdeviceslist',
                parseDiskEntry,
                serializeDiskEntry
            );
            for (const {filesystem, stableId, mountPoint} of entries) {
                // A single device can have different settings for each mount point.
                const config = disks.saved.find(
                    disk =>
                        disk.mountPoint === mountPoint &&
                        (stableId && disk.stableId
                            ? disk.stableId === stableId
                            : disk.device === filesystem)
                );
                disks.append(
                    {
                        device: filesystem,
                        stableId,
                        mountPoint,
                        displayName: config?.displayName || filesystem,
                        stats: config?.stats ?? false,
                        space: config?.space ?? false,
                    },
                    config
                );
            }
            view.model.set_model(disks.model);
        } catch (error) {
            if (!this._ioCancellable.is_cancelled()) {
                console.error('[Resource_Monitor] Cannot scan disks', error);
            }
        }
    }
}
