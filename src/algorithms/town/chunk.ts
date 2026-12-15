/**
 * Chunk / lattice definitions for the town generator.
 *
 * A chunk is 64 world units. Roads live on a 4-unit lattice, so one chunk
 * always contains an integer 16 x 16 grid of road cells. That alignment is
 * what makes roads continuous across chunk borders: a cell never straddles
 * a chunk edge, and both chunks derive it from the same world coordinate.
 */

export const CHUNK_SIZE = 64;
export const ROAD_CELL_SIZE = 4;
export const CELLS_PER_CHUNK = CHUNK_SIZE / ROAD_CELL_SIZE;
export const CELLS_PER_CHUNK_MASK = CELLS_PER_CHUNK * CELLS_PER_CHUNK;

export interface ChunkPos {
    x: number;
    z: number;
}

export interface CellPos {
    x: number;
    z: number;
}

/** A structure start referenced by a chunk (Minecraft: structure start reference). */
export interface StructureStartRef {
    structureId: string;
    anchorChunkX: number;
    anchorChunkZ: number;
    centerX: number;
    centerZ: number;
    radius: number;
}

/**
 * The final, render-ready content of one chunk.
 *
 * `roads` is a row-major mask at ROAD_CELL_SIZE resolution. The demo (and any
 * later road renderer) can draw it without knowing which town produced it.
 */
export interface TownChunkData {
    chunkX: number;
    chunkZ: number;
    roads: Uint8Array;
    /** Number of set cells in `roads`. */
    roadCount: number;
    /** Placement layer (houses/decor/etc.). Same grid as roads, 0 = empty. */
    tiles: Uint8Array;
    /** Number of non-empty placement cells in `tiles`. */
    tileCount: number;
    /** Referenced structure starts whose piece bounds intersect this chunk. */
    starts: StructureStartRef[];
}

const CELL_KEY_BIAS = 1 << 20;
const CELL_KEY_STRIDE = 1 << 21;

/**
 * Fast numeric key for local layout cells (|coordinate| < 2^20).
 * Used in the hot colonization loop, not for world-space storage.
 */
export function cellKey(x: number, z: number): number {
    return (x + CELL_KEY_BIAS) * CELL_KEY_STRIDE + (z + CELL_KEY_BIAS);
}

/**
 * Collision-free key for arbitrary world cells. Layout bounds are exposed with
 * these keys so the generator remains correct for very distant chunks.
 */
export function worldCellKey(x: number, z: number): string {
    return `${x},${z}`;
}

/** Inverse of {@link worldCellKey}; returns null for malformed keys. */
export function parseCellKey(key: string): CellPos | null {
    const sep = key.indexOf(",");
    if (sep < 0) return null;
    const x = Number(key.slice(0, sep));
    const z = Number(key.slice(sep + 1));
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    return { x, z };
}

export function worldToCell(value: number): number {
    return Math.floor(value / ROAD_CELL_SIZE);
}

/** Inclusive world-cell bounds of a chunk. */
export function chunkCellBounds(chunkX: number, chunkZ: number): {
    minX: number;
    minZ: number;
    maxX: number;
    maxZ: number;
} {
    const minX = chunkX * CELLS_PER_CHUNK;
    const minZ = chunkZ * CELLS_PER_CHUNK;
    return {
        minX,
        minZ,
        maxX: minX + CELLS_PER_CHUNK - 1,
        maxZ: minZ + CELLS_PER_CHUNK - 1,
    };
}

export function isRoadCell(data: TownChunkData, localX: number, localZ: number): boolean {
    if (localX < 0 || localZ < 0 || localX >= CELLS_PER_CHUNK || localZ >= CELLS_PER_CHUNK) {
        return false;
    }
    return data.roads[localZ * CELLS_PER_CHUNK + localX] === 1;
}
