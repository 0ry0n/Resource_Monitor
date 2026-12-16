/*
 * Resource_Monitor is Copyright © 2018-2026 Giuseppe Silvestro
 *
 * This file is part of Resource_Monitor.
 *
 * Resource_Monitor is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * any later version.
 *
 * Resource_Monitor is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with Resource_Monitor. If not, see <http://www.gnu.org/licenses/>.
 */

import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {ResourceMonitor} from './panel/indicator.js';

const DASH_TO_PANEL_UUID = 'dash-to-panel@jderose9.github.com';

export default class ResourceMonitorExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._indicators = new Map();
        this._memoryAlerts = new Set();
        this._rebuildIdleId = 0;
        this._provider = null;
        this._settingsIds = ['extensionposition', 'displaymode'].map(key =>
            this._settings.connect(`changed::${key}`, () => this._queueRebuild())
        );
        this._monitorsId = Main.layoutManager.connect('monitors-changed', () => {
            if (this._settings.get_string('displaymode') === 'all') {
                this._queueRebuild();
            }
        });
        this._extensionsId = Main.extensionManager.connect(
            'extension-state-changed',
            (_manager, extension) => {
                if (
                    extension.uuid === DASH_TO_PANEL_UUID &&
                    this._settings.get_string('displaymode') === 'all'
                ) {
                    this._queueRebuild();
                }
            }
        );
        this._rebuild();
    }

    disable() {
        if (this._rebuildIdleId) {
            GLib.Source.remove(this._rebuildIdleId);
            this._rebuildIdleId = 0;
        }
        for (const id of this._settingsIds) {
            this._settings.disconnect(id);
        }
        Main.layoutManager.disconnect(this._monitorsId);
        Main.extensionManager.disconnect(this._extensionsId);
        this._watchProvider(null);
        this._destroyIndicators();
        this._memoryAlerts = null;
        this._settings = null;
    }

    _watchProvider(provider) {
        if (this._provider === provider) {
            return;
        }
        if (this._provider) {
            this._provider.disconnect(this._panelsId);
        }
        this._provider = provider;
        if (provider) {
            this._panelsId = provider.connect('panels-created', () => this._queueRebuild());
        }
    }

    // Monitor changes and Dash to Panel signals can arrive together.
    // Wait for the current batch of signals before reading the panel list.
    _queueRebuild() {
        if (this._rebuildIdleId) {
            return;
        }
        this._rebuildIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._rebuildIdleId = 0;
            this._rebuild();
            return GLib.SOURCE_REMOVE;
        });
    }

    _destroyIndicators() {
        // Disconnect each destroy handler so it cannot remove entries during iteration.
        for (const [indicator, id] of this._indicators) {
            indicator.disconnect(id);
            indicator.destroy();
        }
        this._indicators.clear();
    }

    _rebuild() {
        this._destroyIndicators();
        const allPanels = this._settings.get_string('displaymode') === 'all';
        const provider = allPanels ? global.dashToPanel : null;
        this._watchProvider(provider ?? null);
        // Dash to Panel can expose panel objects directly or wrap them in a panel property.
        const panels = new Set();
        for (const item of provider?.panels ?? []) {
            const panel = item.panel ?? item;
            if (typeof panel.addToStatusArea === 'function') {
                panels.add(panel);
            }
        }
        if (!panels.size) {
            panels.add(Main.panel);
        }

        const position = this._settings.get_string('extensionposition');
        const box = ['left', 'center', 'right'].includes(position) ? position : 'right';
        let index = 0;
        for (const panel of panels) {
            const indicator = new ResourceMonitor({
                settings: this._settings,
                memoryAlerts: this._memoryAlerts,
                openPreferences: () => this.openPreferences(),
                path: this.path,
                metadata: this.metadata,
            });
            // Dash to Panel may destroy its panel before the next rebuild.
            try {
                panel.addToStatusArea(
                    `${this.uuid}-${index++}`,
                    indicator,
                    box === 'left' ? -1 : 0,
                    box
                );
                const id = indicator.connect('destroy', () => this._indicators.delete(indicator));
                this._indicators.set(indicator, id);
            } catch (error) {
                indicator.destroy();
                console.error('[Resource_Monitor] Cannot add indicator to panel', error);
            }
        }
    }
}
