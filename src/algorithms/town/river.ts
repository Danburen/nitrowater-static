import { LRUCacheLinked } from "../common/memory.ts";

/**
 * Deterministic river network for the infinite town terrain.
 *
 * Standard heightmap hydrology (D8 flow accumulation) needs a global grid, which
 * is not available in an infinite world. This is the streaming-friendly version
 * of the same idea, commonly called **spring tracing / flow-path accumulation**:
 *
 *   1. Deterministic springs are placed in source cells on higher ground.
 *   2. Every spring is traced downhill along the terrain gradient (with momentum
 *      so it can pass small pits and meander) until it reaches the sea or its
 *      path budget runs out.
 *   3. Each river tile overlays all nearby spring paths and sums their discharge,
 *      so tributaries that share a valley accumulate flow and the river widens.
 *
 * A tile only needs the springs within `max path length + tile diagonal`, so
 * neighbouring tiles see exactly the same paths and produce the same width at
 * their shared cells: no chunk seams.
 */
export interface RiverOptions {
    /** River lattice cell size in world units. */
    cellSize?: number;
    /** Tile size in cells (tile world size = cellSize * tileCells). */
    tileCells?: number;
    /** Halo cells around a tile, used for the flow kernel. */
    marginCells?: number;
    /** One possible spring per source cell of this size (world units). */
    sourceSpacing?: number;
    /** Probability that a source cell holds a spring. */
    sourceChance?: number;
    /** Springs only start above this elevation. */
    minSourceElevation?: number;
    /** Lattice step used while tracing a path (world units). */
    traceCellSize?: number;
    /** Maximum number of traced steps per spring. */
    maxPathSteps?: number;
    /** Direction momentum, 0 = pure gradient, 1 = very straight. */
    momentum?: number;
    /** Random rotation (radians) added to the gradient, for meanders. */
    meander?: number;
    /** Flow value where a cell starts counting as river. */
    riverThreshold?: number;
    minWidth?: number;
    maxWidth?: number;
    widthScale?: number;
    pathCacheCapacity?: number;
    tileCacheCapacity?: number;
}

export interface RiverSample {
    river: boolean;
    /** River width in world units (0 when not a river). */
    width: number;
}

const DEFAULTS: Required<RiverOptions> = {
    cellSize: 4,
    tileCells: 256,
    marginCells: 2,
    sourceSpacing: 192,
    sourceChance: 0.2,
    minSourceElevation: 0.39,
    traceCellSize: 4,
    maxPathSteps: 420,
    momentum: 0.55,
    meander: 0.6,
    riverThreshold: 0.55,
    minWidth: 4,
    maxWidth: 26,
    widthScale: 2.2,
    pathCacheCapacity: 512,
    tileCacheCapacity: 32,
};

interface Spring {
    key: string;
    /** First trace-lattice cell. */
    gx: number;
    gz: number;
    /** Discharge carried by this path. */
    q: number;
}

interface SpringPath {
    /** Flat [x0, z0, x1, z1, ...] trace-lattice cells. */
    points: Int32Array;
    minX: number;
    minZ: number;
    maxX: number;
    maxZ: number;
    q: number;
}

interface RiverTile {
    /** Width in world units per cell; 0 = no river. */
    width: Uint8Array;
}

const DIRS: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
];

const NORM_DIRS: ReadonlyArray<readonly [number, number]> = DIRS.map(([x, z]) => {
    const l = Math.hypot(x, z);
    return [x / l, z / l] as const;
});

/** Cheap local deterministic hash in [0, 1) (no bigint in the hot path). */
function hash01(x: number, z: number, seed: number): number {
    let h = Math.imul(x, 374761393) + Math.imul(z, 668265263) + (seed | 0);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export class RiverNetwork {
    private readonly elevationAt: (worldX: number, worldZ: number) => number;
    private readonly seaLevel: number;
    private readonly seed: number;
    private readonly opts: Required<RiverOptions>;
    private readonly paths: LRUCacheLinked<string, SpringPath>;
    private readonly tiles: LRUCacheLinked<string, RiverTile>;

    constructor(
        elevationAt: (worldX: number, worldZ: number) => number,
        seaLevel: number,
        seed: number,
        options: RiverOptions = {},
    ) {
        this.elevationAt = elevationAt;
        this.seaLevel = seaLevel;
        this.seed = seed | 0;
        this.opts = { ...DEFAULTS, ...options };
        this.paths = new LRUCacheLinked(options.pathCacheCapacity ?? DEFAULTS.pathCacheCapacity);
        this.tiles = new LRUCacheLinked(options.tileCacheCapacity ?? DEFAULTS.tileCacheCapacity);
    }

    /** River lookup for one world-space point. */
    public sample(worldX: number, worldZ: number): RiverSample {
        const tileSize = this.opts.tileCells * this.opts.cellSize;
        const tileX = Math.floor(worldX / tileSize);
        const tileZ = Math.floor(worldZ / tileSize);
        const tile = this.getTile(tileX, tileZ);
        const localX = Math.floor((worldX - tileX * tileSize) / this.opts.cellSize);
        const localZ = Math.floor((worldZ - tileZ * tileSize) / this.opts.cellSize);
        const ix = Math.min(this.opts.tileCells - 1, Math.max(0, localX));
        const iz = Math.min(this.opts.tileCells - 1, Math.max(0, localZ));
        const width = tile.width[iz * this.opts.tileCells + ix];
        return { river: width > 0, width };
    }

    private getTile(tileX: number, tileZ: number): RiverTile {
        const key = `${tileX},${tileZ}`;
        const cached = this.tiles.get(key);
        if (cached) return cached;
        const tile = this.bakeTile(tileX, tileZ);
        this.tiles.set(key, tile);
        return tile;
    }

    private bakeTile(tileX: number, tileZ: number): RiverTile {
        const o = this.opts;
        const tileSize = o.tileCells * o.cellSize;
        const workCells = o.tileCells + o.marginCells * 2;
        const originX = tileX * tileSize - o.marginCells * o.cellSize;
        const originZ = tileZ * tileSize - o.marginCells * o.cellSize;
        const flow = new Float32Array(workCells * workCells);

        // Include every spring whose path can reach this tile's flow kernel.
        const maxPathWorld = o.maxPathSteps * o.traceCellSize * Math.SQRT2;
        const tileDiagonal = Math.SQRT2 * tileSize * 0.5;
        const radius = maxPathWorld + tileDiagonal + o.cellSize * 2;
        const centerX = (tileX + 0.5) * tileSize;
        const centerZ = (tileZ + 0.5) * tileSize;
        const minSx = Math.floor((centerX - radius) / o.sourceSpacing);
        const maxSx = Math.ceil((centerX + radius) / o.sourceSpacing);
        const minSz = Math.floor((centerZ - radius) / o.sourceSpacing);
        const maxSz = Math.ceil((centerZ + radius) / o.sourceSpacing);

        const workMinX = originX;
        const workMinZ = originZ;
        const workMaxX = originX + workCells * o.cellSize;
        const workMaxZ = originZ + workCells * o.cellSize;
        const trace = o.traceCellSize;

        for (let sz = minSz; sz <= maxSz; sz++) {
            for (let sx = minSx; sx <= maxSx; sx++) {
                const spring = this.getSpring(sx, sz);
                if (!spring) continue;
                const path = this.getPath(spring);
                const pad = o.cellSize * 2;
                if (
                    (path.maxX + 0.5) * trace + pad < workMinX ||
                    (path.minX + 0.5) * trace - pad > workMaxX ||
                    (path.maxZ + 0.5) * trace + pad < workMinZ ||
                    (path.minZ + 0.5) * trace - pad > workMaxZ
                ) {
                    continue;
                }

                const points = path.points;
                for (let i = 0; i < points.length; i += 2) {
                    const worldX = (points[i] + 0.5) * trace;
                    const worldZ = (points[i + 1] + 0.5) * trace;
                    const cx = Math.floor((worldX - originX) / o.cellSize);
                    const cz = Math.floor((worldZ - originZ) / o.cellSize);
                    this.addKernel(flow, workCells, cx, cz, path.q);
                }
            }
        }

        const width = new Uint8Array(o.tileCells * o.tileCells);
        for (let iz = 0; iz < o.tileCells; iz++) {
            for (let ix = 0; ix < o.tileCells; ix++) {
                const f = flow[(iz + o.marginCells) * workCells + (ix + o.marginCells)];
                if (f < o.riverThreshold) continue;
                const extra = Math.max(0, f - o.riverThreshold);
                const w = Math.min(o.maxWidth, o.minWidth + o.widthScale * Math.sqrt(extra));
                width[iz * o.tileCells + ix] = Math.round(w);
            }
        }
        return { width };
    }

    /** Add one path sample plus a small smoothing kernel (helps parallel paths merge). */
    private addKernel(flow: Float32Array, workCells: number, cx: number, cz: number, q: number): void {
        const add = (x: number, z: number, weight: number) => {
            if (x < 0 || z < 0 || x >= workCells || z >= workCells) return;
            flow[z * workCells + x] += q * weight;
        };
        add(cx, cz, 1);
        add(cx + 1, cz, 0.3);
        add(cx - 1, cz, 0.3);
        add(cx, cz + 1, 0.3);
        add(cx, cz - 1, 0.3);
        add(cx + 1, cz + 1, 0.12);
        add(cx - 1, cz + 1, 0.12);
        add(cx + 1, cz - 1, 0.12);
        add(cx - 1, cz - 1, 0.12);
    }

    private getSpring(sourceX: number, sourceZ: number): Spring | null {
        const o = this.opts;
        if (hash01(sourceX, sourceZ, this.seed ^ 0x51ed270b) >= o.sourceChance) return null;

        // A deterministic point inside the source cell, biased away from the edge.
        const u = 0.15 + hash01(sourceX, sourceZ, this.seed ^ 0x1b873593) * 0.7;
        const v = 0.15 + hash01(sourceX, sourceZ, this.seed ^ 0xcc9e2d51) * 0.7;
        const wx = (sourceX + u) * o.sourceSpacing;
        const wz = (sourceZ + v) * o.sourceSpacing;
        if (this.elevationAt(wx, wz) < o.minSourceElevation) return null;

        const q = 0.7 + hash01(sourceX, sourceZ, this.seed ^ 0x9e3779b9) * 1.3;
        return {
            key: `${sourceX},${sourceZ}`,
            gx: Math.round(wx / o.traceCellSize - 0.5),
            gz: Math.round(wz / o.traceCellSize - 0.5),
            q,
        };
    }

    private getPath(spring: Spring): SpringPath {
        const cached = this.paths.get(spring.key);
        if (cached) return cached;
        const path = this.tracePath(spring);
        this.paths.set(spring.key, path);
        return path;
    }

    private tracePath(spring: Spring): SpringPath {
        const o = this.opts;
        const cell = o.traceCellSize;
        const points: number[] = [];
        const seen = new Set<string>();
        let gx = spring.gx;
        let gz = spring.gz;
        let dx = 0;
        let dz = 1;
        let climb = 0;

        for (let step = 0; step < o.maxPathSteps; step++) {
            const worldX = (gx + 0.5) * cell;
            const worldZ = (gz + 0.5) * cell;
            const elevation = this.elevationAt(worldX, worldZ);
            if (elevation < this.seaLevel) break;

            points.push(gx, gz);
            const key = `${gx},${gz}`;
            seen.add(key);

            // Terrain gradient from central differences.
            const ex1 = this.elevationAt(worldX + cell, worldZ);
            const ex0 = this.elevationAt(worldX - cell, worldZ);
            const ez1 = this.elevationAt(worldX, worldZ + cell);
            const ez0 = this.elevationAt(worldX, worldZ - cell);
            let wantX = -(ex1 - ex0);
            let wantZ = -(ez1 - ez0);
            const wantLength = Math.hypot(wantX, wantZ);
            if (wantLength > 1e-9) {
                wantX /= wantLength;
                wantZ /= wantLength;
            } else {
                wantX = 0;
                wantZ = 0;
            }

            // Rotate the desired direction slightly with deterministic noise.
            const angle = (hash01(gx, gz, this.seed ^ 0x7f4a7c15) - 0.5) * o.meander;
            const ca = Math.cos(angle);
            const sa = Math.sin(angle);
            const rx = wantX * ca - wantZ * sa;
            const rz = wantX * sa + wantZ * ca;
            let dirX = dx * o.momentum + rx;
            let dirZ = dz * o.momentum + rz;
            const dirLength = Math.hypot(dirX, dirZ) || 1;
            dirX /= dirLength;
            dirZ /= dirLength;

            let bestDot = -Infinity;
            let bestX = 0;
            let bestZ = 0;
            let bestDx = 0;
            let bestDz = 0;
            for (let i = 0; i < DIRS.length; i++) {
                const [nx, nz] = NORM_DIRS[i];
                const dot = nx * dirX + nz * dirZ;
                if (dot < -0.05) continue;
                if (dot > bestDot) {
                    bestDot = dot;
                    bestX = gx + DIRS[i][0];
                    bestZ = gz + DIRS[i][1];
                    bestDx = DIRS[i][0];
                    bestDz = DIRS[i][1];
                }
            }
            if (bestDot === -Infinity) {
                // Only backwards is available; stop instead of climbing the bank.
                break;
            }

            // Do not climb for long: a path that leaves a basin is a lake outflow,
            // but a path that keeps climbing is running up a ridge.
            const nextElevation = this.elevationAt((bestX + 0.5) * cell, (bestZ + 0.5) * cell);
            if (nextElevation > elevation + 1e-6) {
                climb++;
                if (climb > 6) break;
            } else {
                climb = 0;
            }

            gx = bestX;
            gz = bestZ;
            const len = Math.hypot(bestDx, bestDz) || 1;
            dx = bestDx / len;
            dz = bestDz / len;

            const nextKey = `${gx},${gz}`;
            if (seen.has(nextKey)) {
                // Deterministic sideways nudge on a loop.
                gx += Math.round(-dz) || 1;
                gz += Math.round(dx);
            }
        }

        let minX = Infinity;
        let minZ = Infinity;
        let maxX = -Infinity;
        let maxZ = -Infinity;
        for (let i = 0; i < points.length; i += 2) {
            if (points[i] < minX) minX = points[i];
            if (points[i] > maxX) maxX = points[i];
            if (points[i + 1] < minZ) minZ = points[i + 1];
            if (points[i + 1] > maxZ) maxZ = points[i + 1];
        }
        if (points.length === 0) {
            minX = maxX = spring.gx;
            minZ = maxZ = spring.gz;
        }
        return {
            points: Int32Array.from(points),
            minX,
            minZ,
            maxX,
            maxZ,
            q: spring.q,
        };
    }
}
