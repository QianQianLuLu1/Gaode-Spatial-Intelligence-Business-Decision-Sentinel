import { createRouter, createWebHashHistory } from 'vue-router'
import TaskListView from '@/views/TaskListView.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'
import ReportView from '@/views/ReportView.vue'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/tasks' },
    { path: '/tasks', name: 'tasks', component: TaskListView },
    { path: '/workbench/:id', name: 'workbench', component: WorkbenchView, props: true },
    { path: '/report/:id', name: 'report', component: ReportView, props: true },
    { path: '/:pathMatch(.*)*', redirect: '/tasks' },
  ],
})

export default router
