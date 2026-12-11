<script setup lang="ts">
import { computed } from 'vue'
import { useLocale } from '@/i18n/useLocale'
import { pop, useDegradeReason, useStackDepth, useViewState } from '@/composables/viewMachine'
import { attributionLine } from '@/map/compliance'

/**
 * 底部状态条（GC-6 四区之一）：常驻不卸载。
 *
 * 精简态（3d 与 god）只留返回与归因；「模式徽标」是 T-P0-08 的产出，本轮只留空槽。
 * 不渲染 `runtime` / `dataMode`：机器默认值是 `static` / `unreachable`，
 * 渲染出来等于把「不可达」当成状态显示（X-02）。
 */
const { locale, t } = useLocale()
const machine = useViewState()
const depth = useStackDepth()
const degrade = useDegradeReason()

const compact = computed(() => machine.value.camera !== '2d')
const canPop = computed(() => depth.value > 0 || machine.value.panel !== null)
/* 归因随语言切换：英文界面不得残留中文，中文仍用官方口径。 */
const attribution = computed(() => attributionLine(locale.value))
</script>

<template>
  <footer class="status-bar no-print" :class="{ 'is-compact': compact }" role="status" :aria-label="t('hud.statusAria')">
    <button
      type="button"
      class="hud-back"
      :disabled="!canPop"
      :title="t('hud.backHint')"
      @click="pop()"
    >
      {{ t('hud.back') }}
    </button>

    <!-- 模式徽标槽：T-P0-08 接线前留空，不显示「待接线」文案，避免伪造观测。 -->
    <span class="hud-mode" data-slot="runtime-mode" hidden />

    <span class="hud-attribution">{{ attribution }}</span>

    <span v-if="degrade && !compact" class="hud-degrade">{{ degrade }}</span>
  </footer>
</template>

<style scoped>
.status-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 9;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 32px;
  padding: 4px 16px;
  background: var(--card);
  border-top: 1px solid var(--line);
  color: var(--muted);
  font-size: 12px;
}

.status-bar.is-compact {
  background: var(--accent-soft);
  opacity: 0.72;
}

.hud-back {
  padding: 2px 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--color-card);
  color: var(--ink);
  font-size: 12px;
  cursor: pointer;
}

.hud-back:disabled {
  color: var(--muted);
  cursor: default;
}

.hud-attribution {
  margin-left: auto;
}

.hud-degrade {
  color: var(--warn);
}
</style>
