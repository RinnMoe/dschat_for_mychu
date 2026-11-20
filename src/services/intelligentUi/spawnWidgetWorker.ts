export const spawnWidgetWorker = () => new Worker(new URL('./widget.worker.ts', import.meta.url))
