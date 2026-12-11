<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref } from 'vue'
import ModeSwitch from '@/components/ModeSwitch.vue'
import SettingsDialog from '@/components/SettingsDialog.vue'
import { useLocale } from '@/i18n/useLocale'
import { pop, useStackDepth, useViewState } from '@/composables/viewMachine'
import { isOfflineProtocol } from '@/demo/offline'

/**
 * 顶部常驻任务栏 —— 全应用唯一的一套顶栏实现。
 *
 * 形态恒定：位置（sticky 顶栏）、尺寸（固定 56px 单行）、元素集与顺序
 * （品牌 → 返回 → 模式切换 → 设置）都不随模式、相机态、数据源或视口宽度变化。
 * 这里**没有** compact / 展开 / 收起分支，也不读 `viewMachine.camera`——
 * 顶栏不参与任何让位逻辑，场景切换与按钮交互都渲染同一份 DOM。
 *
 * 两种模式共用本组件：`AppShell`（工作台）与 `DemoApp`（演示，含离线单文件入口），
 * 因此这里不得依赖 vue-router（离线入口不注册路由），也不得使用 Element Plus 组件
 * （两种模式可用的 `el-config-provider` 不一致）。
 */
const { t } = useLocale()
const machine = useViewState()
const depth = useStackDepth()
const settings = ref<InstanceType<typeof SettingsDialog> | null>(null)

/* 状态语义只影响按钮可用性，不改变位置与尺寸：返回按钮置灰是唯一允许的差异。 */
const canPop = computed(() => depth.value > 0 || machine.value.panel !== null)

/* 离线单文件包不含工作台：模式药丸恒定渲染但禁用，切过去只会白屏。 */
const offline = isOfflineProtocol(typeof location === 'undefined' ? undefined : location.protocol)

/* 子视图（工作台的 S1 横幅）请求打开设置：设置对话框由本组件持有，
   用 DOM 事件接收而不是把 ref 穿进 router-view。 */
function onOpenSettingsRequest(): void {
  settings.value?.open()
}

function attach(): void {
  window.addEventListener('sentinel:open-settings', onOpenSettingsRequest)
}

function detach(): void {
  window.removeEventListener('sentinel:open-settings', onOpenSettingsRequest)
}

onMounted(attach)

/* App.vue 用 KeepAlive 缓存两种模式：切走只触发 onDeactivated，不会卸载。
   监听器必须自己摘掉，否则演示模式下点「去设置」会打开一个不可见的对话框。 */
onActivated(attach)
onDeactivated(detach)
onBeforeUnmount(detach)
</script>

<template>
  <header class="topbar no-print">
    <div class="brand">
      <span class="mark">Q</span>
      <div class="brand-text">
        <strong>{{ t('app.title') }}</strong>
        <small>{{ t('app.subtitle') }}</small>
      </div>
    </div>

    <button
      type="button"
      class="hud-back"
      :disabled="!canPop"
      :title="t('hud.backHint')"
      @click="pop()"
    >
      {{ t('hud.back') }}
    </button>

    <div class="topbar-tools">
      <ModeSwitch :disabled="offline" />

      <button
        type="button"
        class="settings-btn"
        :aria-label="t('settings.open')"
        :title="t('settings.open')"
        @click="settings?.open()"
      >
        {{ t('app.settings') }}
      </button>
    </div>

    <SettingsDialog ref="settings" />
  </header>
</template>

<style scoped>
/* 唯一形态：固定高度、固定单行。窄屏不换行，由顶栏自身横向滚动吸收，
   绝不撑出文档横向滚动，也绝不因为视口变化改成第二种布局。 */
.topbar {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 24px;
  height: 56px;
  padding: 0 28px;
  overflow-x: auto;
  background: rgba(255, 255, 255, 0.92);
  border-bottom: 1px solid var(--line);
  backdrop-filter: blur(12px);
}

.brand {
  display: flex;
  flex: 0 1 auto;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.brand-text {
  min-width: 0;
}

.mark {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: var(--accent);
  color: var(--color-card);
  font-weight: 700;
}

.brand strong,
.brand small {
  display: block;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.brand strong {
  font-size: 15px;
  line-height: 1.2;
}

.brand small {
  color: var(--muted);
  font-size: var(--text-meta);
}

.hud-back {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  padding: 5px 12px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--card);
  color: var(--ink);
  font-size: 12px;
  line-height: 1.5;
  cursor: pointer;
}

.hud-back:disabled {
  color: var(--muted);
  cursor: default;
}

.topbar-tools {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 24px;
  margin-left: auto;
}

.settings-btn {
  display: inline-flex;
  align-items: center;
  padding: 5px 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--card);
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
  cursor: pointer;
}

.settings-btn:hover {
  color: var(--ink);
  border-color: var(--color-muted-line);
  background: var(--accent-soft);
}
</style>
