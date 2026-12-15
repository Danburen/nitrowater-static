/**
 * Small color helpers shared by the terrain renderers.
 *
 * Colors are kept as `#rrggbb` strings at the API boundary (biome profiles,
 * palette) and converted to numeric RGB only while shading.
 */

export type Rgb = readonly [number, number, number];

/** Parse `#rgb` / `#rrggbb` into an RGB tuple. Unprefixed hex is also accepted. */
export function hexToRgb(hex: string): Rgb {
    const value = hex.trim().replace(/^#/, "");
    const expanded = value.length === 3
        ? value.split("").map((c) => c + c).join("")
        : value;
    const n = Number.parseInt(expanded, 16);
    if (!Number.isFinite(n)) return [0, 0, 0];
    return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

/** Format an RGB tuple as a lowercase `#rrggbb` string. */
export function rgbToHex(rgb: Rgb): string {
    const hex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
    return `#${hex(rgb[0])}${hex(rgb[1])}${hex(rgb[2])}`;
}

/** Format an RGB tuple as a CSS `rgb()` / `rgba()` string. */
export function rgbToCss(rgb: Rgb, alpha = 1): string {
    if (alpha >= 1) return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
    return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
}

/** Multiply every channel by `factor` and clamp to 0..255. */
export function shadeRgb(rgb: Rgb, factor: number): Rgb {
    return [
        Math.min(255, Math.round(rgb[0] * factor)),
        Math.min(255, Math.round(rgb[1] * factor)),
        Math.min(255, Math.round(rgb[2] * factor)),
    ];
}

/** Blend `from` toward `to` by `t` (0..1). */
export function mixRgb(from: Rgb, to: Rgb, t: number): Rgb {
    const k = Math.max(0, Math.min(1, t));
    return [
        Math.round(from[0] + (to[0] - from[0]) * k),
        Math.round(from[1] + (to[1] - from[1]) * k),
        Math.round(from[2] + (to[2] - from[2]) * k),
    ];
}
