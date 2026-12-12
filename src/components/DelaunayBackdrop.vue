<script setup lang="ts">
import { computed, ref } from 'vue'
import { useDelaunayField } from '../composables/use-delaunay-field.ts'

const props = withDefaults(defineProps<{
  count?: number
  seed?: number
  speed?: number
}>(), {
  count: 90,
  seed: 404,
  speed: 0.8,
})

const canvas = ref<HTMLCanvasElement | null>(null)
const root = ref<HTMLElement | null>(null)

// The canvas sits behind the copy, so the section is the pointer target; the
// composable still maps coordinates against the canvas box.
useDelaunayField(canvas, {
  count: computed(() => props.count),
  seed: computed(() => props.seed),
  speed: computed(() => props.speed),
  background: 'none',
  responsive: true,
  pointerTarget: root,
})
</script>

<template>
  <div ref="root" class="delaunay-backdrop">
    <canvas ref="canvas" class="delaunay-backdrop__canvas" aria-hidden="true" />
  </div>
</template>

<style scoped>
.delaunay-backdrop {
  display: block;
  width: 100%;
  height: 100%;
}

.delaunay-backdrop__canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: pan-y;
}
</style>
