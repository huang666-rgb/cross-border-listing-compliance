<script setup lang="ts">
withDefaults(
  defineProps<{
    /** 提示文案，留空则只显示插画 */
    text?: string
    /** 插画边长，单位 px */
    size?: number
  }>(),
  { text: '', size: 88 },
)
</script>

<template>
  <div class="empty-hint">
    <svg
      :width="size"
      :height="size"
      viewBox="0 0 96 96"
      fill="none"
      aria-hidden="true"
    >
      <g stroke="#c9d3c6" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
        <path d="M22 24a3 3 0 0 1 3-3h25l11 11v44a3 3 0 0 1-3 3H25a3 3 0 0 1-3-3V24Z" />
        <path d="M50 21v9a2 2 0 0 0 2 2h9" />
        <path d="M31 44h20M31 53h26M31 62h15" />
      </g>
      <path
        d="M62 80l4-9 10-10 5 5-10 10-9 4Z"
        stroke="#4f9d57"
        stroke-width="1.6"
        stroke-linejoin="round"
      />
      <path d="M76 61l5 5" stroke="#4f9d57" stroke-width="1.6" stroke-linecap="round" />
      <path d="M24 84h48" stroke="#dfe6dc" stroke-width="1.6" stroke-linecap="round" />
    </svg>
    <p v-if="text" class="empty-hint__text">{{ text }}</p>
  </div>
</template>

<style scoped>
.empty-hint {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 12px 0;
}

.empty-hint__text {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: #97a395;
  text-align: center;
}
</style>
