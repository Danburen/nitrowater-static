<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { metaballMatrix } from '../../../algorithms/metaball/index.ts'
import LavaLamp from '../../../components/LavaLamp.vue'
import NumberField from '../../components/NumberField.vue'
import RangeField from '../../components/RangeField.vue'
import StatGrid from '../../components/StatGrid.vue'

const MIN_BLOBS = 3
const MAX_BLOBS = 20

const seed = ref(7)
const blobs = ref(10)
const viscosity = ref(0.6)
const speed = ref(1)

const rows = computed<readonly (readonly [string, string])[]>(() => [
  ['Technique', 'SVG feGaussianBlur → feColorMatrix 阈值蒙版（零 JS 逐帧）'],
  ['Blobs', `${blobs.value} 个 · 3 组共享漂移 keyframes`],
  ['Threshold', metaballMatrix(viscosity.value)],
  ['Motion', `循环 ${speed.value.toFixed(2)}× 速度`],
])

function randomSeed(): void {
  seed.value = Math.floor(Math.random() * 100000) >>> 0
}

// The number field is free text, so keep the count inside the render range.
watch(blobs, (value) => {
  const next = Math.max(MIN_BLOBS, Math.min(MAX_BLOBS, Math.trunc(value) || 10))
  if (next !== value) blobs.value = next
})
</script>

<template>
  <section>
    <header class="demo-head">
      <h1>熔岩灯</h1>
      <p class="demo-subtitle">
        多个圆的高斯模糊 alpha 叠加后，用 feColorMatrix 一刀切出等值面，相邻球体就会像液体一样黏连。动画全部交给 CSS，没有逐帧 JS。
      </p>
    </header>

    <div class="demo-controls">
      <NumberField v-model="seed" label="Seed" :step="1" />
      <NumberField v-model="blobs" label="Blobs" :min="MIN_BLOBS" :max="MAX_BLOBS" :step="1" />
      <div class="demo-actions">
        <button type="button" @click="randomSeed">Random seed</button>
      </div>
    </div>

    <div class="demo-sliders">
      <RangeField
        v-model="viscosity"
        label="黏度"
        :min="0"
        :max="1"
        :step="0.05"
        hint="阈值越低，球体越早融合成一片。"
        code="viscosity"
      />
      <RangeField
        v-model="speed"
        label="速度"
        :min="0.2"
        :max="2"
        :step="0.1"
        hint="只改 CSS animation-duration，不增加渲染开销。"
        code="speed"
      />
    </div>

    <StatGrid :rows="rows" />

    <div class="demo-stage">
      <LavaLamp :blobs="blobs" :seed="seed" :viscosity="viscosity" :speed="speed" />
    </div>
  </section>
</template>
