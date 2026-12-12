<script setup lang="ts">
import { computed, ref } from 'vue'
import { useDelaunayField } from '../../../composables/use-delaunay-field.ts'
import StatGrid from '../../components/StatGrid.vue'

const props = withDefaults(defineProps<{
  count?: number
  seed?: number
  speed?: number
  active?: boolean
}>(), {
  count: 120,
  seed: 212311,
  speed: 1,
  active: true,
})

const canvas = ref<HTMLCanvasElement | null>(null)

const { stats } = useDelaunayField(canvas, {
  count: computed(() => props.count),
  seed: computed(() => props.seed),
  speed: computed(() => props.speed),
  active: computed(() => props.active),
  background: 'light',
  width: 800,
  height: 800,
})

const rows = computed<readonly (readonly [string, string])[]>(() => [
  ['Particles', String(stats.value.particles)],
  ['Mesh', `triangles ${stats.value.triangles} · edges ${stats.value.edges}`],
  ['Frame', `build ${stats.value.buildMs.toFixed(1)}ms · draw ${stats.value.drawMs.toFixed(1)}ms`],
])
</script>

<template>
  <div>
    <StatGrid :rows="rows" />
    <p class="demo-hint delaunay-hint">
      散点自动游动 · 鼠标靠近会推开散点 · 三角剖分逐帧重建
    </p>

    <canvas
      ref="canvas"
      class="demo-canvas delaunay-canvas"
      width="800"
      height="800"
    />
  </div>
</template>

<style scoped>
.delaunay-hint {
  margin: 0 0 10px;
}

.delaunay-canvas {
  touch-action: none;
  cursor: crosshair;
}
</style>
