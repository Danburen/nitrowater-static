import { LCGRandom } from "../../utils/LCGRandom.ts";

/** User-unit canvas shared by every lava lamp; wide so it fills a stage nicely. */
export const BLOB_VIEWBOX_WIDTH = 160;
export const BLOB_VIEWBOX_HEIGHT = 100;

/** Number of shared CSS drift animations referenced by `variant`. */
export const BLOB_VARIANTS = 3;

export interface Blob {
    readonly id: number;
    readonly cx: number;
    readonly cy: number;
    readonly radius: number;
    /** Index of the shared drift animation. */
    readonly variant: number;
    /** Seconds for one full loop. */
    readonly duration: number;
    /** Seconds; negative starts the loop mid-way. */
    readonly delay: number;
}

export interface BlobLayoutOptions {
    readonly count?: number;
    readonly width?: number;
    readonly height?: number;
    /** Radius range as a fraction of the short side. */
    readonly minRadius?: number;
    readonly maxRadius?: number;
    readonly minDuration?: number;
    readonly maxDuration?: number;
}

/**
 * Place blobs on a jittered grid so they cover the stage without clumping, then
 * give each one a loop length and phase so the shared keyframes never line up.
 */
export function createBlobLayout(seed: number, options: BlobLayoutOptions = {}): Blob[] {
    const width = options.width ?? BLOB_VIEWBOX_WIDTH;
    const height = options.height ?? BLOB_VIEWBOX_HEIGHT;
    const count = Math.max(1, Math.round(options.count ?? 10));
    const shortSide = Math.min(width, height);
    const minRadius = (options.minRadius ?? 0.1) * shortSide;
    const maxRadius = (options.maxRadius ?? 0.19) * shortSide;
    const minDuration = options.minDuration ?? 15;
    const maxDuration = Math.max(minDuration + 1, options.maxDuration ?? 26);

    const cols = Math.ceil(Math.sqrt((count * width) / height));
    const rows = Math.ceil(count / cols);
    const cellWidth = width / cols;
    const cellHeight = height / rows;
    const random = new LCGRandom(seed >>> 0);

    const blobs: Blob[] = [];

    for (let i = 0; i < count; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const duration = minDuration + random.nextFloat() * (maxDuration - minDuration);

        blobs.push({
            id: i,
            cx: cellWidth * (col + 0.15 + random.nextFloat() * 0.7),
            cy: cellHeight * (row + 0.15 + random.nextFloat() * 0.7),
            radius: minRadius + random.nextFloat() * (maxRadius - minRadius),
            variant: Math.floor(random.nextFloat() * BLOB_VARIANTS) % BLOB_VARIANTS,
            duration,
            delay: -random.nextFloat() * duration,
        });
    }

    return blobs;
}

/**
 * feColorMatrix values that cut a blurred alpha channel at an iso-surface:
 * `alpha * k - k * t`. Pixels above the threshold stay opaque, the rest turn
 * transparent, so neighbouring blobs fuse where their alpha adds up. RGB rows
 * are identity, so the paint underneath keeps its own colours.
 *
 * `viscosity` 0..1 lowers the threshold: higher melts blobs together sooner.
 */
export function metaballMatrix(viscosity: number, sharpness = 26): string {
    const clamped = Math.min(1, Math.max(0, viscosity));
    const threshold = 0.62 - clamped * 0.28;
    const k = Math.max(4, sharpness);
    // Two decimals keep the attribute short and the stats row readable.
    const cut = Math.round(k * threshold * 100) / 100;

    return `1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 ${k} ${-cut}`;
}
