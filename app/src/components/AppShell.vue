<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { Setting } from '@element-plus/icons-vue'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import en from 'element-plus/es/locale/lang/en'
import SettingsDialog from '@/components/SettingsDialog.vue'
import CapabilityLamp from '@/components/CapabilityLamp.vue'
import ModeSwitch from '@/components/ModeSwitch.vue'
import StatusBar from '@/components/StatusBar.vue'
import { useLocale } from '@/i18n/useLocale'
import { useTaskStore } from '@/stores/task'
import { pop, useStackDepth, useViewState } from '@/composables/viewMachine'

const store = useTaskStore()
const route = useRoute()
const { locale, t } = useLocale()
const settings = ref<InstanceType<typeof SettingsDialog> | null>(null)
const elLocale = computed(() => (locale.value === 'en' ? en : zhCn))
const inWorkbench = computed(() => String(route.name || '').startsWith('workbench') || route.name === 'report')
/* 精简态（GC-6 + T-P0-04 动作②）：3d 与 god 都让顶栏降为半透明，只留返回。 */
const machine = useViewState()
const depth = useStackDepth()
const compact = computed(() => machine.value.camera !== '2d')
const canPop = computed(() => depth.value > 0 || machine.value.panel !== null)
</script>

<template>
  <el-config-provider :locale="elLocale">
    <div class="shell">
      <header class="topbar no-print" :class="{ 'is-compact': compact }">
        <div class="brand">
          <span class="mark">Q</span>
          <div>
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

        <nav>
          <router-link to="/" :class="{ active: !inWorkbench }">{{ t('app.tasks') }}</router-link>
        </nav>

        <!-- 精简态下整组隐藏（visibility + inert），DOM 保留不卸载。 -->
        <div class="hud-extra" :inert="compact || undefined">
          <div class="mode">
            <el-radio-group v-model="store.dataSourceMode" size="small">
              <el-radio-button value="live">{{ t('app.live') }}</el-radio-button>
              <el-radio-button value="demo">{{ t('app.demoData') }}</el-radio-button>
            </el-radio-group>
            <span v-if="store.dataSourceMode === 'demo'" class="demo-badge">{{ t('app.demoBadge') }}</span>
          </div>

          <ModeSwitch />

          <CapabilityLamp />

          <button
            type="button"
            class="settings-btn"
            :aria-label="t('settings.open')"
            :title="t('settings.open')"
            @click="settings?.open()"
          >
            <el-icon aria-hidden="true"><Setting /></el-icon>
            <span>{{ t('app.settings') }}</span>
          </button>
        </div>
      </header>

      <div v-if="store.dataSourceMode === 'demo'" class="demo-stripe no-print" role="status">
        {{ t('app.demoStripe') }}
      </div>

      <router-view />
      <StatusBar />
      <SettingsDialog ref="settings" />
    </div>
  </el-config-provider>
</template>

<style scoped>
.topbar {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 24px;
  padding: 12px 28px;
  background: rgba(255, 255, 255, 0.92);
  border-bottom: 1px solid var(--line);
  backdrop-filter: blur(12px);
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
}

.mark {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: var(--accent);
  color: var(--color-card);
  font-weight: 700;
}

.brand strong {
  display: block;
  font-size: 15px;
  line-height: 1.2;
}

.brand small {
  display: block;
  color: var(--muted);
  font-size: var(--text-meta);
}

nav {
  display: flex;
  gap: 16px;
  font-size: 14px;
}

nav a {
  padding: 4px 2px;
  color: var(--muted);
  border-bottom: 2px solid transparent;
}

nav a.active {
  color: var(--ink);
  border-color: var(--accent);
}

.mode {
  display: flex;
  align-items: center;
  gap: 8px;
}

/* 精简态：整组隐藏而不是卸载（GC-6），顶栏降为半透明只留品牌与返回。 */
.hud-extra {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 24px;
}

.topbar.is-compact {
  min-height: 56px;
  opacity: 0.72;
}

.topbar.is-compact > nav,
.topbar.is-compact > .hud-extra {
  visibility: hidden;
}

.hud-back {
  display: inline-flex;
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

.demo-badge {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--warn-soft);
  color: var(--warn);
  font-size: var(--text-meta);
  border: 1px solid var(--color-accent-line);
}

.settings-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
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

.demo-stripe {
  padding: 4px 28px;
  background: repeating-linear-gradient(135deg, var(--color-accent-bg) 0 10px, var(--color-accent-bg-soft) 10px 20px);
  border-bottom: 1px solid var(--color-accent-line);
  color: var(--warn);
  font-size: var(--text-meta);
  letter-spacing: 0.04em;
  text-align: center;
}

/* 390 宽下顶栏允许换行，避免品牌被挤成竖排并撑出整页横向滚动 */
@media (max-width: 760px) {
  .topbar {
    flex-wrap: wrap;
    gap: 8px 12px;
    padding: 10px 14px;
  }

  .brand strong {
    white-space: nowrap;
  }

  nav {
    order: 3;
    width: 100%;
    gap: 12px;
  }

  .hud-extra {
    flex-wrap: wrap;
    gap: 6px 12px;
  }

  .mode {
    gap: 6px;
  }

  .settings-btn span:last-child {
    display: none;
  }
}
</style>
