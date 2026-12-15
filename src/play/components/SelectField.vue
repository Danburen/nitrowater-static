<script setup lang="ts" generic="T extends string | number">
const model = defineModel<T>({ required: true })

defineProps<{
  label: string
  options: readonly { value: T; label: string }[]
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
