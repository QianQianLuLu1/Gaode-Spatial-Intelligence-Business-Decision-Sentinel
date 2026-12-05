<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useTaskStore } from '@/stores/task'
import { evaluateSite } from '@/domain/site/evaluate-site'
import { CATEGORY_LABEL, TASK_STATUS_LABEL, TASK_TYPE_LABEL } from '@/domain/site/constants'
import TaskForm from '@/components/TaskForm.vue'

const store = useTaskStore()
const router = useRouter()
const formVisible = ref(false)

store.load()

interface Summary {
  go: number
  supplement: number
  drop: number
}

function summaryOf(taskId: string): Summary {
  const task = store.tasks.find((item) => item.id === taskId)
  if (!task) return { go: 0, supplement: 0, drop: 0 }
  const now = new Date()
  const evaluations = task.candidates.map((candidate) => evaluateSite(candidate, now))
  return {
    go: evaluations.filter((ev) => ev.verdict === 'go').length,
    supplement: evaluations.filter((ev) => ev.verdict === 'supplement').length,
    drop: evaluations.filter((ev) => ev.verdict === 'drop').length,
  }
}

const rows = computed(() =>
  store.tasks.map((task) => ({
    ...task,
    summary: summaryOf(task.id),
  })),
)

function openTask(id: string) {
  store.selectTask(id)
  router.push(`/workbench/${id}`)
}

function created(id: string) {
  router.push(`/workbench/${id}`)
}

function reset() {
  store.resetAll()
}
</script>

<template>
  <main class="page">
    <div class="page-head">
      <div>
        <h2>选址任务</h2>
        <p>长沙 · 咖啡/茶饮 · 1–3 个候选点 · 结论可复核</p>
      </div>
      <div class="actions">
        <el-button @click="reset">恢复示例</el-button>
        <el-button type="primary" @click="formVisible = true">新建任务</el-button>
      </div>
    </div>

    <el-alert
      v-if="store.dataMode === 'demo'"
      type="warning"
      show-icon
      :closable="false"
      title="当前为演示数据模式"
      description="不会发起任何高德/气候网络请求；所有证据标记为 frozen-sample，不能用于付费交付。"
      class="banner"
    />

    <section class="task-list">
      <button v-for="task in rows" :key="task.id" class="task-card" type="button" @click="openTask(task.id)">
        <div class="task-main">
          <div class="task-title">
            <h3>{{ task.name }}</h3>
            <span class="tag tag-neutral">{{ TASK_STATUS_LABEL[task.status] }}</span>
            <span class="tag tag-neutral">{{ TASK_TYPE_LABEL[task.taskType] }}</span>
          </div>
          <p class="muted">
            {{ CATEGORY_LABEL[task.category] }} · {{ task.brand || '未填品牌' }} ·
            {{ task.candidates.length }} 个候选 · {{ new Date(task.createdAt).toLocaleDateString('zh-CN') }}
          </p>
        </div>
        <div class="task-sum">
          <span class="tag tag-go">可谈 {{ task.summary.go }}</span>
          <span class="tag tag-warn">补证 {{ task.summary.supplement }}</span>
          <span class="tag tag-drop">放弃 {{ task.summary.drop }}</span>
        </div>
        <div class="task-arrow">→</div>
      </button>
    </section>

    <TaskForm v-model="formVisible" @created="created" />
  </main>
</template>

<style scoped>
.actions {
  display: flex;
  gap: 8px;
}

.banner {
  margin-bottom: 14px;
}

.task-list {
  display: grid;
  gap: 10px;
}

.task-card {
  display: grid;
  grid-template-columns: 1fr auto 24px;
  gap: 16px;
  align-items: center;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--card);
  cursor: pointer;
  text-align: left;
  transition: border-color 0.15s, transform 0.15s;
}

.task-card:hover {
  border-color: #b9c8bd;
  transform: translateY(-1px);
}

.task-title {
  display: flex;
  align-items: center;
  gap: 10px;
}

.task-title h3 {
  font-size: 16px;
  letter-spacing: -0.01em;
}

.task-main p {
  margin-top: 4px;
  font-size: 12px;
}

.task-sum {
  display: flex;
  gap: 6px;
}

.task-arrow {
  color: var(--muted);
  font-size: 18px;
}
</style>
