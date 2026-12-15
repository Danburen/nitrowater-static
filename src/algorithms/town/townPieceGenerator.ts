import { TownRandom, seed32 } from "./random.ts";
import { worldCellKey } from "./chunk.ts";
import type { CellPos } from "./chunk.ts";
import type { TownRoadLayout } from "./roadNetwork.ts";
import { TileId } from "./placement.ts";
import type {
    HousePlacement,
    HouseShapeId,
    PlacementOptions,
    TownPlacement,
} from "./placement.ts";

interface PlotCell {
    x: number;
    z: number;
    dist: number;
}

interface HouseShapeVariant {
    shape: HouseShapeId;
    weight: number;
    cells: ReadonlyArray<readonly [number, number]>;
}

/**
 * House footprints in local cell coordinates (min corner 0,0), all rotations
 * spelled out explicitly. `Single` stays as a fallback for tight plots.
 */
const HOUSE_SHAPES: readonly HouseShapeVariant[] = [
    { shape: "O", weight: 2, cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
    { shape: "L", weight: 2.5, cells: [[0, 0], [1, 0], [0, 1]] },
    { shape: "L", weight: 2.5, cells: [[0, 0], [1, 0], [1, 1]] },
    { shape: "L", weight: 2.5, cells: [[0, 0], [0, 1], [1, 1]] },
    { shape: "L", weight: 2.5, cells: [[1, 0], [0, 1], [1, 1]] },
    { shape: "I", weight: 1.5, cells: [[0, 0], [1, 0], [2, 0]] },
    { shape: "I", weight: 1.5, cells: [[0, 0], [0, 1], [0, 2]] },
    { shape: "Single", weight: 1, cells: [[0, 0]] },
];

const DIR4: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
];

/** Suitability <= 0.05 covers ocean/lake (0) and rivers (0.05). */
const MIN_BUILDABLE_SUITABILITY = 0.05;

/**
 * Generate town placement (houses/yard/garden/decor) around a baked road layout.
 *
 * Pipeline:
 *   1. Sample terrain into a cached buildable mask.
 *   2. BFS distance field from roads, expanding only through buildable cells.
 *   3. Collect frontage plots (distance 1..2) and pack multi-cell house
 *      footprints (I/L/O/Single) into them, then fill leftover cells.
 *   4. Secondary fill for distance >= 2.
 */
export function generateTownPlacement(
    layout: TownRoadLayout,
    seed: number | bigint,
    options: PlacementOptions = {},
): TownPlacement {
    const maxDistance = options.maxDistance ?? 4;
    const minPlotSize = options.minPlotSize ?? 4;
    const frontageMax = Math.min(maxDistance, 2);
    const rng = new TownRandom(seed32(seed, 0x57a1c03d));

    const road = layout.cellKeys;
    const bounds = {
        minX: layout.bounds.minX - 2,
        minZ: layout.bounds.minZ - 2,
        maxX: layout.bounds.maxX + 2,
        maxZ: layout.bounds.maxZ + 2,
    };
    const w = bounds.maxX - bounds.minX + 1;
    const h = bounds.maxZ - bounds.minZ + 1;
    const size = w * h;
    const idx = (x: number, z: number) => (z - bounds.minZ) * w + (x - bounds.minX);
    const inBounds = (x: number, z: number) =>
        x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ;

    // 1) Sample terrain once per cell; later checks are O(1) mask lookups.
    const buildable = new Uint8Array(size);
    const terrain = options.terrain;
    if (terrain) {
        for (let z = bounds.minZ; z <= bounds.maxZ; z++) {
            for (let x = bounds.minX; x <= bounds.maxX; x++) {
                const suitability = terrain.suitability(
                    (x + 0.5) * layout.cellSize,
                    (z + 0.5) * layout.cellSize,
                );
                buildable[idx(x, z)] = suitability > MIN_BUILDABLE_SUITABILITY ? 1 : 0;
            }
        }
    } else {
        buildable.fill(1);
    }

    // 2) Distance field from roads (4-neighborhood BFS), restricted to
    //    buildable cells so water/rivers split plots instead of bridging them.
    const dist = new Int16Array(size);
    dist.fill(-1);
    const qx = new Int32Array(size);
    const qz = new Int32Array(size);
    let head = 0;
    let tail = 0;
    for (const c of layout.cells) {
        if (!inBounds(c.x, c.z)) continue;
        const i = idx(c.x, c.z);
        if (dist[i] === 0) continue;
        dist[i] = 0;
        qx[tail] = c.x;
        qz[tail] = c.z;
        tail++;
    }
    while (head < tail) {
        const x = qx[head];
        const z = qz[head];
        const d = dist[idx(x, z)];
        head++;
        if (d >= maxDistance) continue;
        for (const [dx, dz] of DIR4) {
            const nx = x + dx;
            const nz = z + dz;
            if (!inBounds(nx, nz)) continue;
            const ni = idx(nx, nz);
            if (dist[ni] !== -1 || buildable[ni] === 0) continue;
            dist[ni] = d + 1;
            qx[tail] = nx;
            qz[tail] = nz;
            tail++;
        }
    }

    const tiles = new Map<string, TileId>();
    const houses: HousePlacement[] = [];
    const used = new Uint8Array(size); // 0 free, 1 assigned to plot, 2 secondary fill

    // 3) Frontage plots: buildable connected components of dist in [1, frontageMax].
    const plots = collectPlots(dist, used, bounds, 1, frontageMax);
    for (const plot of plots) {
        if (plot.length < minPlotSize) {
            for (const cell of plot) {
                used[idx(cell.x, cell.z)] = 1;
                tiles.set(
                    worldCellKey(cell.x, cell.z),
                    rng.nextFloat() < 0.5 ? TileId.Yard : TileId.Decor,
                );
            }
            continue;
        }
        placePlot(plot, road, used, buildable, tiles, houses, rng, bounds);
    }

    // 4) Secondary fill: dist==2 yards/gardens, dist>=3 decor.
    for (let z = bounds.minZ; z <= bounds.maxZ; z++) {
        for (let x = bounds.minX; x <= bounds.maxX; x++) {
            const i = idx(x, z);
            const d = dist[i];
            if (d <= 0 || used[i]) continue;
            const roll = rng.nextFloat();
            if (d === 2) {
                if (roll < 0.55) tiles.set(worldCellKey(x, z), TileId.Yard);
                else if (roll < 0.85) tiles.set(worldCellKey(x, z), TileId.Garden);
            } else if (d === 3) {
                if (roll < 0.35) tiles.set(worldCellKey(x, z), TileId.Garden);
                else if (roll < 0.5) tiles.set(worldCellKey(x, z), TileId.Decor);
            } else {
                if (roll < 0.18) tiles.set(worldCellKey(x, z), TileId.Decor);
            }
            used[i] = 2;
        }
    }

    return { tiles, bounds, houses };
}

function collectPlots(
    dist: Int16Array,
    used: Uint8Array,
    bounds: { minX: number; minZ: number; maxX: number; maxZ: number },
    distMin: number,
    distMax: number,
): PlotCell[][] {
    const w = bounds.maxX - bounds.minX + 1;
    const h = bounds.maxZ - bounds.minZ + 1;
    const idx = (x: number, z: number) => (z - bounds.minZ) * w + (x - bounds.minX);
    const seen = new Uint8Array(w * h);
    const plots: PlotCell[][] = [];
    for (let z = bounds.minZ; z <= bounds.maxZ; z++) {
        for (let x = bounds.minX; x <= bounds.maxX; x++) {
            const i = idx(x, z);
            const d = dist[i];
            if (seen[i] || used[i] || d < distMin || d > distMax) continue;
            const stackX = [x];
            const stackZ = [z];
            seen[i] = 1;
            const cells: PlotCell[] = [];
            while (stackX.length > 0) {
                const cx = stackX.pop() as number;
                const cz = stackZ.pop() as number;
                const cd = dist[idx(cx, cz)];
                cells.push({ x: cx, z: cz, dist: cd });
                for (const [dx, dz] of DIR4) {
                    const nx = cx + dx;
                    const nz = cz + dz;
                    if (nx < bounds.minX || nx > bounds.maxX || nz < bounds.minZ || nz > bounds.maxZ) continue;
                    const ni = idx(nx, nz);
                    if (seen[ni] || used[ni]) continue;
                    const nd = dist[ni];
                    if (nd < distMin || nd > distMax) continue;
                    seen[ni] = 1;
                    stackX.push(nx);
                    stackZ.push(nz);
                }
            }
            plots.push(cells);
        }
    }
    return plots;
}

/**
 * Pack house footprints into one frontage plot, then fill leftover cells with
 * yard/garden/decor. Greedy with deterministic anchor order (no backtracking).
 */
function placePlot(
    plot: PlotCell[],
    road: Set<string>,
    used: Uint8Array,
    buildable: Uint8Array,
    tiles: Map<string, TileId>,
    houses: HousePlacement[],
    rng: TownRandom,
    bounds: { minX: number; minZ: number; maxX: number; maxZ: number },
): void {
    const w = bounds.maxX - bounds.minX + 1;
    const idx = (x: number, z: number) => (z - bounds.minZ) * w + (x - bounds.minX);
    const inPlot = new Set<string>();
    for (const cell of plot) inPlot.add(worldCellKey(cell.x, cell.z));

    // Deterministic shuffle of candidate anchor cells.
    const order = plot.slice();
    for (let i = order.length - 1; i > 0; i--) {
        const j = rng.nextInt(i + 1);
        const t = order[i];
        order[i] = order[j];
        order[j] = t;
    }

    const maxHouses = Math.max(1, Math.floor(plot.length / 4));
    const houseCells = new Set<string>();
    let houseCount = 0;

    const isFreeCell = (x: number, z: number): boolean => {
        const k = worldCellKey(x, z);
        if (!inPlot.has(k) || road.has(k) || houseCells.has(k)) return false;
        if (buildable[idx(x, z)] === 0) return false;
        for (const [dx, dz] of DIR4) {
            if (houseCells.has(worldCellKey(x + dx, z + dz))) return false;
        }
        return true;
    };

    const hasRoadNeighbor = (x: number, z: number): boolean => {
        for (const [dx, dz] of DIR4) {
            if (road.has(worldCellKey(x + dx, z + dz))) return true;
        }
        return false;
    };

    for (const anchor of order) {
        if (houseCount >= maxHouses) break;

        // Gather shape variants that fully fit at this anchor.
        const candidates: HouseShapeVariant[] = [];
        let totalWeight = 0;
        for (const variant of HOUSE_SHAPES) {
            let fits = true;
            let touchesRoad = false;
            for (const [dx, dz] of variant.cells) {
                const x = anchor.x + dx;
                const z = anchor.z + dz;
                if (!isFreeCell(x, z)) {
                    fits = false;
                    break;
                }
                if (!touchesRoad && hasRoadNeighbor(x, z)) touchesRoad = true;
            }
            if (!fits || !touchesRoad) continue;
            candidates.push(variant);
            totalWeight += variant.weight;
        }
        if (candidates.length === 0) continue;

        let roll = rng.nextFloat() * totalWeight;
        let chosen = candidates[candidates.length - 1];
        for (const variant of candidates) {
            roll -= variant.weight;
            if (roll <= 0) {
                chosen = variant;
                break;
            }
        }

        const cells: CellPos[] = chosen.cells.map(([dx, dz]) => ({
            x: anchor.x + dx,
            z: anchor.z + dz,
        }));
        houses.push({ anchor: { x: anchor.x, z: anchor.z }, shape: chosen.shape, cells });
        houseCount++;
        for (const cell of cells) {
            const k = worldCellKey(cell.x, cell.z);
            houseCells.add(k);
            tiles.set(k, TileId.House);
        }
    }

    // Fill remaining cells: yard next to houses, mixed yard/garden/decor elsewhere.
    for (const cell of plot) {
        const k = worldCellKey(cell.x, cell.z);
        if (!houseCells.has(k)) {
            let adjacentToHouse = false;
            for (const [dx, dz] of DIR4) {
                if (houseCells.has(worldCellKey(cell.x + dx, cell.z + dz))) {
                    adjacentToHouse = true;
                    break;
                }
            }
            if (adjacentToHouse) {
                tiles.set(k, rng.nextFloat() < 0.75 ? TileId.Yard : TileId.Garden);
            } else {
                const roll = rng.nextFloat();
                if (roll < 0.55) tiles.set(k, TileId.Yard);
                else if (roll < 0.85) tiles.set(k, TileId.Garden);
                else tiles.set(k, TileId.Decor);
            }
        }
        used[idx(cell.x, cell.z)] = 1;
    }
}
