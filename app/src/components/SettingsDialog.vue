<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useLocale } from '@/i18n/useLocale'
import { registerEscapeDismisser } from '@/composables/viewMachine'
import type { Locale } from '@/i18n'
import { clearAmapKeys, keysStatus, loadAmapKeys, saveAmapKeys, type AmapKeys } from '@/services/keys'
import { resetCapabilities } from '@/map/capabilities'
import { channelReason } from '@/map/capabilities'
import { readMapConfig } from '@/map/config'
import { runKeySelfCheck, type KeyCheckResult } from '@/services/key-check'

const dialog = ref<HTMLDialogElement | null>(null)
const { locale, setLocale, t } = useLocale()

/* ── 高德密钥：本机 localStorage，保存后提示刷新以重建地图实例 ── */
const keysForm = ref<AmapKeys>({ ...loadAmapKeys() })
const keysState = computed(() => keysStatus(keysForm.value))
/* 静态托管/无后端通道才需要提示“安全密钥明文进浏览器”的固有代价；代理通道由服务端兜住。 */
const staticChannel = computed(() => readMapConfig().channel === 'local')
const channelCode = computed(() => channelReason(staticChannel.value ? 'local' : 'proxy'))

/* ── S1 自检：结果四态化，失败给可执行动作 ── */
const checking = ref(false)
const checkResult = ref<KeyCheckResult | null>(null)

async function runCheck(): Promise<void> {
  if (checking.value) return
  checking.value = true
  try {
    checkResult.value = await runKeySelfCheck()
  } finally {
    checking.value = false
  }
}

function checkModeOf(id: 'jsapi' | 'rest'): string {
  return checkResult.value?.items.find((item) => item.id === id)?.mode ?? 'unreachable'
}

/** 自检结果文案走 capability.reason.* 词条，与能力灯、五槽口径完全一致，不另立一套。 */
function checkTextOf(id: 'jsapi' | 'rest'): string {
  const item = checkResult.value?.items.find((entry) => entry.id === id)
  if (!item) return ''
  if (item.mode === 'realtime') return t('settings.checkOk')
  const key = `capability.reason.${item.reason}`
  const text = t(key)
  return text === key ? t('capability.reason.UPSTREAM_UNREACHABLE') : text
}

function choose(next: Locale): void {
  setLocale(next)
}

function saveKeys(): void {
  saveAmapKeys(keysForm.value)
  keysForm.value = { ...loadAmapKeys() }
  /* 五槽按“已配置/未配置”重算，灯即时反映；地图实例仍按加载时 Key 建图，需刷新。 */
  resetCapabilities()
  /* 旧自检结果对应旧 Key，保存后必须作废，否则界面会显示一个已不成立的结论。 */
  checkResult.value = null
}

function clearKeys(): void {
  clearAmapKeys()
  keysForm.value = { jsapiKey: '', securityJsCode: '', webServiceKey: '' }
  resetCapabilities()
  checkResult.value = null
}

function open(): void {
  keysForm.value = { ...loadAmapKeys() }
  if (dialog.value && !dialog.value.open) dialog.value.showModal()
}

function close(): void {
  dialog.value?.close()
}

/* 原生 <dialog> 的 Esc 会自己关，但机器的 window 监听也会收到同一个 Esc 并去退返回栈。
   登记 dismisser 让它先被消化；机器未安装时浏览器原生的 cancel 仍然兜底关闭。 */
let offDismisser: (() => void) | null = null

onMounted(() => {
  offDismisser = registerEscapeDismisser(
    () => Boolean(dialog.value?.open),
    () => dialog.value?.close(),
  )
})

onBeforeUnmount(() => {
  offDismisser?.()
  offDismisser = null
})

defineExpose({ open, close })
</script>

<template>
  <dialog ref="dialog" class="settings-dialog" :aria-label="t('settings.title')">
    <form method="dialog" class="settings-card" @submit.prevent="close">
      <header>
        <h2>{{ t('settings.title') }}</h2>
        <button type="button" class="close" :aria-label="t('settings.close')" @click="close">×</button>
      </header>

      <fieldset>
        <legend>{{ t('settings.language') }}</legend>
        <label class="option">
          <input
            type="radio"
            name="locale"
            value="zh"
            :checked="locale === 'zh'"
            @change="choose('zh')"
          />
          <span>{{ t('settings.zh') }}</span>
        </label>
        <label class="option">
          <input
            type="radio"
            name="locale"
            value="en"
            :checked="locale === 'en'"
            @change="choose('en')"
          />
          <span>{{ t('settings.en') }}</span>
        </label>
      </fieldset>

      <fieldset>
        <legend>{{ t('settings.channelTitle') }}</legend>
        <p class="note">{{ staticChannel ? t('settings.channelLocal') : t('settings.channelProxy') }}</p>
        <p class="note">
          <span class="key-flag" :class="staticChannel ? 'warn' : 'ok'">{{ channelCode }}</span>
          <span> {{ staticChannel ? t('settings.channelExposed') : t('settings.channelSafe') }}</span>
        </p>
        <p class="note">{{ staticChannel ? t('settings.channelLocalHint') : t('settings.channelProxyHint') }}</p>
      </fieldset>

      <fieldset>
        <legend>{{ t('settings.keysTitle') }}</legend>
        <p class="note">{{ t('settings.keysPlatformHint') }}</p>

        <!-- 分步引导：三步对应三类 Key，每步说清「在哪申请 / 填在哪 / 填错会怎样」。
             不做成向导式弹窗：用户可能只缺一个 Key，强制走完三步反而增加摩擦。 -->
        <ol class="steps">
          <li class="step">
            <span class="step-no">1</span>
            <div>
              <strong>{{ t('settings.step1Title') }}</strong>
              <p class="note">{{ t('settings.step1Hint') }}</p>
              <label class="key-field">
                <span class="key-head">
                  <span class="key-label">{{ t('settings.jsapiKey') }}</span>
                  <span class="key-flag" :class="keysForm.jsapiKey ? 'ok' : 'warn'">
                    {{ keysForm.jsapiKey ? t('settings.keysConfigured') : t('settings.keysMissing') }}
                  </span>
                </span>
                <input
                  v-model="keysForm.jsapiKey"
                  type="password"
                  class="key-input"
                  autocomplete="off"
                  spellcheck="false"
                  :placeholder="t('settings.jsapiKey')"
                />
              </label>
              <label class="key-field">
                <span class="key-head">
                  <span class="key-label">{{ t('settings.securityJsCode') }}</span>
                  <span class="key-flag" :class="keysForm.securityJsCode ? 'ok' : 'warn'">
                    {{ keysForm.securityJsCode ? t('settings.keysConfigured') : t('settings.keysMissing') }}
                  </span>
                </span>
                <input
                  v-model="keysForm.securityJsCode"
                  type="password"
                  class="key-input"
                  autocomplete="off"
                  spellcheck="false"
                  :placeholder="t('settings.securityJsCode')"
                />
              </label>
            </div>
          </li>

          <li class="step">
            <span class="step-no">2</span>
            <div>
              <strong>{{ t('settings.step2Title') }}</strong>
              <p class="note">{{ t('settings.step2Hint') }}</p>
              <label class="key-field">
                <span class="key-head">
                  <span class="key-label">{{ t('settings.webServiceKey') }}</span>
                  <span class="key-flag" :class="keysForm.webServiceKey ? 'ok' : 'warn'">
                    {{ keysForm.webServiceKey ? t('settings.keysConfigured') : t('settings.keysMissing') }}
                  </span>
                </span>
                <input
                  v-model="keysForm.webServiceKey"
                  type="password"
                  class="key-input"
                  autocomplete="off"
                  spellcheck="false"
                  :placeholder="t('settings.webServiceKey')"
                />
              </label>
            </div>
          </li>

          <li class="step">
            <span class="step-no">3</span>
            <div>
              <strong>{{ t('settings.step3Title') }}</strong>
              <p class="note">{{ t('settings.step3Hint') }}</p>
            </div>
          </li>
        </ol>

        <div class="keys-actions">
          <button type="button" class="done" @click="saveKeys">{{ t('settings.keysSave') }}</button>
          <button type="button" class="ghost" @click="clearKeys">{{ t('settings.keysClear') }}</button>
          <button type="button" class="ghost" :disabled="checking" :aria-disabled="checking ? 'true' : undefined" :tabindex="checking ? -1 : undefined" @click="runCheck">
            {{ checking ? t('settings.checkRunning') : t('settings.checkRun') }}
          </button>
          <span class="keys-state" :class="keysState.complete ? 'ok' : 'warn'">
            {{ keysState.complete ? t('settings.keysComplete') : t('settings.keysIncomplete') }}
          </span>
        </div>

        <!-- 自检结果：四态化展示。失败文案带可执行动作，不出现错误码原文。 -->
        <ul v-if="checkResult" class="check-result">
          <li v-for="item in checkResult.items" :key="item.id" :class="`mode-${checkModeOf(item.id) === 'realtime' ? 'realtime' : 'unreachable'}`">
            <span class="check-name">{{ item.id === 'jsapi' ? t('settings.checkJsapi') : t('settings.checkRest') }}</span>
            <span class="check-text">{{ checkTextOf(item.id) }}</span>
          </li>
        </ul>

        <p class="note">{{ t('settings.keysRefreshHint') }}</p>
        <p class="note">{{ t('settings.checkExposureHint') }}</p>
      </fieldset>

      <p class="note">{{ t('settings.experimentsHint') }}</p>
      <p class="note">{{ t('settings.note') }}</p>
      <p v-if="staticChannel" class="note">{{ t('settings.keysStaticHint') }}</p>
      <p class="note">{{ t('settings.quotaHint') }}</p>
      <p class="note">{{ t('settings.keysNote') }}</p>

      <footer>
        <button type="submit" class="done">{{ t('settings.close') }}</button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
.settings-dialog {
  width: min(480px, calc(100vw - 32px));
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--card);
  color: var(--ink);
  box-shadow: 0 24px 70px rgb(28 33 29 / 22%);
}

.settings-dialog::backdrop {
  background: rgb(20 25 21 / 38%);
  backdrop-filter: blur(2px);
}

.settings-card {
  display: grid;
  gap: 14px;
  padding: 18px 20px 16px;
}

header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

h2 {
  margin: 0;
  font-size: 17px;
}

.close {
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--muted);
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
}

.close:hover {
  background: var(--accent-soft);
  color: var(--ink);
}

fieldset {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  border: 0;
}

legend {
  margin-bottom: 8px;
  color: var(--muted);
  font-size: 12px;
}

.option {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px 11px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--color-card);
  font-size: 13px;
  cursor: pointer;
}

.option:has(input:checked) {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.option input {
  accent-color: var(--accent);
}

.key-field {
  display: grid;
  gap: 4px;
}

.steps {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.step {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 10px;
  align-items: start;
}

.step > div {
  display: grid;
  gap: 8px;
}

.step-no {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 1px solid var(--line);
  border-radius: 50%;
  color: var(--muted);
  font-size: var(--text-meta);
}

.check-result {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.check-result li {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  padding: 6px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  font-size: var(--text-meta);
}

.check-result .mode-realtime {
  border-color: var(--status-realtime);
  background: var(--status-realtime-soft);
  color: var(--status-realtime);
}

.check-result .mode-unreachable {
  border-color: var(--status-unreachable);
  border-style: dashed;
  background: var(--status-unreachable-soft);
  color: var(--status-unreachable);
}

.check-name {
  font-weight: 600;
}

.key-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.key-flag {
  font-size: var(--text-meta);
}

.key-flag.ok {
  color: var(--color-primary-strong);
}

.key-flag.warn {
  color: var(--color-accent-strong);
}

.key-label {
  color: var(--muted);
  font-size: 12px;
}

.key-input {
  width: 100%;
  box-sizing: border-box;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--color-card);
  color: var(--ink);
  font-size: 13px;
  font-family: inherit;
}

.key-input:focus {
  outline: 2px solid var(--accent);
  outline-offset: -1px;
  border-color: var(--accent);
}

.keys-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 2px;
}

.keys-state {
  font-size: var(--text-meta);
}

.keys-state.ok {
  color: var(--color-primary-strong);
}

.keys-state.warn {
  color: var(--color-accent-strong);
}

.ghost {
  padding: 7px 12px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: var(--color-card);
  color: var(--muted);
  font-size: 12px;
  cursor: pointer;
}

.ghost:hover {
  color: var(--ink);
  border-color: var(--accent);
}

.note {
  margin: 0;
  color: var(--muted);
  font-size: var(--text-meta);
  line-height: 1.6;
}

footer {
  display: flex;
  justify-content: flex-end;
}

.done {
  padding: 7px 16px;
  border: 0;
  border-radius: 7px;
  background: var(--accent);
  color: var(--color-card);
  font-size: 12px;
  cursor: pointer;
}
</style>
