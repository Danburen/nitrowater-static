<script setup lang="ts">
import { computed } from 'vue'

const model = defineModel<number>({ required: true })

const props = defineProps<{
  label: string
  min: number
  max: number
  step: number
  hint?: string
  code?: string
}>()

const display = computed(() =>
  props.step >= 1 ? String(Math.round(model.value)) : model.value.toFixed(2),
)
</script>

<template>
  <div class="demo-slider">
    <div class="demo-slider-head">
      <label>{{ label }}</label>
      <output>{{ display }}</output>
    </div>
    <input v-model.number="model" type="range" :min="min" :max="max" :step="step" />
    <p v-if="hint" class="demo-hint">
      <code v-if="code">{{ code }}</code>
      <span v-if="code"> · </span>{{ hint }}
    </p>
  </div>
</template>
