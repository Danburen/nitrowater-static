<script setup lang="ts">
const model = defineModel<boolean>({ required: true })

defineProps<{
  label: string
}>()
</script>

<template>
  <label class="demo-check">
    <input v-model="model" type="checkbox" />
    <span>{{ label }}</span>
  </label>
</template>
