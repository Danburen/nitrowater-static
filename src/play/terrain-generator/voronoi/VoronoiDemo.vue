<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  buildVoronoiGraph,
  countDelaunayEdges,
  drawDelaunayEdges,
  drawSites,
  drawVoronoi,
  summarizeVoronoi,
} from '../../../algorithms/voronoi/index.ts'
import type { VoronoiGraph } from '../../../algorithms/voronoi/index.ts'
import {
  Biome,
  TerrainGenerator,
  drawBiomes,
  drawDelaunayTerrain,
} from '../../../algorithms/terrain/index.ts'
import type { BiomeMap } from '../../../algorithms/terrain/index.ts'
import BiomeBar from '../../components/BiomeBar.vue'
import CheckField from '../../components/CheckField.vue'
import DemoCanvas from '../../components/DemoCanvas.vue'
import NumberField from '../../components/NumberField.vue'
import SelectField from '../../components/SelectField.vue'
import StatGrid from '../../components/StatGrid.vue'
import DynamicDelaunay from './DynamicDelaunay.vue'
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  DEFAULT_SEED,
  SEASONS,
  seasonName,
} from '../demo-config.ts'
import { createRandomPoints, drawPath, findDemoPath, pathCost } from '../demo-paths.ts'
import { useLazyRender } from '../../use-lazy-render.ts'

const DEFAULT_SITES = 600
const MIN_SITES = 20
const MAX_SITES = 2000
const MAX_LLOYD = 8

// Links from a rendered effect can open the Delaunay view straight in its
// interactive form.
const route = useRoute()
const startInteractive = route.query.mode === 'interactive'

const seed = ref(DEFAULT_SEED)
const siteCount = ref(DEFAULT_SITES)
const lloyd = ref(0)
const periodic = ref(true)
const season = ref(0)
const showTerrain = ref(!startInteractive)
const showCells = ref(true)
const showDelaunay = ref(startInteractive)
const showSites = ref(false)
const showPath = ref(false)
const interactive = ref(startInteractive)

type ViewMode = 'terrain' | 'dynamic'

// A single switch decides the page mode: dynamic Delaunay or the static
// terrain view. Other checkboxes stay as flavour flags inside terrain mode.
const viewMode = computed<ViewMode>({
  get: () => (interactive.value ? 'dynamic' : 'terrain'),
  set: (mode) => {
    if (mode === 'dynamic') {
      showTerrain.value = false
      showDelaunay.value = true
      interactive.value = true
    } else {
      interactive.value = false
      showTerrain.value = true
      showDelaunay.value = false
    }
  },
})

const interactiveCount = ref(120)
const interactiveSeed = ref(DEFAULT_SEED)
const interactiveSpeed = ref(1)
const statsRows = ref<readonly (readonly [string, string])[]>([])
const biomeCounts = ref<Uint32Array>(new Uint32Array(0))
const biomeTotal = ref(0)

const stage = ref<InstanceType<typeof DemoCanvas> | null>(null)

let graph: VoronoiGraph | null = null
let terrain: BiomeMap | null = null
let path: number[] = []
let buildMs = 0
let renderMs = 0

function clampInt(value: number, fallback: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return fallback
  return Math.max(min, Math.min(max, Math.trunc(value)))
}

function pathOptions() {
  return showTerrain.value && terrain
    ? { cellCost: terrain.terrainCost, passable: terrain.passable }
    : {}
}

function applyTerrainCosts(): void {
  if (!graph) return

  if (showTerrain.value && terrain) {
    terrain.applyToGraph(graph)
  } else {
    graph.cellCost.fill(1)
  }
}

function regenerate(): void {
  seed.value = Math.trunc(seed.value) >>> 0
  siteCount.value = clampInt(siteCount.value, DEFAULT_SITES, MIN_SITES, MAX_SITES)
  lloyd.value = clampInt(lloyd.value, 0, 0, MAX_LLOYD)

  const start = performance.now()
  graph = buildVoronoiGraph(
    createRandomPoints(siteCount.value, seed.value, CANVAS_WIDTH, CANVAS_HEIGHT),
    CANVAS_WIDTH,
    CANVAS_HEIGHT,
    { lloydIterations: lloyd.value, periodic: periodic.value },
  )
  buildMs = performance.now() - start

  terrain = new TerrainGenerator(seed.value, graph.domain).build(graph)
  terrain.updateWeather(season.value)
  applyTerrainCosts()

  path = showPath.value ? findDemoPath(graph, pathOptions()) : []
  render()
  updateStats()
}

function render(): void {
  const canvas = stage.value?.getCanvas()
  if (!canvas || !graph) return

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const start = performance.now()
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  const activeTerrain = showTerrain.value ? terrain : null

  if (showDelaunay.value) {
    if (activeTerrain) {
      drawDelaunayTerrain(ctx, graph, activeTerrain, canvas.width, canvas.height)
    }

    drawDelaunayEdges(
      ctx,
      graph,
      activeTerrain ? 'rgba(15, 23, 42, 0.22)' : 'rgba(51, 65, 85, 0.6)',
      canvas.width,
      canvas.height,
    )
  } else {
    if (activeTerrain) {
      drawBiomes(ctx, graph, activeTerrain, canvas.width, canvas.height)
    }

    drawVoronoi(ctx, graph, canvas.width, canvas.height, {
      fill: showCells.value && !activeTerrain,
      edges: true,
      fillAlpha: 0.14,
      hueOffset: 20,
    })
  }

  if (showSites.value) {
    drawSites(ctx, graph.sites)
  }

  if (showPath.value) {
    drawPath(ctx, graph, path)
  }

  renderMs = performance.now() - start
}

function updateStats(): void {
  if (!graph) return

  const summary = summarizeVoronoi(graph)
  const rows: Array<readonly [string, string]> = [
    [
      'Geometry',
      `cells ${summary.cellCount} · vertices ${summary.vertexCount} · edges ${summary.edgeCount} · delaunay ${countDelaunayEdges(graph)}`,
    ],
    ['Process', `build ${buildMs.toFixed(0)}ms · render ${renderMs.toFixed(0)}ms`],
  ]

  if (showTerrain.value && terrain) {
    const counts = terrain.counts()
    const total = summary.siteCount
    let shallowSnow = 0
    let deepSnow = 0

    for (const snow of terrain.snowCover) {
      if (snow === 2) deepSnow++
      else if (snow === 1) shallowSnow++
    }

    const passableCount = total - counts[Biome.OCEAN]
    rows.push([
      'Terrain',
      `${seasonName(season.value)} · passable ${passableCount}/${total} · snow ${shallowSnow}/${deepSnow}`,
    ])

    biomeCounts.value = counts
    biomeTotal.value = total
  } else {
    biomeCounts.value = new Uint32Array(0)
    biomeTotal.value = 0
  }

  if (showPath.value) {
    rows.push([
      'Path',
      path.length >= 2
        ? `A* ${path.length} cells · cost ${pathCost(graph, path).toFixed(1)}`
        : 'A* no path',
    ])
  }

  statsRows.value = rows
}

function randomSeed(): void {
  seed.value = Math.floor(Math.random() * 0x100000000) >>> 0
  regenerate()
}

/** Re-seed the interactive point cloud; the child rebuilds from props. */
function resetInteractive(): void {
  interactiveSeed.value = Math.floor(Math.random() * 0x100000000) >>> 0
}

watch(showDelaunay, (enabled) => {
  if (!enabled) interactive.value = false
  render()
  updateStats()
})

watch([showCells, showDelaunay, showSites], () => {
  render()
  updateStats()
})

watch(showTerrain, (enabled) => {
  // The drifting Delaunay stage is a no-terrain effect; leave it on exit.
  if (enabled) interactive.value = false

  applyTerrainCosts()
  path = showPath.value && graph ? findDemoPath(graph, pathOptions()) : []
  render()
  updateStats()
})

watch(season, () => {
  terrain?.updateWeather(season.value)
  render()
  updateStats()
})

watch(showPath, (enabled) => {
  path = enabled && graph ? findDemoPath(graph, pathOptions()) : []
  render()
  updateStats()
})

useLazyRender(() => stage.value?.getCanvas(), regenerate)
</script>

<template>
  <section>
    <header class="demo-head">
      <h1>Voronoi / Delaunay</h1>
    </header>

    <div class="demo-controls">
      <div class="demo-mode">
        <label class="demo-check">
          <input v-model="viewMode" type="radio" value="terrain" />
          <span>Terrain</span>
        </label>
        <label class="demo-check">
          <input v-model="viewMode" type="radio" value="dynamic" />
          <span>Dynamic Delaunay</span>
        </label>
      </div>

      <template v-if="interactive">
        <NumberField v-model="interactiveCount" label="Points" :min="30" :max="240" :step="10" />
        <NumberField v-model="interactiveSpeed" label="Speed" :min="0.2" :max="2" :step="0.1" />
        <NumberField v-model="interactiveSeed" label="Seed" :step="1" />
        <div class="demo-actions">
          <button type="button" @click="resetInteractive">Reset points</button>
        </div>
      </template>

      <template v-else>
        <NumberField v-model="seed" label="Seed" :step="1" />
        <NumberField v-model="siteCount" label="Sites" :min="MIN_SITES" :max="MAX_SITES" :step="1" />
        <NumberField v-model="lloyd" label="Lloyd" :min="0" :max="MAX_LLOYD" :step="1" />
        <SelectField v-if="showTerrain" v-model="season" label="Season" :options="SEASONS" />
        <CheckField v-model="periodic" label="Torus" />
        <CheckField v-model="showDelaunay" label="Delaunay" />
        <CheckField v-model="showSites" label="Sites" />
        <CheckField v-model="showPath" label="A* path" />
        <div class="demo-actions">
          <button type="button" @click="regenerate">Regenerate</button>
          <button type="button" @click="randomSeed">Random seed</button>
        </div>
      </template>
    </div>

    <StatGrid v-if="!interactive" :rows="statsRows" />
    <BiomeBar v-if="!interactive && showTerrain && biomeTotal > 0" :counts="biomeCounts" :total="biomeTotal" />

    <DynamicDelaunay
      v-show="interactive"
      :count="interactiveCount"
      :seed="interactiveSeed"
      :speed="interactiveSpeed"
      :active="interactive"
    />
    <DemoCanvas v-show="!interactive" ref="stage" :width="CANVAS_WIDTH" :height="CANVAS_HEIGHT" />
  </section>
</template>
