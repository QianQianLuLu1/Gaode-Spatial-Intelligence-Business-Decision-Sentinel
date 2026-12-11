<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import CapabilityLamp from '@/components/CapabilityLamp.vue'
import { useLocale } from '@/i18n/useLocale'
import { useTaskStore } from '@/stores/task'

/**
 * 工作台专属控件：任务导航、数据源切换、能力健康灯与演示数据条纹。
 *
 * 这些控件原先挂在顶栏里，导致「切数据源」会在顶栏内多出一枚徽标、
 * 「切到演示数据」会在顶栏下方多出一行条纹——顶部形态因此出现第二种样子。
 * 现在它们整体搬进页面内容区（普通流、不吸顶），顶栏只保留跨模式都成立的四项。
 */
const store = useTaskStore()
const route = useRoute()
const { t } = useLocale()
const inWorkbench = computed(() => String(route.name || '').startsWith('workbench') || route.name === 'report')
</script>

<template>
  <div class="work-controls no-print">
    <nav>
      <router-link to="/" :class="{ active: !inWorkbench }">{{ t('app.tasks') }}</router-link>
    </nav>

    <div class="mode">
      <el-radio-group v-model="store.dataSourceMode" size="small">
        <el-radio-button value="live">{{ t('app.live') }}</el-radio-button>
        <el-radio-button value="demo">{{ t('app.demoData') }}</el-radio-button>
      </el-radio-group>
      <span v-if="store.dataSourceMode === 'demo'" class="demo-badge">{{ t('app.demoBadge') }}</span>
    </div>

    <CapabilityLamp />

    <div v-if="store.dataSourceMode === 'demo'" class="demo-stripe" role="status">
      {{ t('app.demoStripe') }}
    </div>
  </div>
</template>

<style scoped>
.work-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 24px;
  max-width: 1320px;
  margin: 0 auto;
  padding: 12px 28px 0;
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

.demo-badge {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--warn-soft);
  color: var(--warn);
  font-size: var(--text-meta);
  border: 1px solid var(--color-accent-line);
}

/* 演示数据条纹：整行独占，落在内容区而不是顶栏下方。 */
.demo-stripe {
  flex: 1 0 100%;
  padding: 4px 12px;
  background: repeating-linear-gradient(135deg, var(--color-accent-bg) 0 10px, var(--color-accent-bg-soft) 10px 20px);
  border: 1px solid var(--color-accent-line);
  border-radius: var(--radius);
  color: var(--warn);
  font-size: var(--text-meta);
  letter-spacing: 0.04em;
  text-align: center;
}
</style>
