export interface MazeMap {
    readonly width: number;
    readonly height: number;
    readonly ceils: number[][];
}

export const CeilValue = {
    ROAD: 0,
    WALL: 1
}