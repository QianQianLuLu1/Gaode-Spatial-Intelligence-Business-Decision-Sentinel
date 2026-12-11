<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { callAmapTool } from '@/services/amap'
import { suggestPlaces, type DiscoverFetcher, type DiscoverTip } from '@/services/discover'
import { useLocale } from '@/i18n/useLocale'
import { timeSearch } from '@/telemetry'
import { registerEscapeDismisser } from '@/composables/viewMachine'

/**
 * 输入提示（AutoComplete 的 REST 等价实现）。
 *
 * 为什么不用 AMap.AutoComplete：面板在 demo 模式下不加载 JSAPI，
 * 而 REST 的 inputtips 不依赖地图实例，两种模式同一套行为；
 * 选中提示后仍由调用方决定「取详情还是直接检索」。
 */
const props = defineProps<{
  modelValue: string
  city: string
  disabled?: boolean
  placeholder?: string
  /** 测试注入；缺省走 REST inputtips。 */
  fetcher?: DiscoverFetcher
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
  select: [tip: DiscoverTip]
}>()

const { t } = useLocale()

const defaultFetcher: DiscoverFetcher = async (tool, args) => {
  const result = await callAmapTool(tool, args)
  return result.data
}

const text = ref(props.modelValue)
const inputEl = ref<HTMLInputElement | null>(null)
const tips = ref<DiscoverTip[]>([])
const open = ref(false)
const active = ref(-1)
const loading = ref(false)
let timer: number | null = null

watch(
  () => props.modelValue,
  (next) => {
    if (next !== text.value) text.value = next
  },
)

const listVisible = computed(() => open.value && tips.value.length > 0)

function close(): void {
  open.value = false
  active.value = -1
}

async function load(keyword: string): Promise<void> {
  const fetcher = props.fetcher ?? defaultFetcher
  loading.value = true
  try {
    const next = await timeSearch('suggest', () => suggestPlaces(keyword, props.city, fetcher, 5))
    tips.value = next
    open.value = next.length > 0
    active.value = next.length > 0 ? 0 : -1
  } catch {
    /* 提示是增强项：失败就收起下拉，不往正文里丢错误（检索本身仍会给出结果或原因）。 */
    tips.value = []
    close()
  } finally {
    loading.value = false
  }
}

watch(text, (next) => {
  emit('update:modelValue', next)
  if (timer !== null) window.clearTimeout(timer)
  if (props.disabled || next.trim().length < 2) {
    tips.value = []
    close()
    return
  }
  /* 300ms 防抖：逐字请求会打满 inputtips 配额，也让人眼看不清下拉在跳什么。 */
  timer = window.setTimeout(() => void load(next.trim()), 300)
})

function choose(index: number): void {
  const tip = tips.value[index]
  if (!tip) return
  text.value = tip.name
  emit('select', tip)
  close()
}

function onKeydown(event: KeyboardEvent): void {
  if (!listVisible.value) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    active.value = (active.value + 1) % tips.value.length
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    active.value = (active.value - 1 + tips.value.length) % tips.value.length
  } else if (event.key === 'Enter') {
    event.preventDefault()
    choose(active.value)
  }
  /* Esc 不在这里：输入框的 keydown 会冒泡到 window，机器的 dismisser 统一处理，
     这里再关一次会让机器以为没人消化、转头去退返回栈。 */
}

/* 下拉开着时 Esc 归 dismisser：收起下拉且不选中任何条目。 */
let offDismisser: (() => void) | null = null

onMounted(() => {
  offDismisser = registerEscapeDismisser(() => listVisible.value, close)
})

onBeforeUnmount(() => {
  if (timer !== null) window.clearTimeout(timer)
  offDismisser?.()
  offDismisser = null
})

/* 证据抽屉的「去补证」要能把焦点落到输入框，故暴露 focus。 */
defineExpose({ focus: () => inputEl.value?.focus() })
</script>

<template>
  <div class="place-suggest">
    <input
      ref="inputEl"
      v-model="text"
      class="suggest-input"
      type="text"
      role="combobox"
      aria-autocomplete="list"
      :aria-expanded="listVisible"
      aria-controls="place-suggest-list"
      :aria-activedescendant="listVisible && active >= 0 ? `place-tip-${active}` : undefined"
      :disabled="disabled"
      :placeholder="placeholder"
      maxlength="40"
      @keydown="onKeydown"
      @blur="close"
    />
    <span v-if="loading" class="suggest-loading">{{ t('workbench.poiSuggestLoading') }}</span>
    <ul v-if="listVisible" id="place-suggest-list" class="suggest-list" role="listbox">
      <li
        v-for="(tip, index) in tips"
        :id="`place-tip-${index}`"
        :key="tip.id || `${tip.name}-${index}`"
        role="option"
        :aria-selected="index === active"
        :class="{ active: index === active }"
        @mousedown.prevent="choose(index)"
        @mouseenter="active = index"
      >
        <span class="suggest-name">{{ tip.name }}</span>
        <span class="suggest-meta">{{ [tip.district, tip.address].filter(Boolean).join(' · ') }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.place-suggest {
  position: relative;
  flex: 1;
  min-width: 0;
}

.suggest-input {
  width: 100%;
  min-height: var(--touch-target);
  padding: 6px 10px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--card);
  color: var(--ink);
  font-family: inherit;
  font-size: var(--text-body);
}

.suggest-input:focus-visible {
  outline: none;
  box-shadow: var(--focus-ring);
}

.suggest-loading {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--muted);
  font-size: var(--text-meta);
}

.suggest-list {
  position: absolute;
  z-index: 8;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  margin: 0;
  padding: 4px;
  list-style: none;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--card);
  box-shadow: 0 6px 18px rgb(0 0 0 / 10%);
  max-height: 240px;
  overflow-y: auto;
}

.suggest-list li {
  display: grid;
  gap: 2px;
  padding: 6px 8px;
  border-radius: 6px;
  cursor: pointer;
  min-height: 40px;
}

.suggest-list li.active {
  background: var(--accent-soft);
}

.suggest-name {
  font-size: var(--text-meta);
  font-weight: 600;
  color: var(--ink);
}

.suggest-meta {
  font-size: var(--text-meta);
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
