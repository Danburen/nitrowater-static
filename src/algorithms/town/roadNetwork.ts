import { cellKey, worldCellKey } from "./chunk.ts";
import type { CellPos } from "./chunk.ts";
import { TownRandom, seed32 } from "./random.ts";
import { periodicNoise2D } from "../noise/perlin.ts";
import { resolveAttractorMode, scatterAttractors } from "./attractors.ts";
import type { Attractor, AttractorMode, AttractorModeOption } from "./attractors.ts";
import type { TownTerrain } from "./terrain.ts";

export interface RoadLayoutOptions {
    cellSize: number;
    radius: number;
    attractorCount: number;
    influenceRadius: number;
    maxLife: number;
    maxRoadCells: number;
    maxIterations: number;
    /** Attractor distribution mode (default: "uniform"). "auto" picks by seed. */
    attractorMode?: AttractorModeOption;
    /** Terrain used to bias attractor placement and road growth. */
    terrain?: TownTerrain;
    /** Seed-derived growth multiplier used for this layout (metadata). */
    growthScale?: number;
}

export interface RoadSegment {
    /** World-space center of the source lattice cell. */
    x1: number;
    z1: number;
    /** World-space center of the destination lattice cell. */
    x2: number;
    z2: number;
}

export interface TownRoadLayout {
    /** World cell that owns the town center (anchor/radius center). */
    centerCell: CellPos;
    /** World cell where road colonization actually starts (may be offset from centerCell). */
    rootCell: CellPos;
    radiusCells: number;
    cellSize: number;
    /** Baked road cells in world lattice coordinates. */
    cells: CellPos[];
    /** Same world cells as collision-free string keys, for O(1) lookups. */
    cellKeys: Set<string>;
    /** Lattice-edge list; useful if a later demo draws smooth roads. */
    segments: RoadSegment[];
    /** Attractor points (world lattice coords) used to grow this town. */
    attractors: CellPos[];
    /** Resolved attractor distribution used for this town. */
    attractorMode: AttractorMode;
    /** Seed-derived growth multiplier applied to this town. */
    growthScale: number;
    /** Branch max-life (lattice steps) used for this town. */
    maxLife: number;
    bounds: {
        minX: number;
        minZ: number;
        maxX: number;
        maxZ: number;
    };
}

interface Branch {
    x: number;
    z: number;
    dx: number;
    dz: number;
    life: number;
}

const DIRS: ReadonlyArray<readonly [number, number]> = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
];

// Reproduces the weights used by Sample_road.html, retuned for a 60-cell town.
const ATTRACT_WEIGHT = 1.5;
const INERTIA_WEIGHT = 0.55;
const NOISE_WEIGHT = 0.5;
const MAX_BRANCHES = 640;

/**
 * Bake one town's road network with lattice **space colonization.**
 *
 * The output is entirely a function of `seed` and `centerCell`. No chunk
 * information is involved, so every chunk that references this town sees the
 * same layout.
 */
export function generateTownRoadLayout(
    seed: number | bigint,
    centerCell: CellPos,
    options: RoadLayoutOptions,
): TownRoadLayout {
    const radiusCells = Math.max(1, Math.floor(options.radius / options.cellSize));
    const radiusSq = radiusCells * radiusCells;

    const layoutSeed = seed32(seed, 0x5f356495);
    const noiseSalt = seed32(seed, 0x1b873593);
    const rng = new TownRandom(seed32(layoutSeed, 0x9e3779b9, 0x85ebca6b));

    const attractorMode = resolveAttractorMode(options.attractorMode ?? "auto", layoutSeed);

    // Local lattice cell -> world position (used by attractors and road scoring).
    const worldX = (cellX: number) => (centerCell.x + cellX + 0.5) * options.cellSize;
    const worldZ = (cellZ: number) => (centerCell.z + cellZ + 0.5) * options.cellSize;

    const terrain = options.terrain;
    const weight = terrain
        ? (lx: number, lz: number) => terrain.suitability(worldX(lx), worldZ(lz))
        : undefined;

    // Offset the growth root from the geometric center so towns are not forced
    // into a radial/star shape. The root stays inside the same radius disc, so
    // chunk reference reach and bounds assumptions are unchanged.
    const root = pickRootOffset(rng, radiusCells, terrain, worldX, worldZ);

    const attractors = scatterAttractors(
        rng,
        radiusCells,
        options.attractorCount,
        attractorMode,
        { minCenterDistance: 3, weight },
    );
    const attractorAt = new Map<number, Attractor>();
    for (const attractor of attractors) {
        attractorAt.set(cellKey(attractor.x, attractor.z), attractor);
    }
    consumeAttractors(attractorAt, root.x, root.z);

    const cells: CellPos[] = [{ x: root.x, z: root.z }];
    const cellKeys = new Set<number>([cellKey(root.x, root.z)]);
    const segments: RoadSegment[] = [];

    let branches: Branch[] = [{ x: root.x, z: root.z, dx: 0, dz: 0, life: 0 }];

    for (let iteration = 0; iteration < options.maxIterations; iteration++) {
        if (attractors.every((attractor) => !attractor.active)) break;

        const steer = branches.map(() => ({ x: 0, z: 0, count: 0 }));
        // Every active attractor pulls its nearest branch.
        for (const attractor of attractors) {
            if (!attractor.active) continue;
            let bestIndex = -1;
            let bestDistSq = Number.POSITIVE_INFINITY;
            // try calculating best dist between current attractor and all branches
            for (let i = 0; i < branches.length; i++) {
                const branch = branches[i];
                const dx = attractor.x - branch.x;
                const dz = attractor.z - branch.z;
                const distSq = dx * dx + dz * dz;
                if (distSq < bestDistSq) {
                    bestDistSq = distSq;
                    bestIndex = i;
                }
            }
            if (bestIndex < 0 || bestDistSq > options.influenceRadius * options.influenceRadius) continue;
            // calculate direction vector for nearest branch which is pending to be pulled.
            const branch = branches[bestIndex];
            const dx = attractor.x - branch.x;
            const dz = attractor.z - branch.z;
            const length = Math.sqrt(bestDistSq) || 1;
            // sum every steer attraction factor(direction vector)
            steer[bestIndex].x += dx / length;
            steer[bestIndex].z += dz / length;
            steer[bestIndex].count++;
        }
        // Each pulled branch grows one lattice step.
        const next: Branch[] = [];
        let moved = 0;
        for (let i = 0; i < branches.length; i++) {
            const branch = branches[i];
            const direction = steer[i];
            if (direction.count === 0) continue;
            if (branch.life > options.maxLife) continue; // ran out branch life, cut(stop growing)
            // calculate new direction vector for single branch(normalized sum of attraction factors)
            const length = Math.hypot(direction.x, direction.z) || 1;
            const vAx = direction.x / length;
            const vAz = direction.z / length;
            // noise for the colonization path
            const noise = periodicNoise2D(
                branch.x * 0.12,
                branch.z * 0.12,
                0,
                0,
                noiseSalt,
            );
            // evaluate expansion score for each of the 4 lattice directions since we're on a regular lattice
            let bestX = 0;
            let bestZ = 0;
            let bestDx = 0;
            let bestDz = 0;
            let bestScore = Number.NEGATIVE_INFINITY;

            for (const [dx, dz] of DIRS) {
                const nx = branch.x + dx;
                const nz = branch.z + dz;
                if (nx * nx + nz * nz > radiusSq) continue;
                if (cellKeys.has(cellKey(nx, nz))) continue;

                const attractScore = vAx * dx + vAz * dz;
                const inertiaScore = branch.dx * dx + branch.dz * dz;
                const perpendicular = dx * -vAz + dz * vAx;
                const noiseScore = noise * perpendicular;
                const suitability = terrain ? terrain.suitability(worldX(nx), worldZ(nz)) : 1;
                if (terrain && suitability <= 0) continue;
                const terrainScore = terrain ? (suitability - 0.5) * 1.4 : 0;
                const score =
                    ATTRACT_WEIGHT * attractScore +
                    INERTIA_WEIGHT * inertiaScore +
                    NOISE_WEIGHT * noiseScore +
                    terrainScore;

                if (score > bestScore) {
                    bestScore = score;
                    bestX = nx;
                    bestZ = nz;
                    bestDx = dx;
                    bestDz = dz;
                }
            }

            if (bestScore === Number.NEGATIVE_INFINITY) continue;

            const key = cellKey(bestX, bestZ);
            if (cellKeys.has(key)) continue;

            const ate = consumeAttractors(attractorAt, bestX, bestZ);
            cellKeys.add(key);
            cells.push({ x: bestX, z: bestZ });
            segments.push({
                x1: worldX(branch.x),
                z1: worldZ(branch.z),
                x2: worldX(bestX),
                z2: worldZ(bestZ),
            });
            moved++;

            if (next.length < MAX_BRANCHES) {
                next.push({
                    x: bestX,
                    z: bestZ,
                    dx: bestDx,
                    dz: bestDz,
                    life: ate ? 0 : branch.life + 1,
                });
            }

            if (cells.length >= options.maxRoadCells) break;
        }

        if (moved === 0) break;

        branches = branches.concat(next).filter((branch) => branch.life <= options.maxLife);
        if (cells.length >= options.maxRoadCells) break;
    }
    // evaluate the bounding box of the road layout in world coordinates
    let minX = Number.POSITIVE_INFINITY;
    let minZ = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxZ = Number.NEGATIVE_INFINITY;
    for (const cell of cells) {
        if (cell.x < minX) minX = cell.x;
        if (cell.z < minZ) minZ = cell.z;
        if (cell.x > maxX) maxX = cell.x;
        if (cell.z > maxZ) maxZ = cell.z;
    }

    const worldCells = cells.map((cell) => ({
        x: centerCell.x + cell.x,
        z: centerCell.z + cell.z,
    }));
    const worldCellKeys = new Set<string>();
    for (const cell of worldCells) {
        worldCellKeys.add(worldCellKey(cell.x, cell.z));
    }
    const worldAttractors = attractors.map((a) => ({
        x: centerCell.x + a.x,
        z: centerCell.z + a.z,
    }));

    return {
        centerCell,
        rootCell: { x: centerCell.x + root.x, z: centerCell.z + root.z },
        radiusCells,
        cellSize: options.cellSize,
        cells: worldCells,
        cellKeys: worldCellKeys,
        segments,
        attractors: worldAttractors,
        attractorMode,
        growthScale: options.growthScale ?? 1,
        maxLife: options.maxLife,
        bounds: {
            minX: centerCell.x + minX,
            minZ: centerCell.z + minZ,
            maxX: centerCell.x + maxX,
            maxZ: centerCell.z + maxZ,
        },
    };
}

const ROOT_MIN_SUITABILITY = 0.05;
const ROOT_GOOD_SUITABILITY = 0.5;
const ROOT_MIN_RADIUS_FRACTION = 0.25;
const ROOT_MAX_RADIUS_FRACTION = 0.6;
const ROOT_SEARCH_ATTEMPTS = 12;

/**
 * Pick a deterministic local root offset inside the town disc. Prefers a
 * buildable terrain cell (suitability >= 0.5) and otherwise keeps the best
 * non-water candidate; falls back to the center when nothing is buildable.
 */
function pickRootOffset(
    rng: TownRandom,
    radiusCells: number,
    terrain: TownTerrain | undefined,
    worldX: (lx: number) => number,
    worldZ: (lz: number) => number,
): CellPos {
    const minDist = radiusCells * ROOT_MIN_RADIUS_FRACTION;
    const maxDist = radiusCells * ROOT_MAX_RADIUS_FRACTION;
    let best: CellPos | null = null;
    let bestSuitability = -1;

    for (let attempt = 0; attempt < ROOT_SEARCH_ATTEMPTS; attempt++) {
        const angle = rng.nextFloat() * Math.PI * 2;
        const distance = minDist + rng.nextFloat() * (maxDist - minDist);
        const x = Math.round(Math.cos(angle) * distance);
        const z = Math.round(Math.sin(angle) * distance);
        if (x === 0 && z === 0) continue;
        if (!terrain) return { x, z };

        const suitability = terrain.suitability(worldX(x), worldZ(z));
        if (suitability <= ROOT_MIN_SUITABILITY) continue;
        if (suitability >= ROOT_GOOD_SUITABILITY) return { x, z };
        if (suitability > bestSuitability) {
            best = { x, z };
            bestSuitability = suitability;
        }
    }
    return best ?? { x: 0, z: 0 };
}

/** A road claims every attractor on or directly beside its new cell. */
function consumeAttractors(
    attractorAt: Map<number, Attractor>,
    x: number,
    z: number,
): boolean {
    let ate = false;
    for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
            if (Math.abs(dx) + Math.abs(dz) > 1) continue; // filtered to four expend direction
            const attractor = attractorAt.get(cellKey(x + dx, z + dz));
            if (!attractor || !attractor.active) continue;
            attractor.active = false;
            ate = true;
        }
    }
    return ate;
}

/** Debug helper: mark a town layout into an arbitrary lattice window. */
export function markLayoutIntoMask(
    layout: TownRoadLayout,
    minCellX: number,
    minCellZ: number,
    width: number,
    height: number,
    mask: Uint8Array,
): number {
    let count = 0;
    for (const cell of layout.cells) {
        const localX = cell.x - minCellX;
        const localZ = cell.z - minCellZ;
        if (localX < 0 || localZ < 0 || localX >= width || localZ >= height) continue;
        const index = localZ * width + localX;
        if (mask[index] === 1) continue;
        mask[index] = 1;
        count++;
    }
    return count;
}
