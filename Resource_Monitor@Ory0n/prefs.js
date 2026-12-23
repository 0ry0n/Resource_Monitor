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

import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk?version=4.0';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {discoverGpus} from './prefs/devices.js';
import {GlobalPage} from './prefs/global.js';
import {CpuPage} from './prefs/cpu.js';
import {MemoryPage} from './prefs/memory.js';
import {PressurePage} from './prefs/pressure.js';
import {NetPage} from './prefs/net.js';
import {DiskPage} from './prefs/disk.js';
import {ThermalPage} from './prefs/thermal.js';
import {GpuPage} from './prefs/gpu.js';

export default class ResourceMonitorExtensionPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const cancellable = new Gio.Cancellable();
        const display = Gdk.Display.get_default();
        const theme = Gtk.IconTheme.get_for_display(display);
        const icons = this.dir.get_child('icons').get_path();
        // The icon theme belongs to the display. Remove only paths this window added.
        const addedIcons = !theme.get_search_path().includes(icons);
        if (addedIcons) {
            theme.add_search_path(icons);
        }

        const provider = new Gtk.CssProvider();
        provider.load_from_path(this.dir.get_child('prefs.css').get_path());
        Gtk.StyleContext.add_provider_for_display(
            display,
            provider,
            Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION
        );
        window.add_css_class('resource-monitor-preferences');
        window.set_title(this.metadata.name);
        window.set_search_enabled(true);

        // Both the GPU and Temperature pages consume the same discovery promise.
        const gpus = discoverGpus(cancellable).catch(error => {
            if (!cancellable.is_cancelled()) {
                console.error('[Resource_Monitor] GPU discovery failed', error);
            }
            return {devices: [], error};
        });

        window.connect('close-request', () => {
            // Stop pending scans before their callbacks can update widgets in the closing window.
            cancellable.cancel();
            if (addedIcons) {
                const paths = theme.get_search_path().filter(path => path !== icons);
                theme.set_search_path(paths);
            }
            Gtk.StyleContext.remove_provider_for_display(display, provider);
            return false;
        });

        window.add(new GlobalPage(settings, cancellable).build());
        window.add(new CpuPage(settings, cancellable).build());
        window.add(new MemoryPage(settings, cancellable).build('ram'));
        window.add(new PressurePage(settings, cancellable).build());
        window.add(new MemoryPage(settings, cancellable).build('swap'));
        window.add(new DiskPage(settings, cancellable).build());
        window.add(new NetPage(settings, cancellable).build());
        window.add(new ThermalPage(settings, cancellable).build(gpus));
        window.add(new GpuPage(settings, cancellable).build(gpus));
    }
}
