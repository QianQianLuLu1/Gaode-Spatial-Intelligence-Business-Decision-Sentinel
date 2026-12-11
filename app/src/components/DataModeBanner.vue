<script setup lang="ts">
import { computed } from 'vue'
import { useLocale } from '@/i18n/useLocale'
import { formatShortTime } from '@/lib/time'
import type { DataMode } from '@/domain/site/types'

/**
 * 内容区数据态横幅（S1）。
 *
 * 存在的理由：四态原本散落在 6 处（候选卡徽标、证据条目、图例、报告模式带……），
 * 用户滚动到报告第 6 段时已经丢失「这是冻结样例」的上下文。这是唯一可能造成
 * 错误商业决策的体验缺陷——把冻结样例当成当前观测外发，代价远高于任何视觉瑕疵。
 *
 * 硬约束：
 * - `unreachable` 绝不携带数据，横幅只给原因与动作，不显示任何点位或数值。
 * - `frozen-sample` 必须显示原始采集时间，且该时间**不折叠**（移动端同样常显）。
 * - 每条错误必带一个可执行动作；文案不出现错误码原文、undefined/null/Error:。
 */
const props = defineProps<{
  mode: DataMode | null
  /** 原始采集时间（ISO）。冻结样例必传。 */
  asOf?: string | null
  /** 不可达原因码；由 capabilities 五槽给出。 */
  reason?: string | null
}>()

const emit = defineEmits<{
  'open-settings': []
  'show-platform-hint': []
  'use-demo': []
  retry: []
}>()

const { t } = useLocale()

const timeText = computed(() => formatShortTime(props.asOf) ?? t('badge.timeUnknown'))

/** 未配置类原因：动作是「去设置」。 */
const MISSING_KEY_REASONS = new Set(['NO_JSAPI_KEY', 'NO_SECURITY_CODE', 'NO_SERVICE_KEY'])
/** 平台不匹配：动作是「看该填哪类 Key」，而不是盲目去设置里重填。 */
const PLATFORM_REASONS = new Set(['KEY_PLATFORM_MISMATCH'])

const isMissingKey = computed(() => MISSING_KEY_REASONS.has(props.reason ?? ''))
const isPlatformMismatch = computed(() => PLATFORM_REASONS.has(props.reason ?? ''))

const text = computed(() => {
  if (props.mode === 'realtime') return t('dataMode.realtime', { time: timeText.value })
  if (props.mode === 'cached') return t('dataMode.cached', { time: timeText.value })
  if (props.mode === 'frozen-sample') return t('dataMode.frozen', { time: timeText.value })
  return t('dataMode.unreachable')
})

const tone = computed(() => {
  if (props.mode === 'realtime') return 'realtime'
  if (props.mode === 'cached') return 'cached'
  if (props.mode === 'frozen-sample') return 'frozen'
  if (props.mode === 'unreachable') return 'unreachable'
  return 'unknown'
})

/* 不可达时按原因给动作：三种原因对应三种修复路径，不能一律「去设置」。 */
const showActions = computed(() => props.mode === 'unreachable')
</script>

<template>
  <div class="dm-banner no-print" :class="`tone-${tone}`" role="status" aria-atomic="true" :aria-label="t('dataMode.bannerAria')">
    <p class="text">{{ text }}</p>

    <div v-if="showActions" class="actions">
      <button v-if="isMissingKey" type="button" class="act" @click="emit('open-settings')">
        {{ t('dataMode.actionSettings') }}
      </button>
      <button v-if="isPlatformMismatch" type="button" class="act" @click="emit('show-platform-hint')">
        {{ t('dataMode.actionPlatform') }}
      </button>
      <button type="button" class="act" @click="emit('use-demo')">{{ t('dataMode.actionDemo') }}</button>
      <button type="button" class="act ghost" @click="emit('retry')">{{ t('dataMode.actionRetry') }}</button>
    </div>

    <p v-if="isPlatformMismatch" class="hint">{{ t('dataMode.platformHint') }}</p>
  </div>
</template>

<style scoped>
.dm-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 14px;
  padding: 6px 28px;
  border-bottom: 1px solid var(--line);
  font-size: var(--text-meta);
  line-height: 1.6;
}

.text {
  margin: 0;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-left: auto;
}

.hint {
  flex-basis: 100%;
  margin: 0;
  opacity: 0.85;
}

.act {
  padding: 3px 10px;
  border: 1px solid currentColor;
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font-size: var(--text-meta);
  cursor: pointer;
}

.act.ghost {
  border-style: dashed;
}

.act:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}

.tone-realtime {
  background: var(--status-realtime-soft);
  color: var(--status-realtime);
  border-color: var(--status-realtime);
}

.tone-cached {
  background: var(--status-cached-soft);
  color: var(--status-cached);
  border-color: var(--status-cached);
}

/* 冻结样例用斜纹底：与 AppShell 原有的 demo-stripe 视觉语言一致，不靠颜色单独区分。 */
.tone-frozen {
  background: repeating-linear-gradient(135deg, var(--status-frozen-soft) 0 10px, transparent 10px 20px);
  color: var(--status-frozen);
  border-color: var(--status-frozen);
}

.tone-unreachable {
  background: var(--status-unreachable-soft);
  color: var(--status-unreachable);
  border-color: var(--status-unreachable);
}

.tone-unknown {
  background: var(--status-neutral-soft);
  color: var(--status-neutral);
  border-color: var(--status-neutral);
}

@media (max-width: 760px) {
  .dm-banner {
    padding: 6px 14px;
  }

  .actions {
    margin-left: 0;
  }
}
</style>
