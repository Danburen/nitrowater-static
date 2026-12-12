<script setup lang="ts">
const model = defineModel<number>()

defineProps<{
  label: string
  options: readonly { value: number; label: string }[]
}>()
</script>

<template>
  <label class="demo-field">
    <span>{{ label }}</span>
    <select v-model="model">
      <option v-for="option in options" :key="option.value" :value="option.value">
        {{ option.label }}
      </option>
    </select>
  </label>
</template>
