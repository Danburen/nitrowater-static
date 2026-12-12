<script setup lang="ts">
import { ref } from 'vue'

defineProps<{
  width: number
  height: number
}>()

const canvas = ref<HTMLCanvasElement | null>(null)

function getCanvas(): HTMLCanvasElement | null {
  return canvas.value
}

defineExpose({ getCanvas })
</script>

<template>
  <canvas ref="canvas" :width="width" :height="height" class="demo-canvas" />
</template>
