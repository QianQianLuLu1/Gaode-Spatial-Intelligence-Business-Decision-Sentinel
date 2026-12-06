<script setup lang="ts">
import { computed, ref } from 'vue'
import { useLocale } from '@/i18n/useLocale'
import type { Locale } from '@/i18n'
import { clearAmapKeys, keysStatus, loadAmapKeys, saveAmapKeys, type AmapKeys } from '@/services/keys'

const dialog = ref<HTMLDialogElement | null>(null)
const { locale, setLocale, t } = useLocale()

/* ── 高德密钥：本机 localStorage，保存后提示刷新以重建地图实例 ── */
const keysForm = ref<AmapKeys>({ ...loadAmapKeys() })
const keysState = computed(() => keysStatus(keysForm.value))

function choose(next: Locale): void {
  setLocale(next)
}

function saveKeys(): void {
  saveAmapKeys(keysForm.value)
  keysForm.value = { ...loadAmapKeys() }
}

function clearKeys(): void {
  clearAmapKeys()
  keysForm.value = { jsapiKey: '', securityJsCode: '', webServiceKey: '' }
}

function open(): void {
  keysForm.value = { ...loadAmapKeys() }
  if (dialog.value && !dialog.value.open) dialog.value.showModal()
}

function close(): void {
  dialog.value?.close()
}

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
        <legend>{{ t('settings.keysTitle') }}</legend>
        <label class="key-field">
          <span class="key-label">{{ t('settings.jsapiKey') }}</span>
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
          <span class="key-label">{{ t('settings.securityJsCode') }}</span>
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
          <span class="key-label">{{ t('settings.webServiceKey') }}</span>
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
      </fieldset>

      <p class="note">{{ t('settings.note') }}</p>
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
  background: #fff;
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
  background: #fff;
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
  align-items: center;
  gap: 8px;
  margin-top: 2px;
}

.keys-state {
  font-size: 11px;
}

.keys-state.ok {
  color: #2f7a3d;
}

.keys-state.warn {
  color: #a05a1f;
}

.ghost {
  padding: 7px 12px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: #fff;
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
  font-size: 11px;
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
  color: #fff;
  font-size: 12px;
  cursor: pointer;
}
</style>
