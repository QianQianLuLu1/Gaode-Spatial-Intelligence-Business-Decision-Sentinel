<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useLocale } from '@/i18n/useLocale'
import { registerEscapeDismisser } from '@/composables/viewMachine'
import type { Locale } from '@/i18n'
import { clearAmapKeys, keysStatus, loadAmapKeys, saveAmapKeys, type AmapKeys } from '@/services/keys'
import { resetCapabilities } from '@/map/capabilities'
import { channelReason } from '@/map/capabilities'
import { readMapConfig } from '@/map/config'

const dialog = ref<HTMLDialogElement | null>(null)
const { locale, setLocale, t } = useLocale()

/* ── 高德密钥：本机 localStorage，保存后提示刷新以重建地图实例 ── */
const keysForm = ref<AmapKeys>({ ...loadAmapKeys() })
const keysState = computed(() => keysStatus(keysForm.value))
/* 静态托管/无后端通道才需要提示“安全密钥明文进浏览器”的固有代价；代理通道由服务端兜住。 */
const staticChannel = computed(() => readMapConfig().channel === 'local')
const channelCode = computed(() => channelReason(staticChannel.value ? 'local' : 'proxy'))

function choose(next: Locale): void {
  setLocale(next)
}

function saveKeys(): void {
  saveAmapKeys(keysForm.value)
  keysForm.value = { ...loadAmapKeys() }
  /* 五槽按“已配置/未配置”重算，灯即时反映；地图实例仍按加载时 Key 建图，需刷新。 */
  resetCapabilities()
}

function clearKeys(): void {
  clearAmapKeys()
  keysForm.value = { jsapiKey: '', securityJsCode: '', webServiceKey: '' }
  resetCapabilities()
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
        <div class="keys-actions">
          <button type="button" class="done" @click="saveKeys">{{ t('settings.keysSave') }}</button>
          <button type="button" class="ghost" @click="clearKeys">{{ t('settings.keysClear') }}</button>
          <span class="keys-state" :class="keysState.complete ? 'ok' : 'warn'">
            {{ keysState.complete ? t('settings.keysComplete') : t('settings.keysIncomplete') }}
          </span>
        </div>
        <p class="note">{{ t('settings.keysRefreshHint') }}</p>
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
