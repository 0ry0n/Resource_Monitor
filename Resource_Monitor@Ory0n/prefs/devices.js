import GLib from 'gi://GLib';

import {executeCommand} from '../runtime/io.js';
import {getGpuDescriptors} from '../services/runtime.js';

function parseNvidiaDevice(line) {
    // Match cards by UUID because NVIDIA can assign a different index after reboot.
    const match = line.trim().match(/^GPU \d+:\s+(.*)\s+\(UUID:\s+([^)]+)\)$/);
    if (!match) {
        return null;
    }
    const [, name, device] = match;
    return {device, name, hasUsage: true, hasMemory: true, hasThermal: true};
}

async function readNvidia(cancellable) {
    try {
        const output = await executeCommand(['nvidia-smi', '-L'], cancellable);
        return output.split('\n').map(parseNvidiaDevice).filter(Boolean);
    } catch (error) {
        if (cancellable.is_cancelled()) {
            return [];
        }
        console.error('[Resource_Monitor] Error executing nvidia-smi command:', error);
        return [];
    }
}

export async function discoverGpus(cancellable) {
    const hasNvidia = GLib.find_program_in_path('nvidia-smi') !== null;
    const [nvidia, descriptors] = await Promise.all([
        hasNvidia ? readNvidia(cancellable) : [],
        getGpuDescriptors(cancellable),
    ]);
    // Expose each capability separately because a driver may provide only some readings.
    const cards = descriptors.map(descriptor => ({
        device: descriptor.device,
        name: descriptor.name,
        hasUsage: Boolean(descriptor.usagePath),
        hasMemory: Boolean(descriptor.memoryTotalPath && descriptor.memoryUsedPath),
        hasThermal: Boolean(descriptor.temperaturePath),
    }));
    return {
        devices: [...nvidia, ...cards],
        amd: cards.some(card => card.device.startsWith('amd:')),
        intel: cards.some(card => card.device.startsWith('intel:')),
        nvidia: hasNvidia,
    };
}
