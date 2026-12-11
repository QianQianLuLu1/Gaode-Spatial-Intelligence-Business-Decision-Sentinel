<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useTaskStore } from '@/stores/task'
import { evaluateTask } from '@/domain/site/task-clock'
import { categoryLabel, pick, taskStatusLabel, taskTypeLabel } from '@/domain/site/labels'
import { useLocale } from '@/i18n/useLocale'
import TaskForm from '@/components/TaskForm.vue'

const store = useTaskStore()
const router = useRouter()
const { locale, t } = useLocale()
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
  const evaluations = Object.values(evaluateTask(task))
  return {
    go: evaluations.filter((ev) => ev.verdict === 'go').length,
    supplement: evaluations.filter((ev) => ev.verdict === 'supplement').length,
    drop: evaluations.filter((ev) => ev.verdict === 'drop').length,
  }
}

const rows = computed(() =>
  store.tasks.map((task) => ({
    ...task,
    displayName: pick(task.name, task.nameEn, locale.value),
    summary: summaryOf(task.id),
  })),
)

function dateText(value: string): string {
  return new Date(value).toLocaleDateString(locale.value === 'en' ? 'en-US' : 'zh-CN')
}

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
        <h2>{{ t('taskList.title') }}</h2>
        <p>{{ t('taskList.subtitle') }}</p>
      </div>
      <div class="actions">
        <el-button @click="reset">{{ t('taskList.restore') }}</el-button>
        <el-button type="primary" @click="formVisible = true">{{ t('taskList.create') }}</el-button>
      </div>
    </div>

    <el-alert
      v-if="store.dataSourceMode === 'demo'"
      type="warning"
      show-icon
      :closable="false"
      :title="t('taskList.demoTitle')"
      :description="t('taskList.demoDescription')"
      class="banner"
    />

    <section class="task-list">
      <button v-for="task in rows" :key="task.id" class="task-card" type="button" @click="openTask(task.id)">
        <div class="task-main">
          <div class="task-title">
            <h3>{{ task.displayName }}</h3>
            <span class="tag tag-neutral">{{ taskStatusLabel(task.status, locale) }}</span>
            <span class="tag tag-neutral">{{ taskTypeLabel(task.taskType, locale) }}</span>
          </div>
          <p class="muted">
            {{ categoryLabel(task.category, locale) }} · {{ task.brand || t('taskList.brandEmpty') }} ·
            {{ t('taskList.candidates', { count: task.candidates.length }) }} · {{ dateText(task.createdAt) }}
          </p>
        </div>
        <div class="task-sum">
          <span class="tag tag-go">{{ t('taskList.go', { count: task.summary.go }) }}</span>
          <span class="tag tag-warn">{{ t('taskList.supplement', { count: task.summary.supplement }) }}</span>
          <span class="tag tag-drop">{{ t('taskList.drop', { count: task.summary.drop }) }}</span>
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
  border-color: var(--color-muted-line);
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

@media (max-width: 760px) {
  .page-head {
    align-items: flex-start;
    flex-direction: column;
    gap: 12px;
  }

  .actions {
    flex-wrap: wrap;
  }

  .task-card {
    grid-template-columns: 1fr;
    gap: 10px;
  }

  .task-title {
    flex-wrap: wrap;
  }

  .task-title h3 {
    flex-basis: 100%;
  }

  .task-sum {
    flex-wrap: wrap;
  }

  .task-arrow {
    display: none;
  }
}
</style>
