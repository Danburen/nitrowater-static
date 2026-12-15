/** Inclusive world-cell bounds (ROAD_CELL_SIZE lattice). */
export interface BoundingBox {
    minX: number;
    minZ: number;
    maxX: number;
    maxZ: number;
}

export function intersectsBoundingBox(a: BoundingBox, b: BoundingBox): boolean {
    return (
        a.maxX >= b.minX &&
        a.minX <= b.maxX &&
        a.maxZ >= b.minZ &&
        a.minZ <= b.maxZ
    );
}