import { onBeforeUnmount, onMounted } from "vue";

/**
 * Defer the first (expensive) render until the canvas is near the viewport.
 * Falls back to a short timeout when IntersectionObserver is unavailable.
 */
export function useLazyRender(
    getCanvas: () => HTMLCanvasElement | null | undefined,
    run: () => void,
): void {
    let observer: IntersectionObserver | null = null;
    let timer = 0;

    onMounted(() => {
        const canvas = getCanvas();
        if (!canvas) return;

        if (typeof IntersectionObserver === "undefined") {
            timer = window.setTimeout(run, 60);
            return;
        }

        observer = new IntersectionObserver((entries) => {
            if (!entries.some((entry) => entry.isIntersecting)) return;

            observer?.disconnect();
            observer = null;
            timer = window.setTimeout(run, 0);
        }, { rootMargin: "240px" });

        observer.observe(canvas);
    });

    onBeforeUnmount(() => {
        observer?.disconnect();
        observer = null;
        if (timer !== 0) window.clearTimeout(timer);
    });
}
