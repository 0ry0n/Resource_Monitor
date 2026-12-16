export class RefreshTasks {
    constructor(cancellable, logger = console) {
        this._cancellable = cancellable;
        this._logger = logger;
        this._pending = new Set();
        this._errors = new Set();
    }

    // Skip overlapping reads for the same key. Other metrics can still refresh.
    async run(key, read, display, reset = null) {
        if (this._cancellable.is_cancelled() || this._pending.has(key)) {
            return;
        }

        this._pending.add(key);
        try {
            const result = await read(this._cancellable);
            // A read can still resolve after its owner cancels the task during teardown.
            if (!this._cancellable.is_cancelled()) {
                display(result);
                this._errors.delete(key);
            }
        } catch (error) {
            if (!this._cancellable.is_cancelled()) {
                reset?.();
                // Log once per failure streak. A successful display clears the error.
                if (!this._errors.has(key)) {
                    this._logger.error(`[Resource_Monitor] Cannot refresh ${key}`, error);
                    this._errors.add(key);
                }
            }
        } finally {
            this._pending.delete(key);
        }
    }
}
