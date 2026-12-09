<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import AppShell from '@/components/AppShell.vue'
import { useAppMode } from '@/composables/useAppMode'

/* 演示模式按需加载：三维地球与演示样式都不进首屏，工作台冷启动不受影响。 */
const DemoMode = defineAsyncComponent(() => import('@/demo/lazy'))

const { mode } = useAppMode()
</script>

<template>
  <!-- 两个模式同页共存：KeepAlive 只停用不卸载，切回时已选点位、分镜进度与地图实例都还在。 -->
  <KeepAlive>
    <AppShell v-if="mode === 'work'" />
    <DemoMode v-else />
  </KeepAlive>
</template>
