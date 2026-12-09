<script setup lang="ts">
import { computed } from 'vue'
import { dataModeLabel } from '@/domain/site/labels'
import { useLocale } from '@/i18n/useLocale'
import { formatShortTime } from '@/lib/time'
import type { DataMode } from '@/domain/site/types'

/**
 * 统一来源徽标：来源 / 采集时间 / 数据模式 / 代理与否 / 缺口原因。
 *
 * 为什么单独成件：四态 data_mode、五槽能力灯、13 个原因码、许可水印原本各说各话，
 * 用户要在同一屏里自己拼「现在看的是不是实时」。这里用「颜色 + 形状 + 文字」三重编码，
 * 并把完整语义放进一个 role="status" 节点，屏幕阅读器播报整句而不是只播报数字。
 */
const props = defineProps<{
  mode?: DataMode | null
  asOf?: string | null
  /** 派生指标（代理圆 / 密度推断）必须显式标出，不与直接观测混排。 */
  viaProxy?: boolean
  /** 缺口原因（原因码或上游文案）；只在确实不可达时展示。 */
  reason?: string
  /** 来源名，缺省为高德。 */
  source?: string
  compact?: boolean
}>()

const { locale, t } = useLocale()

const REASON_LIMIT = 24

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

const timeText = computed(() => formatShortTime(props.asOf) ?? t('badge.timeUnknown'))

/** 不可达时把原因作为第五段；其它模式不塞原因，避免把上游噪音当结论展示。 */
const rawReason = computed(() => (tone.value === 'unreachable' ? (props.reason ?? '').trim() : ''))

function compose(reason: string): string {
  const parts = [modeText.value, props.source || t('badge.sourceAmap'), timeText.value]
  if (props.viaProxy) parts.push(t('badge.proxy'))
  if (reason) parts.push(reason)
  return parts.join(' · ')
}

const displayText = computed(() =>
  compose(rawReason.value.length > REASON_LIMIT ? `${rawReason.value.slice(0, REASON_LIMIT)}…` : rawReason.value),
)

const fullText = computed(() => compose(rawReason.value))

</script>

<template>
  <span
    class="src-badge"
    :class="[`mode-${tone}`, { compact }]"
    role="status"
    aria-atomic="true"
    :title="fullText"
  >
    <i class="shape" aria-hidden="true"></i>
    <span class="text">{{ displayText }}</span>
  </span>
</template>

<style scoped>
.src-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 2px 8px;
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
  font-size: var(--text-meta);
}

.text {
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 形状编码：实心=实时，半实心=缓存，斜纹=冻结样例，虚线空心=不可达。 */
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
