<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { useTaskStore } from '@/stores/task'

const store = useTaskStore()
const route = useRoute()
const inWorkbench = computed(() => String(route.name || '').startsWith('workbench') || route.name === 'report')
</script>

<template>
  <el-config-provider :locale="zhCn">
    <div class="shell">
      <header class="topbar no-print">
        <div class="brand">
          <span class="mark">Q</span>
          <div>
            <strong>选址工作台</strong>
            <small>城市气候风险哨兵 · MVP</small>
          </div>
        </div>

        <nav>
          <router-link to="/" :class="{ active: !inWorkbench }">任务</router-link>
        </nav>

        <div class="mode">
          <el-radio-group v-model="store.dataMode" size="small">
            <el-radio-button value="live">实时采集</el-radio-button>
            <el-radio-button value="demo">演示数据</el-radio-button>
          </el-radio-group>
          <span v-if="store.dataMode === 'demo'" class="demo-badge">演示</span>
        </div>

        <div class="mode-switch" role="group" aria-label="模式切换">
          <span class="mode-pill active" aria-current="page">工作</span>
          <a
            class="mode-pill"
            href="/demo"
            target="_blank"
            rel="noopener"
            title="在新标签页打开演示模式"
          >演示</a>
        </div>
      </header>

      <router-view />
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
  color: #fff;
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
  font-size: 11px;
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
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
}

.demo-badge {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--warn-soft);
  color: var(--warn);
  font-size: 11px;
  border: 1px solid #eedaae;
}

.mode-switch {
  display: flex;
  padding: 2px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--card);
}

.mode-pill {
  padding: 3px 12px;
  border-radius: 999px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
  transition: background 0.15s, color 0.15s;
}

.mode-pill.active {
  background: var(--accent);
  color: #fff;
  font-weight: 600;
}

a.mode-pill:hover {
  color: var(--ink);
  background: var(--accent-soft);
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

  .mode {
    gap: 6px;
  }
}
</style>
