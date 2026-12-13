import type { MazeMap } from "./mazeMap.ts";
import { CeilValue } from "./mazeMap.ts"
import { LCGRandom } from "../../utils/LCGRandom.ts";
import type { GridCeil } from "../common/base.ts";
import { Direction } from "../common/base.ts";



export class PrimMaze {
    private readonly width: number;
    private readonly height: number;
    private cells: number[][];
    private rand: LCGRandom;

    constructor(
        seed: number = Date.now(),
        width: number = 50,
        height: number = 50
    ) {
        this.width = width;
        this.height = height;
        this.rand = new LCGRandom(
            seed
        );
        this.cells = [];
    }

    /**
     * Odd cells two steps away; the cell in between becomes the passage.
     */
    private findNeighbours(ceil: GridCeil): GridCeil[] {
        const res: GridCeil[] = [];

        for (const dir of Object.values(Direction)) {
            let x = ceil.x;
            let y = ceil.y;

            if (dir === Direction.UP) {
                y -= 2;
            } else if (dir === Direction.DOWN) {
                y += 2;
            } else if (dir === Direction.LEFT) {
                x -= 2;
            } else {
                x += 2;
            }
            // Keep the outer ring as wall so the maze edge stays closed.
            if (x > 0 && x < this.width - 1 && y > 0 && y < this.height - 1) {
                res.push({ x, y });
            }
        }

        return res;
    }

    /**
     * Encode a ceil as a single number: y * width + x.
     * Requires 0 <= x < width and 0 <= y < height, so it is collision-free.
     */
    private key(ceil: GridCeil): number {
        return ceil.y * this.width + ceil.x;
    }

    public generate(): MazeMap {
        // initial maze map, fill all ceils to '1' as for walls
        this.cells = Array.from(
            { length: this.width },
            () => new Array<number>(this.height).fill(CeilValue.WALL)
        );
        // random a start point from the odd coordinate, declire as road
        const start: GridCeil = {
            x:  Math.max(1, Math.floor((this.width - 1) / 2)),
            y:  Math.max(1, Math.floor((this.height - 1) / 2)),
        };
        this.cells[start.x][start.y] = CeilValue.ROAD;

        const frontier: GridCeil[] = [start];
        const visited = new Set<number>([this.key(start)]);

        while (frontier.length > 0) {
            const index = this.rand.nextInt(0, frontier.length);
            const ceil = frontier[index];

            const neighbours = this.findNeighbours(ceil)
                .filter((next) => !visited.has(this.key(next)));
            // skip this ceil
            // remove it, or the random pick will hit it forever
            if (neighbours.length === 0) {
                frontier[index] = frontier[frontier.length - 1];
                frontier.pop();
                continue;
            }
            // rand next ceil
            const next = neighbours[this.rand.nextInt(0, neighbours.length)];
            // mark as road, connext current and next one
            this.cells[(ceil.x + next.x) / 2][(ceil.y + next.y) / 2] = CeilValue.ROAD;
            this.cells[next.x][next.y] = CeilValue.ROAD;
            // add next ceil to fronter
            frontier.push(next);
            // mark current ceil as visited
            visited.add(this.key(next));
        }

        return {
            width: this.width,
            height: this.height,
            ceils: this.cells,
        };
    }
}
