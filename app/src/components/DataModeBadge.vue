<script setup lang="ts">
import { computed } from 'vue'
import { dataModeLabel } from '@/domain/site/labels'
import { useLocale } from '@/i18n/useLocale'
import { formatShortTime } from '@/lib/time'
import type { DataMode } from '@/domain/site/types'

/**
 * 顶栏常驻数据态徽标（S1）。
 *
 * 与 `SourceBadge.vue` 的分工：`SourceBadge` 挂在候选卡/证据条目上，回答
 * 「这一条证据是什么口径」；本组件挂在 AppShell 顶栏，回答「我现在整个页面处于什么口径」，
 * 滚动到报告第 6 段也不会丢失这个上下文。
 *
 * 视觉沿用 SourceBadge 的三重编码（颜色 + 形状 + 文字），不另起一套：
 * 同一个状态在两处长得不一样，用户就要重新学一次。颜色**不是唯一区分**——
 * 实心/半实心/斜纹/虚线四种形状加上文字标签，色觉障碍用户同样可辨。
 */
const props = defineProps<{
  mode: DataMode | null
  /** 原始采集时间（ISO）。冻结样例必须传，用于常显采集时刻。 */
  asOf?: string | null
  /** 不可达时的原因码文案；只在确实不可达时展示。 */
  reason?: string | null
  compact?: boolean
}>()

const { locale, t } = useLocale()

const TONES: Record<DataMode, 'realtime' | 'cached' | 'frozen' | 'unreachable'> = {
  realtime: 'realtime',
  cached: 'cached',
  'frozen-sample': 'frozen',
  unreachable: 'unreachable',
}

const tone = computed(() => (props.mode ? TONES[props.mode] : 'unknown'))

const modeText = computed(() =>
  props.mode ? dataModeLabel(props.mode, locale.value) : t('badge.modeUnknown'),
)

/* 冻结样例的采集时间必须常显：它不是「多久之前」，而是「这份数据是哪天的观测」。 */
const timeText = computed(() => formatShortTime(props.asOf) ?? t('badge.timeUnknown'))

const reasonText = computed(() => (tone.value === 'unreachable' ? (props.reason ?? '').trim() : ''))

const label = computed(() => {
  const parts = [modeText.value, timeText.value]
  if (reasonText.value) parts.push(reasonText.value)
  return parts.join(' · ')
})
</script>

<template>
  <span
    class="dm-badge"
    :class="[`mode-${tone}`, { compact }]"
    role="status"
    aria-atomic="true"
    :title="label"
  >
    <i class="shape" aria-hidden="true"></i>
    <span class="text">{{ modeText }}</span>
    <span v-if="asOf" class="time">{{ timeText }}</span>
  </span>
</template>

<style scoped>
.dm-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 2px 10px;
  border: 1px solid var(--status-neutral);
  border-radius: 999px;
  background: var(--status-neutral-soft);
  color: var(--status-neutral);
  font-size: var(--text-meta);
  line-height: 1.6;
  white-space: nowrap;
}

.compact {
  padding: 1px 6px;
}

.text {
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 600;
}

.time {
  opacity: 0.85;
}

/* 形状编码与 SourceBadge 保持一致：实心=实时，半实心=缓存，斜纹=冻结样例，虚线空心=不可达。 */
.shape {
  flex: none;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  border: 1px solid currentColor;
}

.mode-realtime {
  color: var(--status-realtime);
  background: var(--status-realtime-soft);
  border-color: var(--status-realtime);
}

.mode-realtime .shape {
  background: currentColor;
}

.mode-cached {
  color: var(--status-cached);
  background: var(--status-cached-soft);
  border-color: var(--status-cached);
}

.mode-cached .shape {
  background: linear-gradient(90deg, currentColor 50%, transparent 50%);
}

.mode-frozen {
  color: var(--status-frozen);
  background: var(--status-frozen-soft);
  border-color: var(--status-frozen);
}

.mode-frozen .shape {
  background: repeating-linear-gradient(45deg, currentColor 0 2px, transparent 2px 4px);
}

.mode-unreachable {
  color: var(--status-unreachable);
  background: var(--status-unreachable-soft);
  border-style: dashed;
}

.mode-unreachable .shape {
  border-style: dashed;
  background: transparent;
}

.mode-unknown {
  color: var(--status-neutral);
  background: var(--status-neutral-soft);
  border-color: var(--status-neutral);
}

.mode-unknown .shape {
  background: transparent;
  border-style: dotted;
}
</style>
