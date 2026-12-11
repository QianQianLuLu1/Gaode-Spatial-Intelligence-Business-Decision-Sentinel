<script setup lang="ts">
import { computed, onMounted } from 'vue'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import en from 'element-plus/es/locale/lang/en'
import TopBar from '@/components/TopBar.vue'
import WorkControls from '@/components/WorkControls.vue'
import StatusBar from '@/components/StatusBar.vue'
import { useLocale } from '@/i18n/useLocale'
import { recordFirstInteractive } from '@/telemetry'

/**
 * 工作台外壳：顶栏（`TopBar`，全应用唯一形态）+ 内容区 + 底部状态条。
 *
 * 顶栏与设置对话框都由 `TopBar` 持有；这里不再有任何顶栏分支，
 * 也不读 `viewMachine.camera`——3d / god 不再让顶栏变形或让位。
 */
const { locale } = useLocale()
const elLocale = computed(() => (locale.value === 'en' ? en : zhCn))

/* S0 基线：首屏可交互时间。顶栏与模式切换已挂载即视为「首屏任务卡可点」，
   不等地图 complete——地图是懒加载的，等它会把「可交互」量成「地图就绪」，
   两者相差一个异步 chunk 的时间。同一入口只记一次（telemetry 内部去重）。 */
onMounted(() => {
  recordFirstInteractive('work')
})
</script>

<template>
  <el-config-provider :locale="elLocale">
    <div class="shell">
      <TopBar />
      <WorkControls />
      <router-view />
      <StatusBar />
    </div>
  </el-config-provider>
</template>
