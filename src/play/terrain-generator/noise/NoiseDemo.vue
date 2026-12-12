<script setup lang="ts">
import { onBeforeUnmount, reactive, ref, watch } from 'vue'
import {
  DEFAULT_TERRAIN_PARAMS,
  drawPixelTerrain,
} from '../../../algorithms/terrain/index.ts'
import DemoCanvas from '../../components/DemoCanvas.vue'
import NumberField from '../../components/NumberField.vue'
import RangeField from '../../components/RangeField.vue'
import SelectField from '../../components/SelectField.vue'
import StatGrid from '../../components/StatGrid.vue'
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  DEFAULT_SEED,
  SEASONS,
  TERRAIN_PARAM_SPECS,
  seasonName,
} from '../demo-config.ts'
import { useLazyRender } from '../../use-lazy-render.ts'

const RENDER_DELAY_MS = 250

const seed = ref(DEFAULT_SEED)
const season = ref(0)
const params = reactive({
  basePeriod: DEFAULT_TERRAIN_PARAMS.basePeriod,
  elevationExponent: DEFAULT_TERRAIN_PARAMS.elevationExponent,
  moistureContrast: DEFAULT_TERRAIN_PARAMS.moistureContrast,
  freqMultiplier: DEFAULT_TERRAIN_PARAMS.freqMultiplier,
})
const statsRows = ref<readonly (readonly [string, string])[]>([])
const stage = ref<InstanceType<typeof DemoCanvas> | null>(null)

let renderTimer = 0

function scheduleRender(): void {
  if (renderTimer !== 0) window.clearTimeout(renderTimer)
  renderTimer = window.setTimeout(() => {
    renderTimer = 0
    render()
  }, RENDER_DELAY_MS)
}

function render(): void {
  const canvas = stage.value?.getCanvas()
  if (!canvas) return

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const normalizedSeed = Math.trunc(seed.value) >>> 0
  const start = performance.now()
  drawPixelTerrain(ctx, CANVAS_WIDTH, CANVAS_HEIGHT, normalizedSeed, params, season.value)
  const elapsed = performance.now() - start

  statsRows.value = [
    [
      'Render',
      `seed ${normalizedSeed} · ${CANVAS_WIDTH}×${CANVAS_HEIGHT} px · ${(elapsed / 1000).toFixed(2)}s · ${seasonName(season.value)}`,
    ],
    [
      'Params',
      `base ${params.basePeriod} · exponent ${params.elevationExponent.toFixed(1)} · moisture ${params.moistureContrast.toFixed(1)} · freq ×${params.freqMultiplier}`,
    ],
  ]
}

function resetParams(): void {
  Object.assign(params, DEFAULT_TERRAIN_PARAMS)
  render()
}

watch(params, scheduleRender)
watch(season, scheduleRender)
watch(seed, scheduleRender)

useLazyRender(() => stage.value?.getCanvas(), render)

onBeforeUnmount(() => {
  if (renderTimer !== 0) window.clearTimeout(renderTimer)
})
</script>

<template>
  <section>
    <header class="demo-head">
      <h1>柏林噪声地形</h1>
    </header>

    <div class="demo-controls">
      <NumberField v-model="seed" label="Seed" :step="1" />
      <SelectField v-model="season" label="Season" :options="SEASONS" />
      <div class="demo-actions">
        <button type="button" @click="render">Regenerate</button>
        <button type="button" @click="resetParams">Reset params</button>
      </div>
    </div>

    <div class="demo-sliders">
      <RangeField
        v-for="spec in TERRAIN_PARAM_SPECS"
        :key="spec.key"
        v-model="params[spec.key]"
        :label="spec.label"
        :min="spec.min"
        :max="spec.max"
        :step="spec.step"
        :hint="spec.hint"
        :code="spec.key"
      />
    </div>

    <StatGrid :rows="statsRows" />

    <DemoCanvas ref="stage" :width="CANVAS_WIDTH" :height="CANVAS_HEIGHT" />
  </section>
</template>
