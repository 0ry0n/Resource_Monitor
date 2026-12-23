// Shell and preferences exchange device selections as versioned JSON strings in GSettings.
const SETTINGS_ENTRY_VERSION = 2;

function _serialize(type, payload) {
    return JSON.stringify({
        version: SETTINGS_ENTRY_VERSION,
        type,
        ...payload,
    });
}

function _parseJsonEntry(serialized, type) {
    const parsed = JSON.parse(serialized);
    if (!parsed || parsed.version !== SETTINGS_ENTRY_VERSION || parsed.type !== type) {
        throw new Error(`Unsupported ${type} entry version or type.`);
    }

    return parsed;
}

// Skip malformed entries individually so the remaining selections still work.
export function parseSettingsArray(settings, key, parser) {
    return settings
        .get_strv(key)
        .map(entry => {
            try {
                return parser(entry);
            } catch (error) {
                console.error(
                    `[Resource_Monitor] Error parsing settings entry for ${key}: ${error.message}`
                );
                return null;
            }
        })
        .filter(Boolean);
}

export function serializeDiskEntry({
    device,
    stableId = '',
    mountPoint = '',
    stats = false,
    space = false,
    displayName = '',
}) {
    return _serialize('disk', {
        device,
        stableId,
        mountPoint,
        stats: Boolean(stats),
        space: Boolean(space),
        displayName,
    });
}

export function parseDiskEntry(serialized) {
    const parsed = _parseJsonEntry(serialized, 'disk');
    const device = parsed.device ?? '';

    return {
        device,
        stableId: parsed.stableId ?? '',
        mountPoint: parsed.mountPoint ?? '',
        stats: parsed.stats === true,
        space: parsed.space === true,
        displayName: parsed.displayName || device,
    };
}

export function serializeThermalCpuEntry({name, monitor = false, path = ''}) {
    return _serialize('thermal-cpu', {
        name,
        monitor: Boolean(monitor),
        path,
    });
}

export function parseThermalCpuEntry(serialized) {
    const parsed = _parseJsonEntry(serialized, 'thermal-cpu');

    return {
        name: parsed.name ?? '',
        monitor: parsed.monitor === true,
        path: parsed.path ?? '',
    };
}

export function serializeThermalGpuEntry({device, name, monitor = false}) {
    return _serialize('thermal-gpu', {
        device,
        name,
        monitor: Boolean(monitor),
    });
}

export function parseThermalGpuEntry(serialized) {
    const parsed = _parseJsonEntry(serialized, 'thermal-gpu');

    return {
        device: parsed.device ?? '',
        name: parsed.name ?? '',
        monitor: parsed.monitor === true,
    };
}

export function serializeGpuEntry({device, name, usage = false, memory = false, displayName = ''}) {
    return _serialize('gpu', {
        device,
        name,
        usage: Boolean(usage),
        memory: Boolean(memory),
        displayName,
    });
}

export function parseGpuEntry(serialized) {
    const parsed = _parseJsonEntry(serialized, 'gpu');
    const name = parsed.name ?? '';

    return {
        device: parsed.device ?? '',
        name,
        usage: parsed.usage === true,
        memory: parsed.memory === true,
        displayName: parsed.displayName || name,
    };
}

export function parseColorEntry(text) {
    const values = text.trim().split(/\s+/).map(Number);
    if (values.length !== 4 || !values.every(Number.isFinite)) {
        return null;
    }
    const [threshold, ...channels] = values;
    // Older settings may contain byte values instead of fractions.
    const [red, green, blue] = channels.map(value => {
        const fraction = value > 1 ? value / 255 : value;
        return Math.max(0, Math.min(1, fraction));
    });
    return {threshold, red, green, blue};
}

// Preferences look up Gio.DesktopAppInfo objects, while Shell needs Shell.App objects.
// Keep the saved action IDs and fallback order identical in both processes.
export function getMonitorApps(lookup) {
    const systemMonitor =
        lookup('org.gnome.SystemMonitor.desktop') ?? lookup('gnome-system-monitor.desktop');
    const resources = lookup('net.nokyan.Resources.desktop');
    const usage = lookup('org.gnome.Usage.desktop') ?? lookup('gnome-usage.desktop');

    return new Map([
        ['auto', systemMonitor ?? resources ?? usage],
        ['gnome-system-monitor', systemMonitor],
        ['net.nokyan.Resources.desktop', resources],
        ['gnome-usage', usage],
    ]);
}

// Add new groups beside their default neighbors without rewriting a saved order.
export function readItemsPosition(settings) {
    const defaults = settings.get_default_value('itemsposition').deepUnpack();
    const stored = settings.get_strv('itemsposition').filter(id => defaults.includes(id));
    const order = [...new Set(stored)];
    defaults.forEach((id, index) => {
        if (!order.includes(id)) {
            order.splice(order.indexOf(defaults[index - 1]) + 1, 0, id);
        }
    });
    return order;
}
