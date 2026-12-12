import {
    drawWrappedLine,
    periodicDistance,
} from "../../algorithms/voronoi/index.ts";
import { findCellPath } from "../../algorithms/pathfinding/index.ts";
import type { PathOptions } from "../../algorithms/pathfinding/index.ts";
import type { VoronoiGraph } from "../../algorithms/voronoi/index.ts";
import { LCGRandom } from "../../utils/LCGRandom.ts";

export function createRandomPoints(count: number, seed: number, width: number, height: number) {
    const rand = new LCGRandom(seed);
    return Array.from({ length: count }, (_, i) => ({
        x: rand.nextFloat() * width,
        y: rand.nextFloat() * height,
        id: i,
    }));
}

/**
 * Pick two walkable cells far apart and run A* with the supplied costs.
 * A connected land component is not guaranteed, so a few starts are tried.
 */
export function findDemoPath(graph: VoronoiGraph, options: PathOptions = {}): number[] {
    const walkable: number[] = [];
    const passable = options.passable;

    for (let site = 0; site < graph.sites.length; site++) {
        if (!passable || passable[site]) walkable.push(site);
    }
    if (walkable.length < 2) return [];

    const attempts = Math.min(8, walkable.length);

    for (let i = 0; i < attempts; i++) {
        const start = walkable[i];
        let goal = walkable[0];
        let bestDistance = -1;

        for (const candidate of walkable) {
            const distance = periodicDistance(
                graph.sites[start],
                graph.sites[candidate],
                graph.domain,
            );
            if (distance > bestDistance) {
                bestDistance = distance;
                goal = candidate;
            }
        }

        if (goal === start) continue;

        const path = findCellPath(graph, start, goal, options);
        if (path.length > 1) return path;
    }

    return [];
}

export function pathCost(graph: VoronoiGraph, path: readonly number[]): number {
    let total = 0;

    for (let i = 0; i + 1 < path.length; i++) {
        const from = path[i];
        const to = path[i + 1];
        const edge = graph.adjacency[from].find((item) => item.site === to);
        if (!edge) continue;

        const cost = graph.cellCost[from] + graph.cellCost[to];
        total += edge.cost * cost * 0.5;
    }

    return total;
}

export function drawPath(
    ctx: CanvasRenderingContext2D,
    graph: VoronoiGraph,
    path: readonly number[],
): void {
    if (path.length < 2) return;

    ctx.strokeStyle = "#f97316";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();

    for (let i = 0; i + 1 < path.length; i++) {
        drawWrappedLine(
            ctx,
            graph.sites[path[i]],
            graph.sites[path[i + 1]],
            graph.domain.width,
            graph.domain.height,
            graph.domain.periodicX,
            graph.domain.periodicY,
        );
    }

    ctx.stroke();

    ctx.fillStyle = "#f97316";
    for (const site of [path[0], path[path.length - 1]]) {
        const point = graph.sites[site];
        ctx.beginPath();
        ctx.arc(point.x, point.y, 5, 0, Math.PI * 2);
        ctx.fill();
    }
}
