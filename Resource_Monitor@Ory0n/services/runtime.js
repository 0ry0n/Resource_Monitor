import GLib from 'gi://GLib';

import {listFiles, loadFile, queryLink} from '../runtime/io.js';

const AMD_VENDOR_ID = '0x1002';
const INTEL_VENDOR_ID = '0x8086';
const DRM_SYSFS_PATH = '/sys/class/drm';
const DISK_STABLE_ID_DIRECTORIES = [
    '/dev/disk/by-uuid',
    '/dev/disk/by-partuuid',
    '/dev/disk/by-id',
];
const DISK_IGNORED_FILESYSTEMS = new Set(['squashfs', 'tmpfs']);
const SUPPORTED_CPU_THERMAL_CHIPS = new Set(['coretemp', 'k10temp', 'zenpower']);

async function namesIn(path, cancellable, pattern = null) {
    const files = await listFiles(path, cancellable);
    return files
        .map(file => file.get_name())
        .filter(name => !pattern || pattern.test(name))
        .sort();
}

// Optional sysfs attributes can disappear between discovery and the read.
// Propagate cancellation so a scan can stop instead of probing more attributes.
async function _readTextFile(path, cancellable) {
    try {
        const contents = await loadFile(path, cancellable);
        return new TextDecoder().decode(contents).trim();
    } catch (error) {
        if (cancellable?.is_cancelled()) {
            throw error;
        }
        return null;
    }
}

export async function resolveDiskDevicePath(path, cancellable) {
    if (!path.startsWith('/dev/')) {
        return path;
    }

    // Bound the walk in case links form a cycle. Resolve relative targets at each hop.
    for (let depth = 0; depth < 8; depth++) {
        let target;
        try {
            target = await queryLink(path, cancellable);
        } catch (error) {
            if (cancellable.is_cancelled()) {
                throw error;
            }
            break;
        }
        if (!target) {
            break;
        }
        path = GLib.canonicalize_filename(target, GLib.path_get_dirname(path));
    }
    return path;
}

// Decode escapes after splitting fields. Decode backslashes last to avoid a second pass.
function _decodeProcMountField(field) {
    return field
        .replaceAll('\\040', ' ')
        .replaceAll('\\011', '\t')
        .replaceAll('\\012', '\n')
        .replaceAll('\\134', '\\');
}

export async function readMounts(cancellable) {
    const data = await loadFile('/proc/self/mounts', cancellable);
    const mounts = [];
    for (const line of new TextDecoder().decode(data).split('\n')) {
        const [source, mount, type] = line.split(' ', 3);
        if (mount) {
            mounts.push({
                source: _decodeProcMountField(source),
                mountPoint: _decodeProcMountField(mount),
                type,
            });
        }
    }
    return mounts;
}

// Keep the first alias per device. The directory order gives filesystem UUIDs priority.
async function readStableIds(cancellable) {
    const index = new Map();
    for (const directory of DISK_STABLE_ID_DIRECTORIES) {
        const files = await listFiles(directory, cancellable);
        const links = files
            .filter(file => file.get_is_symlink())
            .map(file => directory + '/' + file.get_name())
            .sort();
        const devices = await Promise.all(
            links.map(link => resolveDiskDevicePath(link, cancellable))
        );
        devices.forEach((device, i) => {
            if (device.startsWith('/dev/') && !index.has(device)) {
                index.set(device, links[i]);
            }
        });
    }
    return index;
}

export async function scanDisks(cancellable, includeUnmounted = false) {
    const [mounts, stableIds, stats] = await Promise.all([
        readMounts(cancellable),
        readStableIds(cancellable),
        includeUnmounted ? loadFile('/proc/diskstats', cancellable) : null,
    ]);
    const entries = [];
    for (const {source, mountPoint, type} of mounts) {
        if (!source.startsWith('/dev/') || DISK_IGNORED_FILESYSTEMS.has(type)) {
            continue;
        }

        const filesystem = await resolveDiskDevicePath(source, cancellable);
        entries.push({
            filesystem,
            mountPoint,
            stableId: stableIds.get(filesystem) ?? '',
        });
    }

    // Only the extended device list needs disks with activity counters but no mount point.
    if (stats) {
        const mounted = new Set(entries.map(entry => entry.filesystem));
        for (const line of new TextDecoder().decode(stats).split('\n')) {
            const device = line.trim().split(/\s+/)[2];
            if (!device || device.startsWith('loop')) {
                continue;
            }
            const filesystem = '/dev/' + device;
            if (!mounted.has(filesystem)) {
                entries.push({
                    filesystem,
                    mountPoint: '',
                    stableId: stableIds.get(filesystem) ?? '',
                });
            }
        }
    }
    return {entries, stableIds};
}

async function _buildGpuDisplayName(vendorLabel, card, basePath, cancellable) {
    const productName = await _readTextFile(`${basePath}/product_name`, cancellable);
    if (productName) {
        return productName;
    }

    const deviceId = await _readTextFile(`${basePath}/device`, cancellable);
    if (deviceId) {
        return `${vendorLabel} GPU ${deviceId}`;
    }

    return `${vendorLabel} GPU (${card})`;
}

async function _findGpuTemperaturePath(basePath, cancellable) {
    const root = basePath + '/hwmon';
    for (const dir of await namesIn(root, cancellable, /^hwmon\d+$/)) {
        const path = root + '/' + dir;
        const sensors = await namesIn(path, cancellable, /^temp\d+_input$/);
        if (sensors.length) {
            return path + '/' + sensors[0];
        }
    }
    return null;
}

export async function getGpuDescriptors(cancellable) {
    const cards = await namesIn(DRM_SYSFS_PATH, cancellable, /^card\d+$/);
    const descriptors = await Promise.all(
        cards.map(async card => {
            const basePath = DRM_SYSFS_PATH + '/' + card + '/device';
            const vendor = await _readTextFile(basePath + '/vendor', cancellable);
            if (vendor !== AMD_VENDOR_ID && vendor !== INTEL_VENDOR_ID) {
                return null;
            }
            const intel = vendor === INTEL_VENDOR_ID;
            const vendorPrefix = intel ? 'intel' : 'amd';
            const vendorLabel = intel ? 'Intel' : 'AMD';
            const usageCandidates = ['gpu_busy_percent'];
            const memoryCandidates = [{total: 'mem_info_vram_total', used: 'mem_info_vram_used'}];
            if (intel) {
                usageCandidates.push('gt_busy_percent');
                memoryCandidates.push(
                    {total: 'lmem_total_bytes', used: 'lmem_used_bytes'},
                    {total: 'local_memory_total_bytes', used: 'local_memory_used_bytes'}
                );
            }
            const files = new Set(await namesIn(basePath, cancellable));
            const usage = usageCandidates.find(name => files.has(name));
            const usagePath = usage ? basePath + '/' + usage : null;
            // Match total and used memory from the same driver interface.
            const memory = memoryCandidates.find(
                pair => files.has(pair.total) && files.has(pair.used)
            );

            return {
                card,
                device: `${vendorPrefix}:${card}`,
                name: await _buildGpuDisplayName(vendorLabel, card, basePath, cancellable),
                usagePath,
                memoryTotalPath: memory ? basePath + '/' + memory.total : null,
                memoryUsedPath: memory ? basePath + '/' + memory.used : null,
                temperaturePath: await _findGpuTemperaturePath(basePath, cancellable),
            };
        })
    );
    return descriptors
        .filter(Boolean)
        .sort((first, second) => first.card.localeCompare(second.card, undefined, {numeric: true}));
}

export async function getCpuFrequencyPaths(cancellable) {
    const root = '/sys/devices/system/cpu';
    const policies = await namesIn(root + '/cpufreq', cancellable, /^policy\d+$/);
    // Several cores may share a policy. Fall back to per-CPU paths if policies are absent.
    const dirs = policies.length
        ? policies.map(name => root + '/cpufreq/' + name)
        : (await namesIn(root, cancellable, /^cpu\d+$/)).map(
              name => root + '/' + name + '/cpufreq'
          );
    const paths = await Promise.all(
        dirs.map(async dir => {
            const files = await namesIn(dir, cancellable);
            return files.includes('scaling_cur_freq') ? dir + '/scaling_cur_freq' : null;
        })
    );
    return paths.filter(Boolean);
}

export async function readCpuSensors(cancellable) {
    const root = '/sys/class/hwmon';
    const sensors = [];
    for (const dir of await namesIn(root, cancellable, /^hwmon\d+$/)) {
        const path = root + '/' + dir;
        const chip = await _readTextFile(path + '/name', cancellable);
        if (!SUPPORTED_CPU_THERMAL_CHIPS.has(chip)) {
            continue;
        }

        for (const file of await namesIn(path, cancellable, /^temp\d+_input$/)) {
            const base = file.replace(/_input$/, '');
            const label = await _readTextFile(path + '/' + base + '_label', cancellable);
            sensors.push({
                name: chip + ': ' + (label || base),
                device: path + '/' + file,
            });
        }
    }
    return sensors;
}
