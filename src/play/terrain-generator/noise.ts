import "./style.css";
import "./noise.css";
import { DEFAULT_TERRAIN_PARAMS, drawPixelTerrain } from "./modules/biome.ts";
import type { TerrainParams } from "./modules/biome.ts";

const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 800;
const DEFAULT_SEED = 212311;
const RENDER_DELAY_MS = 250;

const SEASONS = [
    { value: -1, label: "Deep winter" },
    { value: -0.5, label: "Winter" },
    { value: 0, label: "Mild" },
    { value: 0.5, label: "Summer" },
    { value: 1, label: "Hot summer" },
] as const;

interface ParamSpec {
    readonly key: keyof TerrainParams;
    readonly label: string;
    readonly hint: string;
    readonly min: number;
    readonly max: number;
    readonly step: number;
}

const PARAMS: readonly ParamSpec[] = [
    {
        key: "basePeriod",
        label: "Base period",
        hint: "Lattice cells for the first octave. Higher = finer features.",
        min: 2,
        max: 32,
        step: 1,
    },
    {
        key: "elevationExponent",
        label: "Elevation exponent",
        hint: "pow(e, exponent). Higher pushes mid elevations into valleys; lower lifts them toward peaks.",
        min: 0.5,
        max: 8,
        step: 0.1,
    },
    {
        key: "moistureContrast",
        label: "Moisture contrast",
        hint: "Spreads moisture around 0.5. Higher = more biome variety.",
        min: 0.5,
        max: 6,
        step: 0.1,
    },
    {
        key: "freqMultiplier",
        label: "Frequency multiplier",
        hint: "Frequency ratio between octaves. Default 2.",
        min: 1,
        max: 12,
        step: 1,
    },
];

document.querySelector<HTMLDivElement>("#app")!.innerHTML = `
    <h1>柏林噪声地形</h1>
    <p>
        逐像素采样周期化 Perlin 噪声。滑杆对应
        <code>basePeriod</code>、<code>elevationExponent</code>、
        <code>moistureContrast</code> 与 <code>freqMultiplier</code>，
        季节选择器额外叠加积雪层。
    </p>
    <div class="controls">
        <label for="seed">Seed</label>
        <input id="seed" type="number" step="1" value="${DEFAULT_SEED}" />
        <label for="season">Season</label>
        <select id="season">
            ${SEASONS.map((season) => `<option value="${season.value}"${season.value === 0 ? " selected" : ""}>${season.label}</option>`).join("")}
        </select>
        <button id="regenerate" type="button">Regenerate</button>
        <button id="reset" type="button">Reset params</button>
        <a class="lab-link" href="../../">实验室</a>
        <a class="lab-link" href="../voronoi/">Voronoi / Delaunay</a>
    </div>
    <div class="lab-params" id="params"></div>
    <p class="lab-stats" id="stats"></p>
    <canvas id="canvas" width="${CANVAS_WIDTH}" height="${CANVAS_HEIGHT}"></canvas>
`;

const canvas = document.querySelector<HTMLCanvasElement>("#canvas")!;
const stats = document.querySelector<HTMLParagraphElement>("#stats")!;
const seedInput = document.querySelector<HTMLInputElement>("#seed")!;
const seasonInput = document.querySelector<HTMLSelectElement>("#season")!;
const paramsContainer = document.querySelector<HTMLDivElement>("#params")!;
const resetButton = document.querySelector<HTMLButtonElement>("#reset")!;

let params: TerrainParams = { ...DEFAULT_TERRAIN_PARAMS };
let renderTimer = 0;

const paramInputs = new Map<
    keyof TerrainParams,
    { input: HTMLInputElement; output: HTMLOutputElement; step: number }
>();

function formatValue(value: number, step: number): string {
    return step >= 1 ? String(Math.round(value)) : value.toFixed(2);
}

function readSeed(): number {
    const value = Number(seedInput.value);
    return Number.isFinite(value) ? Math.trunc(value) >>> 0 : DEFAULT_SEED;
}

function readSeason(): number {
    const value = Number(seasonInput.value);
    return Number.isFinite(value) ? value : 0;
}

function seasonName(value: number): string {
    return SEASONS.find((season) => season.value === value)?.label ?? String(value);
}

function buildParamControls(): void {
    for (const spec of PARAMS) {
        const row = document.createElement("div");
        row.className = "param";
        row.innerHTML = `
            <div class="param-head">
                <label for="p-${spec.key}">${spec.label}</label>
                <output id="o-${spec.key}">${formatValue(params[spec.key], spec.step)}</output>
            </div>
            <input
                id="p-${spec.key}"
                type="range"
                min="${spec.min}"
                max="${spec.max}"
                step="${spec.step}"
                value="${params[spec.key]}"
            />
            <p class="hint"><code>${spec.key}</code> · ${spec.hint}</p>
        `;

        const input = row.querySelector<HTMLInputElement>("input")!;
        const output = row.querySelector<HTMLOutputElement>("output")!;

        input.addEventListener("input", () => {
            const value = Number(input.value);
            params = { ...params, [spec.key]: value } as TerrainParams;
            output.value = formatValue(value, spec.step);
            scheduleRender();
        });

        paramInputs.set(spec.key, { input, output, step: spec.step });
        paramsContainer.append(row);
    }
}

function scheduleRender(): void {
    if (renderTimer !== 0) window.clearTimeout(renderTimer);

    renderTimer = window.setTimeout(() => {
        renderTimer = 0;
        render();
    }, RENDER_DELAY_MS);
}

function render(): void {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const seed = readSeed();
    const season = readSeason();
    seedInput.value = String(seed);

    const start = performance.now();
    drawPixelTerrain(
        ctx,
        CANVAS_WIDTH,
        CANVAS_HEIGHT,
        seed,
        params,
        season,
    );
    const elapsed = performance.now() - start;

    stats.textContent =
        `seed ${seed} · ${CANVAS_WIDTH}×${CANVAS_HEIGHT} pixels · ${(elapsed / 1000).toFixed(2)}s`
        + ` · ${seasonName(season)}`
        + ` · base ${params.basePeriod}`
        + ` · exponent ${params.elevationExponent.toFixed(1)}`
        + ` · moisture ${params.moistureContrast.toFixed(1)}`
        + ` · freq ×${params.freqMultiplier}`;
}

function resetParams(): void {
    params = { ...DEFAULT_TERRAIN_PARAMS };

    for (const spec of PARAMS) {
        const entry = paramInputs.get(spec.key);
        if (!entry) continue;

        entry.input.value = String(params[spec.key]);
        entry.output.value = formatValue(params[spec.key], entry.step);
    }

    render();
}

document.querySelector<HTMLButtonElement>("#regenerate")!.addEventListener("click", render);
resetButton.addEventListener("click", resetParams);
seedInput.addEventListener("change", render);
seedInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") render();
});
seasonInput.addEventListener("change", render);

buildParamControls();

/** Lazy first paint: defer the 800×800 pixel render until the canvas is near. */
function scheduleFirstRender(): void {
    stats.textContent = "滚动到画布后生成像素地形…";

    const run = (): void => {
        render();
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
