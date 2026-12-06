import { createRouter, createWebHashHistory } from 'vue-router'
import TaskListView from '@/views/TaskListView.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'
import ReportView from '@/views/ReportView.vue'

/* 单入口（2026-12-06）：/ 直接落任务列表；/tasks 只做旧书签兼容。
   演示模式是独立 HTML（/demo），不注册为路由，避免两套路由混跑。 */
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'tasks', component: TaskListView },
    { path: '/tasks', redirect: '/' },
    { path: '/workbench/:id', name: 'workbench', component: WorkbenchView, props: true },
    { path: '/report/:id', name: 'report', component: ReportView, props: true },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

export default router
