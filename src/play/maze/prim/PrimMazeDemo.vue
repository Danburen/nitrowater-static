<script setup lang="ts">
import { ref, watch } from 'vue'
import { PrimMaze } from '../../../algorithms/maze/prim.ts'
import type { MazeMap } from '../../../algorithms/maze/mazeMap.ts'
import DemoCanvas from '../../components/DemoCanvas.vue'
import NumberField from '../../components/NumberField.vue'
import StatGrid from '../../components/StatGrid.vue'
import { useLazyRender } from '../../use-lazy-render.ts'

const MAZE_SIZE = 41
const CANVAS_SIZE = 600
const DEFAULT_SEED = 212311

const seed = ref(DEFAULT_SEED)
const rows = ref<readonly (readonly [string, string])[]>([])
const stage = ref<InstanceType<typeof DemoCanvas> | null>(null)

/** Fixed wall tone: readable on both the dark and light stage backgrounds. */
const WALL_COLOR = '#8b93a3'

function drawMaze(canvas: HTMLCanvasElement, maze: MazeMap): number {
  const ctx = canvas.getContext('2d')
  if (!ctx) return 0
  const cell = Math.floor(Math.min(canvas.width / maze.width, canvas.height / maze.height))
  const offsetX = Math.floor((canvas.width - cell * maze.width) / 2)
  const offsetY = Math.floor((canvas.height - cell * maze.height) / 2)
  // The stage background is CSS (--color-soft); clear to transparency each pass.
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = WALL_COLOR
  let roads = 0
  for (let x = 0; x < maze.width; x++) {
    for (let y = 0; y < maze.height; y++) {
      if (maze.ceils[x][y] === 1) {
        ctx.fillRect(offsetX + x * cell, offsetY + y * cell, cell, cell)
      } else {
        roads++
      }
    }
  }

  return roads
}

function render(): void {
  const canvas = stage.value?.getCanvas()
  if (!canvas) return

  const normalizedSeed = Math.trunc(seed.value) >>> 0
  const maze = new PrimMaze(normalizedSeed, MAZE_SIZE, MAZE_SIZE).generate()
  const roads = drawMaze(canvas, maze)
  const total = maze.width * maze.height

  rows.value = [
    ['Grid', `${maze.width} × ${maze.height} · ${Math.round((roads / total) * 100)}% 可走`],
    ['Seed', String(normalizedSeed)],
  ]
}

function randomSeed(): void {
  seed.value = Math.floor(Math.random() * 100000) >>> 0
}

watch(seed, render)
useLazyRender(() => stage.value?.getCanvas(), render)
</script>

<template>
  <section>
    <header class="demo-head">
      <h1>Prim 随机迷宫</h1>
    </header>

    <div class="demo-controls">
      <NumberField v-model="seed" label="Seed" :step="1" />
      <div class="demo-actions">
        <button type="button" @click="randomSeed">Random seed</button>
      </div>
    </div>

    <StatGrid :rows="rows" />

    <DemoCanvas ref="stage" :width="CANVAS_SIZE" :height="CANVAS_SIZE" />
  </section>
</template>
