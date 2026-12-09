<script setup lang="ts">
import { useAppMode } from '@/composables/useAppMode'
import { useLocale } from '@/i18n/useLocale'

/* 统一入口的模式切换：两个模式的顶栏共用这一个分段控件，切换只改 URL 参数，不跳页。 */
const { mode, setMode } = useAppMode()
const { t } = useLocale()
</script>

<template>
  <div class="mode-switch" role="group" :aria-label="t('app.modeSwitch')">
    <button
      type="button"
      class="mode-pill"
      :class="{ active: mode === 'work' }"
      :aria-current="mode === 'work' ? 'page' : undefined"
      @click="setMode('work')"
    >
      {{ t('app.work') }}
    </button>
    <button
      type="button"
      class="mode-pill"
      :class="{ active: mode === 'demo' }"
      :aria-current="mode === 'demo' ? 'page' : undefined"
      @click="setMode('demo')"
    >
      {{ t('app.demo') }}
    </button>
  </div>
</template>

<style scoped>
.mode-switch {
  display: flex;
  padding: 2px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--card);
}

.mode-pill {
  padding: 3px 12px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}

.mode-pill:hover {
  color: var(--ink);
  background: var(--accent-soft);
}

.mode-pill.active {
  background: var(--accent);
  color: var(--color-card);
  font-weight: 600;
}
</style>
