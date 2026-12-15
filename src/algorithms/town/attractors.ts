import { cellKey } from "./chunk.ts";
import type { TownRandom } from "./random.ts";
import { seed32 } from "./random.ts";

export interface Attractor {
    x: number;
    z: number;
    active: boolean;
}

export type AttractorMode = "uniform" | "center" | "clusters" | "corridor" | "poisson";

export type AttractorModeOption = AttractorMode | "auto";

export const ATTRACTOR_MODES: readonly AttractorMode[] = [
    "uniform",
    "center",
    "clusters",
    "corridor",
    "poisson",
];

export interface SamplerContext {
    /** Optional minimum distance from center (cells) to keep the core clear. */
    minCenterDistance?: number;
    /** Minimum spacing between attractors (cells), used by poisson mode. */
    minSpacing?: number;
    /**
     * Terrain suitability weight in [0,1] for a local cell (relative to town center).
     * Used as acceptance probability; 0 rejects. When omitted, all points allowed.
     */
    weight?: (localX: number, localZ: number) => number;
}

export type AttractorSampler = (
    rng: TownRandom,
    radiusCells: number,
    count: number,
    ctx?: SamplerContext,
) => Attractor[];

/** Resolve "auto" to a concrete mode deterministically from seed (does not consume rng). */
export function resolveAttractorMode(
    mode: AttractorModeOption | undefined,
    seed: number | bigint,
): AttractorMode {
    if (mode && mode !== "auto") return mode;
    const idx = seed32(seed, 0x6d2b79f5) % ATTRACTOR_MODES.length;
    return ATTRACTOR_MODES[idx] ?? "uniform";
}

/** Dispatch to a named sampler. */
export function scatterAttractors(
    rng: TownRandom,
    radiusCells: number,
    count: number,
    mode: AttractorMode = "uniform",
    ctx: SamplerContext = {},
): Attractor[] {
    const sampler = SAMPLERS[mode] ?? sampleUniform;
    return sampler(rng, radiusCells, count, ctx);
}

const SAMPLERS: Record<AttractorMode, AttractorSampler> = {
    uniform: sampleUniform,
    center: sampleCenterDecay,
    clusters: sampleClusters,
    corridor: sampleCorridor,
    poisson: samplePoisson,
};

function minCenterDistance(ctx?: SamplerContext): number {
    return Math.max(0, Math.floor(ctx?.minCenterDistance ?? 3));
}

function isInsideDisc(x: number, z: number, radiusCells: number, minCenter: number): boolean {
    const d2 = x * x + z * z;
    return d2 >= minCenter * minCenter && d2 <= radiusCells * radiusCells;
}

function tryAdd(
    attractors: Attractor[],
    used: Set<number>,
    x: number,
    z: number,
    radiusCells: number,
    minCenter: number,
    rng: TownRandom,
    ctx?: SamplerContext,
): boolean {
    if (!isInsideDisc(x, z, radiusCells, minCenter)) return false;
    const key = cellKey(x, z);
    if (used.has(key)) return false;
    const w = ctx?.weight ? ctx.weight(x, z) : 1;
    if (w <= 0) return false;
    if (w < 1 && rng.nextFloat() > w) return false;
    used.add(key);
    attractors.push({ x, z, active: true });
    return true;
}

/**
 * Uniform area distribution in a disc.
 * sqrt(radius) gives constant point density over area.
 */
export function sampleUniform(
    rng: TownRandom,
    radiusCells: number,
    count: number,
    ctx?: SamplerContext,
): Attractor[] {
    const attractors: Attractor[] = [];
    const used = new Set<number>();
    const minCenter = minCenterDistance(ctx);
    const maxAttempts = count * 10;

    for (let attempt = 0; attempt < maxAttempts && attractors.length < count; attempt++) {
        const angle = rng.nextFloat() * Math.PI * 2;
        const distance = Math.sqrt(rng.nextFloat()) * radiusCells * 0.92;
        const x = Math.round(Math.cos(angle) * distance);
        const z = Math.round(Math.sin(angle) * distance);
        tryAdd(attractors, used, x, z, radiusCells, minCenter, rng, ctx);
    }
    return attractors;
}

/**
 * Single-center decay: denser downtown, sparser outskirts.
 * Uses r = R * u^p with p > 0.5 to bias toward center (linear radius would be p=0.5 for area).
 */
export function sampleCenterDecay(
    rng: TownRandom,
    radiusCells: number,
    count: number,
    ctx?: SamplerContext,
): Attractor[] {
    const attractors: Attractor[] = [];
    const used = new Set<number>();
    const minCenter = minCenterDistance(ctx);
    const maxAttempts = count * 12;
    const exponent = 1.05; // > 0.5 biases toward center

    for (let attempt = 0; attempt < maxAttempts && attractors.length < count; attempt++) {
        const angle = rng.nextFloat() * Math.PI * 2;
        const distance = Math.pow(rng.nextFloat(), exponent) * radiusCells * 0.95;
        const x = Math.round(Math.cos(angle) * distance);
        const z = Math.round(Math.sin(angle) * distance);
        tryAdd(attractors, used, x, z, radiusCells, minCenter, rng, ctx);
    }
    return attractors;
}

/**
 * Multi-core clusters (Thomas-like): a few hubs with gaussian spread.
 * Produces district/grouped town shapes.
 */
export function sampleClusters(
    rng: TownRandom,
    radiusCells: number,
    count: number,
    ctx?: SamplerContext,
): Attractor[] {
    const attractors: Attractor[] = [];
    const used = new Set<number>();
    const minCenter = minCenterDistance(ctx);
    const maxAttempts = count * 14;

    const clusterCount = Math.max(2, Math.min(5, Math.round(2 + rng.nextFloat() * 3)));
    const clusters: Array<{ x: number; z: number; sigma: number; weight: number }> = [];
    for (let i = 0; i < clusterCount; i++) {
        const angle = rng.nextFloat() * Math.PI * 2;
        const dist = Math.sqrt(rng.nextFloat()) * radiusCells * 0.65;
        clusters.push({
            x: Math.cos(angle) * dist,
            z: Math.sin(angle) * dist,
            sigma: radiusCells * (0.12 + rng.nextFloat() * 0.18),
            weight: 0.5 + rng.nextFloat(),
        });
    }
    const totalWeight = clusters.reduce((sum, c) => sum + c.weight, 0);

    for (let attempt = 0; attempt < maxAttempts && attractors.length < count; attempt++) {
        // Pick a cluster by weight.
        let pick = rng.nextFloat() * totalWeight;
        let cluster = clusters[0];
        for (const c of clusters) {
            pick -= c.weight;
            if (pick <= 0) {
                cluster = c;
                break;
            }
        }

        // Gaussian offset (Box-Muller).
        const g = gaussian2(rng);
        const x = Math.round(cluster.x + g.x * cluster.sigma);
        const z = Math.round(cluster.z + g.z * cluster.sigma);
        tryAdd(attractors, used, x, z, radiusCells, minCenter, rng, ctx);
    }

    // Fallback fill if clusters were too tight.
    fillUniformFallback(rng, attractors, used, radiusCells, count, minCenter, maxAttempts, ctx);
    return attractors;
}

/**
 * Anisotropic corridor: stretched along a random axis, like a road/valley town.
 */
export function sampleCorridor(
    rng: TownRandom,
    radiusCells: number,
    count: number,
    ctx?: SamplerContext,
): Attractor[] {
    const attractors: Attractor[] = [];
    const used = new Set<number>();
    const minCenter = minCenterDistance(ctx);
    const maxAttempts = count * 14;

    const rotation = rng.nextFloat() * Math.PI;
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    const sigmaMajor = radiusCells * (0.55 + rng.nextFloat() * 0.2);
    const sigmaMinor = radiusCells * (0.12 + rng.nextFloat() * 0.12);

    for (let attempt = 0; attempt < maxAttempts && attractors.length < count; attempt++) {
        const g = gaussian2(rng);
        const localX = g.x * sigmaMajor;
        const localZ = g.z * sigmaMinor;
        // Rotate into world and round to lattice.
        const x = Math.round(localX * cos - localZ * sin);
        const z = Math.round(localX * sin + localZ * cos);
        tryAdd(attractors, used, x, z, radiusCells, minCenter, rng, ctx);
    }

    fillUniformFallback(rng, attractors, used, radiusCells, count, minCenter, maxAttempts, ctx);
    return attractors;
}

/**
 * Blue-noise-ish poisson disk by dart throwing.
 * Enforces a minimum spacing so roads get more even room to grow.
 */
export function samplePoisson(
    rng: TownRandom,
    radiusCells: number,
    count: number,
    ctx?: SamplerContext,
): Attractor[] {
    const attractors: Attractor[] = [];
    const used = new Set<number>();
    const minCenter = minCenterDistance(ctx);
    // Derive spacing from target density: area / count ~ pi*r^2 / count.
    const area = Math.PI * radiusCells * radiusCells;
    const derived = Math.sqrt(area / Math.max(1, count));
    const minSpacing = Math.max(1.5, ctx?.minSpacing ?? derived * 0.75);
    const minSpacingSq = minSpacing * minSpacing;
    const maxAttempts = count * 30;

    for (let attempt = 0; attempt < maxAttempts && attractors.length < count; attempt++) {
        const angle = rng.nextFloat() * Math.PI * 2;
        const distance = Math.sqrt(rng.nextFloat()) * radiusCells * 0.95;
        const x = Math.round(Math.cos(angle) * distance);
        const z = Math.round(Math.sin(angle) * distance);

        if (!isInsideDisc(x, z, radiusCells, minCenter)) continue;
        const key = cellKey(x, z);
        if (used.has(key)) continue;
        if (tooClose(attractors, x, z, minSpacingSq)) continue;

        used.add(key);
        attractors.push({ x, z, active: true });
    }

    // If spacing was too strict, relax-fill with plain uniform (still respecting used).
    if (attractors.length < count) {
        fillUniformFallback(rng, attractors, used, radiusCells, count, minCenter, count * 8, ctx);
    }
    return attractors;
}

function tooClose(attractors: Attractor[], x: number, z: number, minDistSq: number): boolean {
    // Dart throwing count is modest (<= ~200 points); linear scan is fine.
    for (let i = attractors.length - 1; i >= 0; i--) {
        const a = attractors[i];
        const dx = a.x - x;
        const dz = a.z - z;
        if (dx * dx + dz * dz < minDistSq) return true;
    }
    return false;
}

function fillUniformFallback(
    rng: TownRandom,
    attractors: Attractor[],
    used: Set<number>,
    radiusCells: number,
    count: number,
    minCenter: number,
    maxAttempts: number,
    ctx?: SamplerContext,
): void {
    for (let attempt = 0; attempt < maxAttempts && attractors.length < count; attempt++) {
        const angle = rng.nextFloat() * Math.PI * 2;
        const distance = Math.sqrt(rng.nextFloat()) * radiusCells * 0.92;
        const x = Math.round(Math.cos(angle) * distance);
        const z = Math.round(Math.sin(angle) * distance);
        tryAdd(attractors, used, x, z, radiusCells, minCenter, rng, ctx);
    }
}

function gaussian2(rng: TownRandom): { x: number; z: number } {
    // Box-Muller transform.
    let u1 = rng.nextFloat();
    if (u1 <= 1e-9) u1 = 1e-9;
    const u2 = rng.nextFloat();
    const mag = Math.sqrt(-2 * Math.log(u1));
    const theta = Math.PI * 2 * u2;
    return { x: Math.cos(theta) * mag, z: Math.sin(theta) * mag };
}
