import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

export function loadFile(path, cancellable = null) {
    const file = Gio.File.new_for_path(path);
    return new Promise((resolve, reject) => {
        file.load_contents_async(
            cancellable,
            finishAsync(resolve, reject, (source, result) => source.load_contents_finish(result)[1])
        );
    });
}

export async function executeCommand(command, cancellable) {
    cancellable.set_error_if_cancelled();
    const proc = Gio.Subprocess.new(
        command,
        Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE
    );
    // Cancelling communication alone does not stop nvidia-smi.
    let timeout = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 5, () => {
        timeout = 0;
        proc.force_exit();
        return GLib.SOURCE_REMOVE;
    });
    function removeDeadline() {
        if (timeout) {
            GLib.Source.remove(timeout);
            timeout = 0;
        }
    }
    const cancelId = cancellable.connect(() => {
        removeDeadline();
        proc.force_exit();
    });
    try {
        const [, stdout, stderr] = await new Promise((resolve, reject) => {
            proc.communicate_utf8_async(
                null,
                cancellable,
                finishAsync(resolve, reject, (source, result) =>
                    source.communicate_utf8_finish(result)
                )
            );
        });
        if (proc.get_successful()) {
            return stdout;
        }
        const status = proc.get_if_exited()
            ? `exit ${proc.get_exit_status()}`
            : `signal ${proc.get_term_sig()}`;
        throw new Error(`${command[0]} failed (${status}) ${stderr.trim()}`.trim());
    } finally {
        removeDeadline();
        cancellable.disconnect(cancelId);
    }
}

export async function queryFilesystemInfo(path, cancellable = null) {
    const file = Gio.File.new_for_path(path);
    const info = await new Promise((resolve, reject) => {
        file.query_filesystem_info_async(
            'filesystem::size,filesystem::free',
            0,
            cancellable,
            finishAsync(resolve, reject, (source, result) =>
                source.query_filesystem_info_finish(result)
            )
        );
    });
    return {
        size: info.get_attribute_uint64(Gio.FILE_ATTRIBUTE_FILESYSTEM_SIZE),
        free: info.get_attribute_uint64(Gio.FILE_ATTRIBUTE_FILESYSTEM_FREE),
    };
}

// GIO reports errors in the finish call, after the Promise executor has returned.
function finishAsync(resolve, reject, finish) {
    return (source, result) => {
        try {
            resolve(finish(source, result));
        } catch (error) {
            reject(error);
        }
    };
}

export async function listFiles(path, cancellable) {
    const file = Gio.File.new_for_path(path);
    const files = [];
    let enumerator;
    try {
        enumerator = await new Promise((resolve, reject) => {
            file.enumerate_children_async(
                'standard::name,standard::is-symlink',
                Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS,
                0,
                cancellable,
                finishAsync(resolve, reject, (dir, res) => dir.enumerate_children_finish(res))
            );
        });
        while (true) {
            const batch = await new Promise((resolve, reject) => {
                enumerator.next_files_async(
                    64,
                    0,
                    cancellable,
                    finishAsync(resolve, reject, (dir, res) => dir.next_files_finish(res))
                );
            });
            if (!batch.length) {
                return files;
            }
            files.push(...batch);
        }
    } catch (error) {
        // Optional device directories may be absent or inaccessible to the current user.
        if (
            error.matches(Gio.io_error_quark(), Gio.IOErrorEnum.NOT_FOUND) ||
            error.matches(Gio.io_error_quark(), Gio.IOErrorEnum.PERMISSION_DENIED)
        ) {
            return [];
        }
        throw error;
    } finally {
        if (enumerator) {
            // Close without the caller's cancellable so cleanup still runs after cancellation.
            await new Promise((resolve, reject) => {
                enumerator.close_async(
                    0,
                    null,
                    finishAsync(resolve, reject, (dir, res) => dir.close_finish(res))
                );
            });
        }
    }
}

export function queryLink(path, cancellable) {
    return new Promise((resolve, reject) => {
        const file = Gio.File.new_for_path(path);
        file.query_info_async(
            'standard::symlink-target',
            Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS,
            0,
            cancellable,
            finishAsync(resolve, reject, (source, res) =>
                source.query_info_finish(res).get_symlink_target()
            )
        );
    });
}
