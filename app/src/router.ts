import { createRouter, createWebHashHistory } from 'vue-router'
import TaskListView from '@/views/TaskListView.vue'

/* 统一入口（2026-12-09）：/ 直接落任务列表；/tasks 只做旧书签兼容。
   演示模式是同一入口的 ?mode=demo（见 App.vue），不注册为路由，避免两套路由混跑。

   工作台与报告按路由懒加载：它们连同地图、LOCA、图表与证据抽屉都不该压进首屏入口块，
   任务列表才是落地页。 */
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'tasks', component: TaskListView },
    { path: '/tasks', redirect: '/' },
    { path: '/workbench/:id', name: 'workbench', component: () => import('@/views/WorkbenchView.vue'), props: true },
    /* 报告已并入工作台面板（GC-4 panel=report）；旧书签与转发链接仍要落到同一份内容。 */
    {
      path: '/report/:id',
      name: 'report',
      redirect: (to) => ({
        path: `/workbench/${to.params.id}`,
        query: { ...to.query, panel: 'report' },
        hash: to.hash,
      }),
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

export default router
