import "./style.css";
import {
    buildVoronoiGraph,
    drawDelaunayEdges,
    drawVoronoi,
    drawWrappedLine,
    findCellPath,
    periodicDistance,
    summarizeVoronoi,
} from "./modules/voronoi/index.ts";
import type { Point, VoronoiGraph } from "./modules/voronoi/index.ts";
import {
    BIOME_PROFILES,
    BIOME_VALUES,
    Biome,
    drawBiomes,
    drawDelaunayTerrain,
    TerrainGenerator,
} from "./modules/biome.ts";
import type { BiomeMap } from "./modules/biome.ts";
import { LCGRandom } from "./utils/LCGRandom.ts";

const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 800;
// Demo build: keep the first generation cheap enough for phones and low-end
// laptops. The full research build used 2000 sites / 3 Lloyd passes; 600 / 1
// keeps the same look at a fraction of the cost (deferred until visible).
const POINT_COUNT = 600;
const LLOYD_ITERATIONS = 0;
const DEFAULT_SEED = 212311;
const START_DELAUNAY = new URLSearchParams(window.location.search).get("mode") === "delaunay";

const SEASONS = [
    { value: -1, label: "Deep winter" },
    { value: -0.5, label: "Winter" },
    { value: 0, label: "Mild" },
    { value: 0.5, label: "Summer" },
    { value: 1, label: "Hot summer" },
] as const;

function createRandomPoints(count: number, seed: number): Point[] {
    const rand = new LCGRandom(seed);
    return Array.from({ length: count }, (_, i) => ({
        x: rand.nextFloat() * CANVAS_WIDTH,
        y: rand.nextFloat() * CANVAS_HEIGHT,
        id: i,
    }));
}

document.querySelector<HTMLDivElement>("#app")!.innerHTML = `
    <h1>Voronoi / Delaunay</h1>
    <p><a href="../../">← 返回实验室</a> · <a href="../noise/">柏林噪声地形</a> · <a href="./?mode=delaunay">Delaunay 视图</a></p>
    <div class="controls">
        <label for="seed">Seed</label>
        <input id="seed" type="number" step="1" value="${DEFAULT_SEED}" />
        <button id="regenerate" type="button">Regenerate</button>
        <label class="check">
            <input id="torus" type="checkbox" checked />
            Torus
        </label>
        <label for="season">Season</label>
        <select id="season">
            ${SEASONS.map((season) => `<option value="${season.value}"${season.value === 0 ? " selected" : ""}>${season.label}</option>`).join("")}
        </select>
        <label class="check">
            <input id="show-terrain" type="checkbox" checked />
            Terrain
        </label>
        <label class="check">
            <input id="show-delaunay" type="checkbox"${START_DELAUNAY ? " checked" : ""} />
            Delaunay
        </label>
        <label class="check">
            <input id="show-path" type="checkbox" />
            A* path
        </label>
    </div>
    <p id="stats"></p>
    <p id="biome-stats"></p>
    <canvas id="canvas" width="${CANVAS_WIDTH}" height="${CANVAS_HEIGHT}"></canvas>
`;

const canvas = document.querySelector<HTMLCanvasElement>("#canvas")!;
const stats = document.querySelector<HTMLParagraphElement>("#stats")!;
const biomeStats = document.querySelector<HTMLParagraphElement>("#biome-stats")!;
const seedInput = document.querySelector<HTMLInputElement>("#seed")!;
const torusInput = document.querySelector<HTMLInputElement>("#torus")!;
const seasonInput = document.querySelector<HTMLSelectElement>("#season")!;
const showTerrainInput = document.querySelector<HTMLInputElement>("#show-terrain")!;
const showDelaunayInput = document.querySelector<HTMLInputElement>("#show-delaunay")!;
const showPathInput = document.querySelector<HTMLInputElement>("#show-path")!;

let currentGraph: VoronoiGraph | null = null;
let currentTerrain: BiomeMap | null = null;
let currentPath: number[] = [];
let currentSeason = 0;
let lastSeed = DEFAULT_SEED;
const lastTimings = { graph: 0, terrain: 0, render: 0 };

function readSeason(): number {
    const value = Number(seasonInput.value);
    return Number.isFinite(value) ? value : 0;
}

function seasonName(value: number): string {
    return SEASONS.find((season) => season.value === value)?.label ?? String(value);
}

/** Read the seed input; fall back to the default on invalid input. */
function readSeed(): number {
    const value = Number(seedInput.value);
    return Number.isFinite(value) ? Math.trunc(value) >>> 0 : DEFAULT_SEED;
}

/**
 * Pick two walkable cells far apart and run A* with the terrain cost.
 * A connected land component is not guaranteed, so a few starts are tried.
 */
function computeDemoPath(): void {
    currentPath = [];
    if (!currentGraph || !currentTerrain) return;

    const graph = currentGraph;
    const terrain = currentTerrain;
    const walkable: number[] = [];

    for (let site = 0; site < terrain.siteCount; site++) {
        if (terrain.passable[site]) walkable.push(site);
    }
    if (walkable.length < 2) return;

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

        const path = findCellPath(graph, start, goal, {
            cellCost: terrain.terrainCost,
            passable: terrain.passable,
        });
        if (path.length > 1) {
            currentPath = path;
            return;
        }
    }
}

/** Count undirected Delaunay edges once (the adjacency list is symmetric). */
function countDelaunayEdges(graph: VoronoiGraph): number {
    let count = 0;

    if (!graph.domain.periodicX && !graph.domain.periodicY) {
        const triangles = graph.mesh.triangles;
        const vertexCount = graph.mesh.points.length;
        const seen = new Set<number>();

        for (let t = 0; t + 2 < triangles.length; t += 3) {
            for (let k = 0; k < 3; k++) {
                const u = triangles[t + k];
                const v = triangles[t + (k + 1) % 3];
                seen.add(Math.min(u, v) * vertexCount + Math.max(u, v));
            }
        }

        return seen.size;
    }

    for (let site = 0; site < graph.sites.length; site++) {
        for (const edge of graph.adjacency[site]) {
            if (edge.site > site) count++;
        }
    }

    return count;
}

function pathCost(graph: VoronoiGraph, path: readonly number[]): number {    let total = 0;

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

function drawDemoPath(ctx: CanvasRenderingContext2D, graph: VoronoiGraph): void {
    if (currentPath.length < 2) return;

    ctx.strokeStyle = "#f97316";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();

    for (let i = 0; i + 1 < currentPath.length; i++) {
        drawWrappedLine(
            ctx,
            graph.sites[currentPath[i]],
            graph.sites[currentPath[i + 1]],
            graph.domain.width,
            graph.domain.height,
            graph.domain.periodicX,
            graph.domain.periodicY,
        );
    }

    ctx.stroke();

    ctx.fillStyle = "#f97316";
    for (const site of [currentPath[0], currentPath[currentPath.length - 1]]) {
        const point = graph.sites[site];
        ctx.beginPath();
        ctx.arc(point.x, point.y, 5, 0, Math.PI * 2);
        ctx.fill();
    }
}

function renderScene(): void {
    if (!currentGraph) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const showTerrain = showTerrainInput.checked;
    const showDelaunay = showDelaunayInput.checked;

    if (showDelaunay) {
        // Triangulated view: flat Delaunay triangles, plus the mesh edges.
        if (showTerrain && currentTerrain) {
            drawDelaunayTerrain(
                ctx,
                currentGraph,
                currentTerrain,
                canvas.width,
                canvas.height,
            );
        }

        drawDelaunayEdges(
            ctx,
            currentGraph,
            showTerrain ? "rgba(15, 23, 42, 0.22)" : "rgba(51, 65, 85, 0.6)",
            canvas.width,
            canvas.height,
        );
    } else {
        if (showTerrain && currentTerrain) {
            drawBiomes(ctx, currentGraph, currentTerrain, canvas.width, canvas.height);
        }

        drawVoronoi(ctx, currentGraph, canvas.width, canvas.height, {
            fill: !showTerrain,
            edges: true,
            fillAlpha: 0.12,
            hueOffset: 20,
        });
    }

    if (showPathInput.checked) {
        drawDemoPath(ctx, currentGraph);
    }
}

function renderStats(): void {
    if (!currentGraph || !currentTerrain) return;

    const graphStats = summarizeVoronoi(currentGraph);
    const targetArea = CANVAS_WIDTH * CANVAS_HEIGHT;
    const areaError = Math.abs(graphStats.totalArea - targetArea);
    const counts = currentTerrain.counts();

    stats.textContent =
        `Seed ${lastSeed} · sites ${graphStats.siteCount}` +
        ` · cells ${graphStats.cellCount} · Voronoi vertices ${graphStats.vertexCount}` +
        ` · edges ${graphStats.edgeCount} · Delaunay ${countDelaunayEdges(currentGraph)}` +
        ` | Lloyd ${LLOYD_ITERATIONS} iterations` +
        ` · ${torusInput.checked ? "torus" : "flat (clipped)"}` +
        ` · generate+dual ${lastTimings.graph.toFixed(0)}ms` +
        ` · terrain ${lastTimings.terrain.toFixed(0)}ms` +
        ` · render ${lastTimings.render.toFixed(0)}ms` +
        ` · area error ${areaError.toExponential(1)}`;

    const biomeText = BIOME_VALUES
        .filter((biome) => counts[biome] > 0)
        .map((biome) => `${BIOME_PROFILES[biome].name} ${counts[biome]}`)
        .join(" · ");
    const passableCount = graphStats.siteCount - counts[Biome.OCEAN];

    let shallowSnow = 0;
    let deepSnow = 0;
    for (const snow of currentTerrain.snowCover) {
        if (snow === 2) deepSnow++;
        else if (snow === 1) shallowSnow++;
    }

    let pathText = ` | snow shallow ${shallowSnow} deep ${deepSnow}`;
    if (showPathInput.checked) {
        pathText += currentPath.length >= 2
            ? ` | A* ${currentPath.length} cells · cost ${pathCost(currentGraph, currentPath).toFixed(1)}`
            : " | A* no path";
    }

    biomeStats.textContent =
        `Season ${seasonName(currentSeason)} | Passable ${passableCount}/${graphStats.siteCount} · ${biomeText}${pathText}`;
}

function regenerate(): void {
    const seed = readSeed();
    seedInput.value = String(seed);
    currentSeason = readSeason();

    const t0 = performance.now();
    currentGraph = buildVoronoiGraph(
        createRandomPoints(POINT_COUNT, seed),
        CANVAS_WIDTH,
        CANVAS_HEIGHT,
        { lloydIterations: LLOYD_ITERATIONS, periodic: torusInput.checked },
    );
    const t1 = performance.now();

    currentTerrain = new TerrainGenerator(seed, currentGraph.domain).build(currentGraph);
    currentTerrain.updateWeather(currentSeason);
    currentTerrain.applyToGraph(currentGraph);
    const t2 = performance.now();

    currentPath = [];
    if (showPathInput.checked) computeDemoPath();

    renderScene();
    const t3 = performance.now();

    lastSeed = seed;
    lastTimings.graph = t1 - t0;
    lastTimings.terrain = t2 - t1;
    lastTimings.render = t3 - t2;
    renderStats();
}

document.querySelector<HTMLButtonElement>("#regenerate")!.addEventListener("click", regenerate);
seedInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") regenerate();
});
showTerrainInput.addEventListener("change", () => {
    renderScene();
    renderStats();
});
showDelaunayInput.addEventListener("change", () => {
    renderScene();
    renderStats();
});
torusInput.addEventListener("change", regenerate);
seasonInput.addEventListener("change", () => {
    currentSeason = readSeason();
    currentTerrain?.updateWeather(currentSeason);
    renderScene();
    renderStats();
});
showPathInput.addEventListener("change", () => {
    if (showPathInput.checked) computeDemoPath();
    renderScene();
    renderStats();
});

/**
 * Lazy first paint: only build the graph once the canvas is near the viewport,
 * then on the next tick so the surrounding page stays responsive. The entry is
 * already a separate chunk; this avoids paying the generation cost on prefetch.
 */
function scheduleFirstRender(): void {
    stats.textContent = "地形将在画布进入视口后生成…";

    const run = (): void => {
        regenerate();
    };

    if (typeof IntersectionObserver === "undefined") {
        window.setTimeout(run, 60);
        return;
    }

    const observer = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;

        observer.disconnect();
        window.setTimeout(run, 0);
    }, { rootMargin: "240px" });

    observer.observe(canvas);
}

scheduleFirstRender();
