<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  CELLS_PER_CHUNK,
  CHUNK_SIZE,
  DEFAULT_MAX_ATTRACTOR_COUNT,
  DEFAULT_TOWN_MAX_LIFE_RANGE,
  DEFAULT_TOWN_SCALE_RANGES,
  ROAD_CELL_SIZE,
  TILE_PROFILES,
  TOWN_ATTRACTOR_LIMITS,
  TOWN_MAX_LIFE_LIMITS,
  TOWN_SCALE_LIMITS,
  TOWN_TERRAIN_COLORS,
  TownGenerator,
} from '../../algorithms/town/index.ts'
// terrain comes from generator.terrain (shared seed/options)
import type { TownChunkData } from '../../algorithms/town/index.ts'
import CheckField from '../components/CheckField.vue'
import DemoCanvas from '../components/DemoCanvas.vue'
import NumberField from '../components/NumberField.vue'
import RangeField from '../components/RangeField.vue'
import StatGrid from '../components/StatGrid.vue'
import { useLazyRender } from '../use-lazy-render.ts'

const CANVAS_WIDTH = 800
const CANVAS_HEIGHT = 640
const DEFAULT_SEED = 212311
const DEFAULT_ZOOM = 1.2
const MIN_ZOOM = 0.45
const MAX_ZOOM = 8
const ZOOM_STEP = 1.35
const CHUNK_CACHE = 4096
const TOWN_CACHE = 64

const seed = ref(DEFAULT_SEED)
const showRegions = ref(true)
const showAttractors = ref(false)
const showPlacement = ref(true)
const showTerrain = ref(true)
const growthMin = ref<number>(DEFAULT_TOWN_SCALE_RANGES.growth.min)
const growthMax = ref<number>(DEFAULT_TOWN_SCALE_RANGES.growth.max)
const maxAttractors = ref<number>(DEFAULT_MAX_ATTRACTOR_COUNT)
const maxLifeMin = ref<number>(DEFAULT_TOWN_MAX_LIFE_RANGE.min)
const maxLifeMax = ref<number>(DEFAULT_TOWN_MAX_LIFE_RANGE.max)
const statsRows = ref<readonly (readonly [string, string])[]>([])
const stage = ref<InstanceType<typeof DemoCanvas> | null>(null)

function createGenerator(currentSeed: number): TownGenerator {
  return new TownGenerator(currentSeed, {
    chunkCacheCapacity: CHUNK_CACHE,
    townCacheCapacity: TOWN_CACHE,
    growthScaleRange: { min: growthMin.value, max: growthMax.value },
    maxAttractorCount: maxAttractors.value,
    maxLifeRange: { min: maxLifeMin.value, max: maxLifeMax.value },
  })
}

let generator = createGenerator(DEFAULT_SEED)
let terrain = generator.terrain
let centerX = 0
let centerZ = 0
let zoom = DEFAULT_ZOOM
let dragging = false
let lastPointerX = 0
let lastPointerY = 0
let pinchDistance = 0
let pinchMidX = 0
let pinchMidY = 0
const activePointers = new Map<number, { x: number; y: number }>()
let frame = 0
let scaleFrame = 0
let themeObserver: MutationObserver | null = null
let palette = readPalette()

interface Palette {
  background: string
  road: string
  boundary: string
  region: string
  label: string
}

function readPalette(): Palette {
  const style = getComputedStyle(document.documentElement)
  return {
    background: style.getPropertyValue('--color-soft').trim() || '#171a21',
    road: style.getPropertyValue('--color-ink').trim() || '#e6e8ec',
    boundary: style.getPropertyValue('--color-accent').trim() || '#5b8cff',
    region: style.getPropertyValue('--color-accent-2').trim() || '#9b6bff',
    label: style.getPropertyValue('--color-faint').trim() || '#737b8a',
  }
}

function normalizeSeed(value: number): number {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return DEFAULT_SEED
  return Math.trunc(numeric) >>> 0
}

function resetView(): void {
  const anchor = generator.getAnchorChunk(0, 0)
  const center = generator.getStartCenter(anchor)
  centerX = center.centerX
  centerZ = center.centerZ
  zoom = DEFAULT_ZOOM
  scheduleRender()
}

function scheduleRender(): void {
  if (frame !== 0) return
  frame = requestAnimationFrame(() => {
    frame = 0
    render()
  })
}

function smoothstep01(t: number): number {
  const x = Math.max(0, Math.min(1, t))
  return x * x * (3 - 2 * x)
}

function render(): void {
  const canvas = stage.value?.getCanvas()
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const width = canvas.width
  const height = canvas.height
  const viewWidth = width / zoom
  const viewHeight = height / zoom
  const left = centerX - viewWidth / 2
  const top = centerZ - viewHeight / 2
  const right = left + viewWidth
  const bottom = top + viewHeight

  const minChunkX = Math.floor(left / CHUNK_SIZE)
  const maxChunkX = Math.floor((right - 0.001) / CHUNK_SIZE)
  const minChunkZ = Math.floor(top / CHUNK_SIZE)
  const maxChunkZ = Math.floor((bottom - 0.001) / CHUNK_SIZE)

  const regionWorldSize = generator.regionSpacingChunks * CHUNK_SIZE
  const minRegionX = Math.floor(left / regionWorldSize)
  const maxRegionX = Math.floor((right - 0.001) / regionWorldSize)
  const minRegionZ = Math.floor(top / regionWorldSize)
  const maxRegionZ = Math.floor((bottom - 0.001) / regionWorldSize)
  const activeRegionX = Math.floor(centerX / regionWorldSize)
  const activeRegionZ = Math.floor(centerZ / regionWorldSize)

  const cellPx = ROAD_CELL_SIZE * zoom
  const chunkPx = CHUNK_SIZE * zoom
  const regionPx = regionWorldSize * zoom

  // Detail LOD: zoomed out => terrain overview only; zoomed in => roads/placement/trees.
  const detailAlpha = smoothstep01((zoom - 0.85) / (2.0 - 0.85))
  const showDetail = detailAlpha > 0.02

  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = palette.background
  ctx.fillRect(0, 0, width, height)
  ctx.imageSmoothingEnabled = false

  // Pass -1: terrain ground (noise+biome). Coarse when zoomed out for perf.
  if (showTerrain.value) {
    const stepCells = zoom < 0.7 ? 4 : zoom < 1.2 ? 2 : 1
    const stepWorld = stepCells * ROAD_CELL_SIZE
    const worldMinX = minChunkX * CHUNK_SIZE
    const worldMinZ = minChunkZ * CHUNK_SIZE
    const worldMaxX = (maxChunkX + 1) * CHUNK_SIZE
    const worldMaxZ = (maxChunkZ + 1) * CHUNK_SIZE
    for (let wz = worldMinZ; wz < worldMaxZ; wz += stepWorld) {
      for (let wx = worldMinX; wx < worldMaxX; wx += stepWorld) {
        const sample = terrain.sample(wx + stepWorld * 0.5, wz + stepWorld * 0.5)
        ctx.fillStyle = sample.color
        ctx.fillRect((wx - left) * zoom, (wz - top) * zoom, stepWorld * zoom + 0.5, stepWorld * zoom + 0.5)
      }
    }
  }

  // Highlight the region that contains the view center.
  if (showRegions.value) {
    const x = (activeRegionX * regionWorldSize - left) * zoom
    const y = (activeRegionZ * regionWorldSize - top) * zoom
    ctx.save()
    ctx.fillStyle = palette.region
    ctx.globalAlpha = 0.07
    ctx.fillRect(x, y, regionPx, regionPx)
    ctx.restore()
  }

  const visible: TownChunkData[] = []
  let roadCells = 0
  let tileCells = 0

  // Gather visible chunks only when zoomed in (zoomed out = terrain overview only).
  if (showDetail) {
    for (let chunkZ = minChunkZ; chunkZ <= maxChunkZ; chunkZ++) {
      for (let chunkX = minChunkX; chunkX <= maxChunkX; chunkX++) {
        visible.push(generator.getChunk(chunkX, chunkZ))
      }
    }
  }

  // Pass 0: placement tiles (houses/yards/decor).
  if (showPlacement.value && visible.length > 0) {
    ctx.save()
    ctx.globalAlpha = 0.35 + detailAlpha * 0.65
    for (const data of visible) {
      for (let localZ = 0; localZ < CELLS_PER_CHUNK; localZ++) {
        for (let localX = 0; localX < CELLS_PER_CHUNK; localX++) {
          const tile = data.tiles[localZ * CELLS_PER_CHUNK + localX]
          if (!tile) continue
          ctx.fillStyle = TILE_PROFILES[tile]?.color ?? '#888'
          const worldX = (data.chunkX * CELLS_PER_CHUNK + localX) * ROAD_CELL_SIZE
          const worldZ = (data.chunkZ * CELLS_PER_CHUNK + localZ) * ROAD_CELL_SIZE
          ctx.fillRect((worldX - left) * zoom, (worldZ - top) * zoom, cellPx + 0.5, cellPx + 0.5)
          tileCells++
        }
      }
    }
    ctx.restore()
  }

  // Pass 1: roads. Hidden when zoomed out.
  if (showDetail) {
    ctx.save()
    ctx.fillStyle = palette.road
    ctx.globalAlpha = 0.35 + detailAlpha * 0.55
    for (const data of visible) {
      for (let localZ = 0; localZ < CELLS_PER_CHUNK; localZ++) {
        let runStart = -1
        for (let localX = 0; localX <= CELLS_PER_CHUNK; localX++) {
          const isRoad = localX < CELLS_PER_CHUNK && data.roads[localZ * CELLS_PER_CHUNK + localX] === 1
          if (isRoad && runStart < 0) {
            runStart = localX
            continue
          }
          if (isRoad || runStart < 0) continue
          const worldX = (data.chunkX * CELLS_PER_CHUNK + runStart) * ROAD_CELL_SIZE
          const worldZ = (data.chunkZ * CELLS_PER_CHUNK + localZ) * ROAD_CELL_SIZE
          const screenX = (worldX - left) * zoom
          const screenY = (worldZ - top) * zoom
          const runLength = localX - runStart
          ctx.fillRect(screenX, screenY, runLength * cellPx + 0.5, cellPx + 0.5)
          roadCells += runLength
          runStart = -1
        }
      }
    }
    ctx.restore()
  }

  // Pass 1.2: trees/rivers detail (only when zoomed in).
  if (showTerrain.value && detailAlpha > 0.45) {
    ctx.save()
    ctx.globalAlpha = Math.min(1, (detailAlpha - 0.45) / 0.55)
    for (const data of visible) {
      for (let localZ = 0; localZ < CELLS_PER_CHUNK; localZ++) {
        for (let localX = 0; localX < CELLS_PER_CHUNK; localX++) {
          const idx = localZ * CELLS_PER_CHUNK + localX
          if (data.roads[idx] === 1 || data.tiles[idx] !== 0) continue
          const cellX = data.chunkX * CELLS_PER_CHUNK + localX
          const cellZ = data.chunkZ * CELLS_PER_CHUNK + localZ
          const t = terrain.sampleCell(cellX, cellZ)
          const sx = (cellX * ROAD_CELL_SIZE - left) * zoom
          const sz = (cellZ * ROAD_CELL_SIZE - top) * zoom
          if (t.river) {
            ctx.fillStyle = TOWN_TERRAIN_COLORS.river
            const riverPx = Math.max(cellPx, t.riverWidth * zoom)
            ctx.fillRect(
              sx - (riverPx - cellPx) / 2,
              sz - (riverPx - cellPx) / 2,
              riverPx + 0.5,
              riverPx + 0.5,
            )
          } else if (t.tree) {
            ctx.fillStyle = TOWN_TERRAIN_COLORS.tree
            ctx.fillRect(sx + cellPx * 0.15, sz + cellPx * 0.15, cellPx * 0.7, cellPx * 0.7)
          }
        }
      }
    }
    ctx.restore()
  }

  // Pass 1.5: attractor points (debug/inspection).
  if (showAttractors.value) {
    const seen = new Set<string>()
    ctx.save()
    ctx.font = 'bold 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const data of visible) {
      for (const start of data.starts) {
        const key = `${start.anchorChunkX},${start.anchorChunkZ}`
        if (seen.has(key)) continue
        seen.add(key)
        const layout = generator.getTownLayout({ x: start.anchorChunkX, z: start.anchorChunkZ })

        ctx.fillStyle = '#b03030'
        for (const a of layout.attractors) {
          ctx.fillRect((a.x * ROAD_CELL_SIZE - left) * zoom, (a.z * ROAD_CELL_SIZE - top) * zoom, cellPx, cellPx)
        }

        const rx = ((layout.rootCell.x + 0.5) * ROAD_CELL_SIZE - left) * zoom
        const rz = ((layout.rootCell.z + 0.5) * ROAD_CELL_SIZE - top) * zoom
        ctx.fillStyle = '#111827'
        ctx.beginPath()
        ctx.arc(rx, rz, Math.max(2, cellPx * 0.35), 0, Math.PI * 2)
        ctx.fill()

        const cx = ((layout.centerCell.x + 0.5) * ROAD_CELL_SIZE - left) * zoom
        const cz = ((layout.centerCell.z + 0.5) * ROAD_CELL_SIZE - top) * zoom
        const label = layout.attractorMode
        const tw = ctx.measureText(label).width
        ctx.fillStyle = '#7a1111'
        ctx.fillRect(cx - tw / 2 - 5, cz - 10, tw + 10, 18)
        ctx.fillStyle = '#ffffff'
        ctx.fillText(label, cx, cz - 1)
      }
    }
    ctx.restore()
  }

  // Pass 2: chunk boundaries, only in detail view.
  if (showDetail) {
    ctx.save()
    ctx.strokeStyle = palette.boundary
    ctx.globalAlpha = 0.32 * detailAlpha
    ctx.lineWidth = 1
    for (const data of visible) {
      const x = (data.chunkX * CHUNK_SIZE - left) * zoom
      const y = (data.chunkZ * CHUNK_SIZE - top) * zoom
      ctx.strokeRect(x, y, chunkPx, chunkPx)
    }
    ctx.restore()
  }

  // Pass 3: placement regions and their structure starts.
  if (showRegions.value) {
    const regions: Array<{ x: number; y: number; rx: number; rz: number; anchor: { x: number; z: number } }> = []
    for (let regionZ = minRegionZ; regionZ <= maxRegionZ; regionZ++) {
      for (let regionX = minRegionX; regionX <= maxRegionX; regionX++) {
        regions.push({
          x: (regionX * regionWorldSize - left) * zoom,
          y: (regionZ * regionWorldSize - top) * zoom,
          rx: regionX,
          rz: regionZ,
          anchor: generator.getRegionAnchor(regionX, regionZ),
        })
      }
    }

    ctx.save()
    ctx.strokeStyle = palette.region
    ctx.globalAlpha = 0.55
    ctx.lineWidth = 1.5
    ctx.setLineDash([7, 5])
    for (const region of regions) {
      ctx.strokeRect(region.x, region.y, regionPx, regionPx)
    }
    ctx.setLineDash([])

    ctx.fillStyle = palette.region
    ctx.globalAlpha = 0.9
    ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
    ctx.textBaseline = 'top'
    ctx.textAlign = 'right'
    for (const region of regions) {
      ctx.fillText(`region ${region.rx}, ${region.rz}`, region.x + regionPx - 6, region.y + 5)
    }
    ctx.textAlign = 'left'

    for (const region of regions) {
      const anchorX = (region.anchor.x * CHUNK_SIZE - left) * zoom
      const anchorZ = (region.anchor.z * CHUNK_SIZE - top) * zoom
      ctx.globalAlpha = 0.65
      ctx.lineWidth = 2
      ctx.strokeRect(anchorX, anchorZ, chunkPx, chunkPx)

      const centerX = anchorX + chunkPx / 2
      const centerZ = anchorZ + chunkPx / 2
      ctx.globalAlpha = 0.95
      ctx.beginPath()
      ctx.arc(centerX, centerZ, 3.2, 0, Math.PI * 2)
      ctx.fill()

      if (zoom >= 1.35) {
        ctx.globalAlpha = 0.85
        ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
        ctx.fillText(`start ${region.anchor.x}, ${region.anchor.z}`, centerX + 6, centerZ - 13)
      }
    }
    ctx.restore()
  }

  // Pass 4: coordinates inside each chunk (only when they fit).
  if (zoom >= 1.25 && showDetail) {
    ctx.fillStyle = palette.label
    ctx.globalAlpha = 0.7
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
    ctx.textBaseline = 'top'
    for (const data of visible) {
      const x = (data.chunkX * CHUNK_SIZE - left) * zoom + 4
      const y = (data.chunkZ * CHUNK_SIZE - top) * zoom + 3
      ctx.fillText(`${data.chunkX}, ${data.chunkZ}`, x, y)
    }
    ctx.globalAlpha = 1
  }

  const towns = new Set<string>()
  for (const data of visible) {
    for (const start of data.starts) {
      towns.add(`${start.anchorChunkX},${start.anchorChunkZ}`)
    }
  }

  statsRows.value = [
    [
      'View',
      `${width}×${height} px · center (${Math.round(centerX)}, ${Math.round(centerZ)}) · zoom ${zoom.toFixed(2)}×`,
    ],
    [
      'Visible',
      `${visible.length} chunks · ${towns.size} town starts · ${roadCells} road cells · ${tileCells} tiles`,
    ],
    [
      'Cache',
      `${generator.cachedChunkCount}/${CHUNK_CACHE} chunks · ${generator.cachedTownCount}/${TOWN_CACHE} layouts · ${generator.totalGeneratedTowns} towns baked`,
    ],
    [
      'Grid',
      `chunk ${CHUNK_SIZE}² · road cell ${ROAD_CELL_SIZE}² · region ${generator.regionSpacingChunks} chunks (${regionWorldSize}²)`,
    ],
    [
      'Scale',
      `growth ${growthMin.value.toFixed(2)}–${growthMax.value.toFixed(2)}× · ${maxAttractors.value} attractors · max-life ${maxLifeMin.value}–${maxLifeMax.value} (seed-derived per town)`,
    ],
    ['Seed', String(normalizeSeed(seed.value))],
  ]
}

function pointOnCanvas(event: PointerEvent | WheelEvent): { x: number; y: number } | null {
  const canvas = stage.value?.getCanvas()
  if (!canvas) return null
  const rect = canvas.getBoundingClientRect()
  if (rect.width === 0 || rect.height === 0) return null
  return {
    x: (event.clientX - rect.left) * (canvas.width / rect.width),
    y: (event.clientY - rect.top) * (canvas.height / rect.height),
  }
}

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value))
}

function zoomBy(factor: number): void {
  zoom = clampZoom(zoom * factor)
  scheduleRender()
}

function startPinch(): void {
  const points = Array.from(activePointers.values())
  if (points.length < 2) return
  pinchDistance = Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y)
  pinchMidX = (points[0].x + points[1].x) / 2
  pinchMidY = (points[0].y + points[1].y) / 2
}

function updatePinch(): void {
  const canvas = stage.value?.getCanvas()
  const points = Array.from(activePointers.values())
  if (!canvas || points.length < 2) return
  const distance = Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y)
  if (distance <= 0 || pinchDistance <= 0) {
    startPinch()
    return
  }

  const midX = (points[0].x + points[1].x) / 2
  const midY = (points[0].y + points[1].y) / 2
  // Keep the world point under the previous pinch midpoint anchored to the new one.
  const worldX = centerX + (pinchMidX - canvas.width / 2) / zoom
  const worldZ = centerZ + (pinchMidY - canvas.height / 2) / zoom

  zoom = clampZoom(zoom * (distance / pinchDistance))
  centerX = worldX - (midX - canvas.width / 2) / zoom
  centerZ = worldZ - (midY - canvas.height / 2) / zoom
  pinchDistance = distance
  pinchMidX = midX
  pinchMidY = midY
  scheduleRender()
}

function onPointerDown(event: PointerEvent): void {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  const canvas = stage.value?.getCanvas()
  const point = pointOnCanvas(event)
  if (!canvas || !point) return
  canvas.setPointerCapture(event.pointerId)
  activePointers.set(event.pointerId, point)
  canvas.style.cursor = 'grabbing'

  if (activePointers.size === 1) {
    dragging = true
    lastPointerX = point.x
    lastPointerY = point.y
  } else if (activePointers.size === 2) {
    dragging = false
    startPinch()
  }
}

function onPointerMove(event: PointerEvent): void {
  if (!activePointers.has(event.pointerId)) return
  const point = pointOnCanvas(event)
  if (!point) return
  activePointers.set(event.pointerId, point)

  if (activePointers.size >= 2) {
    updatePinch()
    return
  }
  if (!dragging) return

  centerX -= (point.x - lastPointerX) / zoom
  centerZ -= (point.y - lastPointerY) / zoom
  lastPointerX = point.x
  lastPointerY = point.y
  scheduleRender()
}

function stopPointer(event: PointerEvent): void {
  const canvas = stage.value?.getCanvas()
  if (!canvas) return
  activePointers.delete(event.pointerId)
  if (canvas.hasPointerCapture(event.pointerId)) {
    canvas.releasePointerCapture(event.pointerId)
  }

  if (activePointers.size === 1) {
    // Hand off from pinch back to single-pointer drag without a jump.
    const remaining = Array.from(activePointers.values())[0]
    dragging = true
    lastPointerX = remaining.x
    lastPointerY = remaining.y
    pinchDistance = 0
  } else if (activePointers.size === 0) {
    dragging = false
    pinchDistance = 0
    canvas.style.cursor = 'grab'
  }
}

function onWheel(event: WheelEvent): void {
  event.preventDefault()
  const point = pointOnCanvas(event)
  if (!point) return

  const canvas = stage.value?.getCanvas()
  if (!canvas) return

  const beforeX = centerX + (point.x - canvas.width / 2) / zoom
  const beforeZ = centerZ + (point.y - canvas.height / 2) / zoom

  const factor = Math.exp(-event.deltaY * 0.0015)
  zoom = clampZoom(zoom * factor)

  const afterX = centerX + (point.x - canvas.width / 2) / zoom
  const afterZ = centerZ + (point.y - canvas.height / 2) / zoom
  centerX += beforeX - afterX
  centerZ += beforeZ - afterZ
  scheduleRender()
}

function randomSeed(): void {
  seed.value = Math.floor(Math.random() * 1_000_000_000)
}

function centerOnTown(): void {
  const town = generator.findNearestTown(centerX, centerZ)
  if (!town) return
  centerX = town.centerX
  centerZ = town.centerZ
  scheduleRender()
}

function applySeed(): void {
  const normalized = normalizeSeed(seed.value)
  if (seed.value !== normalized) seed.value = normalized
  generator = createGenerator(normalized)
  terrain = generator.terrain
  resetView()
}

function applyScaleRanges(): void {
  if (scaleFrame !== 0) return
  scaleFrame = requestAnimationFrame(() => {
    scaleFrame = 0
    generator = createGenerator(normalizeSeed(seed.value))
    terrain = generator.terrain
    scheduleRender()
  })
}

function keepRangeOrder(
  low: typeof growthMin,
  high: typeof growthMin,
): void {
  if (low.value > high.value) low.value = high.value
}

watch(seed, applySeed)
watch(growthMin, () => {
  keepRangeOrder(growthMin, growthMax)
  applyScaleRanges()
})
watch(growthMax, () => {
  if (growthMin.value > growthMax.value) growthMax.value = growthMin.value
  applyScaleRanges()
})
watch(maxAttractors, applyScaleRanges)
watch(maxLifeMin, () => {
  keepRangeOrder(maxLifeMin, maxLifeMax)
  applyScaleRanges()
})
watch(maxLifeMax, () => {
  if (maxLifeMin.value > maxLifeMax.value) maxLifeMax.value = maxLifeMin.value
  applyScaleRanges()
})
watch(showRegions, scheduleRender)
watch(showAttractors, scheduleRender)
watch(showPlacement, scheduleRender)
watch(showTerrain, scheduleRender)

onMounted(() => {
  const canvas = stage.value?.getCanvas()
  if (canvas) {
    canvas.style.cursor = 'grab'
    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerup', stopPointer)
    canvas.addEventListener('pointercancel', stopPointer)
    canvas.addEventListener('wheel', onWheel, { passive: false })
  }

  themeObserver = new MutationObserver(() => {
    palette = readPalette()
    scheduleRender()
  })
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  })

  resetView()
})

onBeforeUnmount(() => {
  const canvas = stage.value?.getCanvas()
  if (canvas) {
    canvas.removeEventListener('pointerdown', onPointerDown)
    canvas.removeEventListener('pointermove', onPointerMove)
    canvas.removeEventListener('pointerup', stopPointer)
    canvas.removeEventListener('pointercancel', stopPointer)
    canvas.removeEventListener('wheel', onWheel)
  }
  themeObserver?.disconnect()
  themeObserver = null
  if (frame !== 0) cancelAnimationFrame(frame)
  frame = 0
  if (scaleFrame !== 0) cancelAnimationFrame(scaleFrame)
  scaleFrame = 0
})

useLazyRender(() => stage.value?.getCanvas(), render)
</script>

<template>
  <section>
    <header class="demo-head">
      <h1>Minecraft 式小镇生成</h1>
      <p class="demo-subtitle">
        基于 Minecraft chunkgen、noise-terrain 与空间殖民算法的随机小镇生成器。
      </p>
    </header>

    <div class="demo-controls">
      <NumberField v-model="seed" label="Seed" :step="1" />
      <CheckField v-model="showTerrain" label="Terrain (zoomed out)" />
      <CheckField v-model="showRegions" label="Highlight regions" />
      <CheckField v-model="showAttractors" label="Show attractors" />
      <CheckField v-model="showPlacement" label="Show placement" />
      <div class="demo-actions">
        <button type="button" @click="randomSeed">Random seed</button>
        <button type="button" @click="centerOnTown">Center on town</button>
        <button type="button" @click="resetView">Reset view</button>
      </div>
    </div>

    <div class="demo-sliders">
      <RangeField
        v-model="growthMin"
        label="Growth min"
        :min="TOWN_SCALE_LIMITS.growth.min"
        :max="TOWN_SCALE_LIMITS.growth.max"
        :step="0.05"
      />
      <RangeField
        v-model="growthMax"
        label="Growth max"
        :min="TOWN_SCALE_LIMITS.growth.min"
        :max="TOWN_SCALE_LIMITS.growth.max"
        :step="0.05"
      />
      <RangeField
        v-model="maxAttractors"
        label="Max attractors"
        :min="TOWN_ATTRACTOR_LIMITS.min"
        :max="TOWN_ATTRACTOR_LIMITS.max"
        :step="10"
      />
      <RangeField
        v-model="maxLifeMin"
        label="Max life min"
        :min="TOWN_MAX_LIFE_LIMITS.min"
        :max="TOWN_MAX_LIFE_LIMITS.max"
        :step="1"
      />
      <RangeField
        v-model="maxLifeMax"
        label="Max life max"
        :min="TOWN_MAX_LIFE_LIMITS.min"
        :max="TOWN_MAX_LIFE_LIMITS.max"
        :step="1"
      />
    </div>

    <StatGrid :rows="statsRows" />

    <div class="town-stage">
      <DemoCanvas ref="stage" :width="CANVAS_WIDTH" :height="CANVAS_HEIGHT" class="town-canvas" />
      <div class="town-zoom" role="group" aria-label="缩放画布">
        <button
          type="button"
          aria-label="放大"
          title="放大"
          @click="zoomBy(ZOOM_STEP)"
        >
          +
        </button>
        <button
          type="button"
          aria-label="缩小"
          title="缩小"
          @click="zoomBy(1 / ZOOM_STEP)"
        >
          −
        </button>
      </div>
    </div>

    <p class="demo-hint">
      拖拽平移, 滚轮或双指捏合缩放, 蓝线为 chunk 边界（{{ CHUNK_SIZE }}×{{ CHUNK_SIZE }} 世界单位）·
      紫色虚线为 placement region，紫色方块为 region 内选中的小镇起始 chunk。
      每个小镇的生长规模（半径/道路上限）与 max-life 会按自身种子在设定范围内随机；散点数量由 Max attractors 控制。
    </p>
  </section>
</template>

<style scoped>
.town-stage {
  position: relative;
  max-width: 100%;
}

.town-canvas {
  cursor: grab;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}

.town-zoom {
  position: absolute;
  right: 10px;
  bottom: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.town-zoom button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid var(--color-line-strong);
  border-radius: 10px;
  background: color-mix(in srgb, var(--color-soft) 88%, transparent);
  color: var(--color-ink);
  font: inherit;
  font-size: 22px;
  line-height: 1;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  backdrop-filter: blur(4px);
}

.town-zoom button:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.town-zoom button:active {
  transform: scale(0.96);
}

@media (max-width: 500px) {
  .town-zoom {
    right: 8px;
    bottom: 8px;
  }
}
</style>
