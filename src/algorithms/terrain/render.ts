import {
    BIOME_PROFILES,
    BIOME_VALUES,
    Biome,
    classifyBiome,
    computeSnowCover,
    computeTemperature,
} from "./biome.ts";
import { TerrainField } from "./field.ts";
import type { TerrainFieldOptions } from "./field.ts";
import type { BiomeMap } from "./map.ts";
import { fillWrappedPolygon, liftedPoint } from "../voronoi/index.ts";
import type { Domain, Vec2, VoronoiGraph } from "../voronoi/index.ts";

const BIOME_RGB = BIOME_VALUES.map((biome) => hexToRgb(BIOME_PROFILES[biome].color));

/** Fill Voronoi cells with their biome color, shaded by elevation. */
export function drawBiomes(
    ctx: CanvasRenderingContext2D,
    graph: VoronoiGraph,
    map: BiomeMap,
    width: number,
    height: number,
): void {
    for (const cell of graph.cells) {
        if (!cell.bounded) continue;

        const rgb = shade(BIOME_RGB[map.biomeAt(cell.site)], map.elevation[cell.site]);
        ctx.fillStyle = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
        fillWrappedPolygon(ctx, cell.polygon, graph, width, height);

        const snow = map.snowCover[cell.site];
        if (snow === 0) continue;

        ctx.fillStyle = snow >= 2
            ? "rgba(255, 255, 255, 0.9)"
            : "rgba(255, 255, 255, 0.5)";
        fillWrappedPolygon(ctx, cell.polygon, graph, width, height);
    }
}

/**
 * Fill the Delaunay mesh as flat-shaded triangles.
 *
 * Every triangle takes the majority biome of its three canonical sites plus the
 * mean elevation and snow, so the picture reads as a faceted triangulation
 * instead of a smooth per-cell map. Triangles are drawn through
 * `fillWrappedPolygon`, which already handles the 3x3 periodic copies at the
 * seams; a quick bbox test skips the triangles that live entirely in another
 * tile of the lift.
 */
export function drawDelaunayTerrain(
    ctx: CanvasRenderingContext2D,
    graph: VoronoiGraph,
    map: BiomeMap,
    width: number,
    height: number,
): void {
    const mesh = graph.mesh;
    const siteCount = graph.sites.length;
    if (siteCount === 0) return;

    const triangles = mesh.triangles;
    const triangle: [Vec2, Vec2, Vec2] = [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 0, y: 0 },
    ];
    const sites = [0, 0, 0];

    for (let t = 0; t + 2 < triangles.length; t += 3) {
        for (let k = 0; k < 3; k++) {
            const id = triangles[t + k];
            triangle[k] = liftedPoint(mesh, id);
            sites[k] = id % siteCount;
        }

        if (!triangleTouchesDomain(triangle, width, height)) continue;

        // Majority biome; the first site wins a tie.
        let biome = map.biomeAt(sites[0]);
        let bestCount = 0;
        for (let k = 0; k < 3; k++) {
            const candidate = map.biomeAt(sites[k]);
            let count = 0;
            for (let j = 0; j < 3; j++) {
                if (map.biomeAt(sites[j]) === candidate) count++;
            }
            if (count > bestCount) {
                bestCount = count;
                biome = candidate;
            }
        }

        let elevation = 0;
        let snow = 0;
        for (let k = 0; k < 3; k++) {
            elevation += map.elevation[sites[k]];
            snow += map.snowCover[sites[k]];
        }
        elevation /= 3;
        snow = Math.round(snow / 3);

        const rgb = applySnow(shade(BIOME_RGB[biome], elevation), snow);
        ctx.fillStyle = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
        fillWrappedPolygon(ctx, triangle, graph, width, height);
    }
}

/** Cheap bbox test used to discard triangles from the outer lift tiles. */
function triangleTouchesDomain(
    points: readonly Vec2[],
    width: number,
    height: number,
): boolean {
    let minX = Infinity, minY = Infinity;
    let maxX = -Infinity, maxY = -Infinity;

    for (const p of points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
    }

    return maxX >= 0 && maxY >= 0 && minX <= width && minY <= height;
}

/** Render the final biome map one pixel at a time. */
export function drawPixelTerrain(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    seed: number,
    options: TerrainFieldOptions = {},
    season = 0,
): void {
    if (width <= 0 || height <= 0) return;

    const domain: Domain = { width, height, periodicX: true, periodicY: true };
    const field = new TerrainField(domain, seed, options);
    const image = ctx.createImageData(width, height);
    const data = image.data;

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const sample = field.sample({ x: x + 0.5, y: y + 0.5 });
            const biome = classifyBiome(sample.elevation, sample.moisture);
            const temperature = computeTemperature(sample.elevation, season);
            const snow = biome === Biome.OCEAN
                ? 0
                : computeSnowCover(temperature, sample.moisture);
            const rgb = applySnow(
                shade(BIOME_RGB[biome], sample.elevation),
                snow,
            );
            const index = (y * width + x) * 4;

            data[index] = rgb[0];
            data[index + 1] = rgb[1];
            data[index + 2] = rgb[2];
            data[index + 3] = 255;
        }
    }

    ctx.putImageData(image, 0, 0);
}

function hexToRgb(hex: string): readonly [number, number, number] {
    const value = Number.parseInt(hex.slice(1), 16);

    return [
        (value >> 16) & 0xff,
        (value >> 8) & 0xff,
        value & 0xff,
    ];
}

/** Slightly darken low ground and brighten high ground. */
function shade(
    rgb: readonly [number, number, number],
    elevation: number,
): readonly [number, number, number] {
    const factor = 0.7 + 0.6 * elevation;

    return [
        Math.min(255, Math.round(rgb[0] * factor)),
        Math.min(255, Math.round(rgb[1] * factor)),
        Math.min(255, Math.round(rgb[2] * factor)),
    ];
}

function applySnow(
    rgb: readonly [number, number, number],
    snowCover: number,
): readonly [number, number, number] {
    if (snowCover === 0) return rgb;

    const alpha = snowCover >= 2 ? 0.9 : 0.5;

    return [
        Math.round(rgb[0] * (1 - alpha) + 255 * alpha),
        Math.round(rgb[1] * (1 - alpha) + 255 * alpha),
        Math.round(rgb[2] * (1 - alpha) + 255 * alpha),
    ];
}
