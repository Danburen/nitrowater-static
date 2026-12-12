<script setup lang="ts">
import { computed } from 'vue'
import { BIOME_PROFILES, BIOME_VALUES } from '../../algorithms/terrain/index.ts'

function contrastText(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16)
  const r = (value >> 16) & 0xff
  const g = (value >> 8) & 0xff
  const b = value & 0xff
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#1f2937' : '#f8fafc'
}

const props = defineProps<{
  counts: Uint32Array
  total: number
}>()

const segments = computed(() =>
  BIOME_VALUES
    .filter((biome) => props.counts[biome] > 0)
    .map((biome) => {
      const count = props.counts[biome]
      const profile = BIOME_PROFILES[biome]
      const percent = (count / props.total * 100).toFixed(1)

      return {
        biome,
        count,
        name: profile.name,
        color: profile.color,
        text: contrastText(profile.color),
        title: `${profile.name} ${count} (${percent}%)`,
        flexGrow: count,
      }
    }),
)
</script>

<template>
  <div class="demo-biome-bar">
    <span
      v-for="segment in segments"
      :key="segment.biome"
      :title="segment.title"
      :style="{ flexGrow: segment.flexGrow, background: segment.color, color: segment.text }"
    >
      {{ segment.name }} {{ segment.count }}
    </span>
  </div>
</template>
