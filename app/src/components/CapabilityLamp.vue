<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { dataModeLabel } from '@/domain/site/labels'
import {
  CAPABILITY_SLOTS,
  getCapabilitySnapshot,
  subscribeCapabilities,
  type CapabilityReason,
  type CapabilitySlot,
  type CapabilityState,
} from '@/map/capabilities'
import { useLocale } from '@/i18n/useLocale'
import { registerEscapeDismisser } from '@/composables/viewMachine'

const { locale, t } = useLocale()
const panelOpen = ref(false)
const slots = ref<CapabilitySlot[]>([...CAPABILITY_SLOTS])
const states = ref(getCapabilitySnapshot())

let unsubscribe: (() => void) | null = null
let offDismisser: (() => void) | null = null

onMounted(() => {
  unsubscribe = subscribeCapabilities((next) => {
    states.value = next
  })
  /* 抽屉自己关掉 Esc（:close-on-press-escape="false"），改由机器的 dismisser 消化，
     否则 Element 的 document 监听会先关抽屉，机器随后照样去退返回栈。 */
  offDismisser = registerEscapeDismisser(
    () => panelOpen.value,
    () => {
      panelOpen.value = false
    },
  )
})

onBeforeUnmount(() => {
  unsubscribe?.()
  unsubscribe = null
  offDismisser?.()
  offDismisser = null
})

function slotState(slot: CapabilitySlot): CapabilityState {
  return states.value[slot]
}

function reasonText(reason: CapabilityReason): string {
  return t(`capability.reason.${reason}`)
}

function slotLabel(slot: CapabilitySlot): string {
  return t(`capability.${slot}`)
}

/** 悬停提示只写状态与原因，不出现任何 Key 片段。 */
function slotHint(slot: CapabilitySlot): string {
  const state = slotState(slot)
  return `${slotLabel(slot)} · ${dataModeLabel(state.mode, locale.value)} · ${reasonText(state.reason)}`
}

function updatedAt(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleTimeString()
}

const rows = computed(() =>
  slots.value.map((slot) => ({
    slot,
    label: slotLabel(slot),
    state: slotState(slot),
    mode: dataModeLabel(slotState(slot).mode, locale.value),
    reason: reasonText(slotState(slot).reason),
    time: updatedAt(slotState(slot).at),
  })),
)
</script>

<template>
  <div class="capability-lamp" role="group" :aria-label="t('capability.open')">
    <button
      v-for="slot in slots"
      :key="slot"
      type="button"
      class="dot"
      :class="`dot--${slotState(slot).mode}`"
      :data-slot="slot"
      :data-mode="slotState(slot).mode"
      :aria-label="slotHint(slot)"
      :title="slotHint(slot)"
      @click="panelOpen = true"
    />
    <button type="button" class="lamp-label" :title="t('capability.open')" @click="panelOpen = true">
      {{ t('capability.title') }}
    </button>

    <el-drawer v-model="panelOpen" :title="t('capability.panelTitle')" size="420px" append-to-body :close-on-press-escape="false">
      <p class="panel-hint">{{ t('capability.panelHint') }}</p>
      <ul class="rows">
        <li v-for="row in rows" :key="row.slot" class="row">
          <span class="dot" :class="`dot--${row.state.mode}`" aria-hidden="true" />
          <div class="row-body">
            <p class="row-title">
              <strong>{{ row.label }}</strong>
              <span class="row-mode">{{ row.mode }}</span>
            </p>
            <p class="row-reason" :data-reason="row.state.reason">{{ row.reason }}</p>
            <p class="row-time">{{ t('capability.lastAt', { time: row.time }) }}</p>
          </div>
        </li>
      </ul>
      <p class="panel-note">{{ t('capability.sketchNote') }}</p>
    </el-drawer>
  </div>
</template>

<style scoped>
.capability-lamp {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.dot {
  width: 10px;
  height: 10px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 50%;
  cursor: pointer;
}

.dot--realtime {
  background: var(--color-success-mid);
  border-color: var(--color-success-mid);
}

.dot--cached {
  background: var(--color-info);
  border-color: var(--color-info);
}

.dot--unreachable {
  background: var(--color-border-mute);
  border-color: var(--color-border-faint);
}

.dot--frozen-sample {
  background: repeating-linear-gradient(135deg, var(--color-amber-mid) 0 3px, var(--color-amber-light) 3px 6px);
  border-color: var(--color-amber-deep);
}

.lamp-label {
  padding: 0 2px;
  border: 0;
  background: none;
  color: var(--muted);
  font-size: var(--text-meta);
  line-height: 1.4;
  cursor: pointer;
}

.lamp-label:hover {
  color: var(--ink);
}

.panel-hint,
.panel-note {
  margin: 0 0 12px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.6;
}

.panel-note {
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px dashed var(--line);
}

.rows {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--card);
}

.row .dot {
  margin-top: 5px;
  cursor: default;
}

.row-body {
  flex: 1;
  min-width: 0;
}

.row-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 13px;
}

.row-mode {
  padding: 0 6px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--muted);
  font-size: var(--text-meta);
}

.row-reason,
.row-time {
  margin: 4px 0 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
}
</style>
