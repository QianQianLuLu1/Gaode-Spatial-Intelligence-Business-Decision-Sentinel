<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useTaskStore } from '@/stores/task'
import { CATEGORY_LABEL, SITE_BUDGET, STATUS_LABEL, TASK_STATUS_LABEL, TASK_TYPE_LABEL } from '@/domain/site/constants'
import type { StepId } from '@/domain/site/types'
import StepRail from '@/components/StepRail.vue'
import VerdictCard from '@/components/VerdictCard.vue'
import EvidenceDrawer from '@/components/EvidenceDrawer.vue'
import MapPanel from '@/components/MapPanel.vue'
import BudgetBar from '@/components/BudgetBar.vue'

const props = defineProps<{ id: string }>()
const store = useTaskStore()
const router = useRouter()

store.load()
store.selectTask(props.id)
if (store.currentTaskId !== props.id) store.currentTaskId = props.id

const task = computed(() => store.currentTask)
const activeId = ref('')
const selectedStepId = ref<StepId | null>(null)
const drawerOpen = ref(false)
const collecting = ref(false)
const lastCalls = ref(0)
const costVisible = ref(false)
const costForm = reactive({ rent: '', area: '', leaseYears: '' })

watch(
  task,
  (value) => {
    if (value && (!activeId.value || !value.candidates.some((item) => item.id === activeId.value))) {
      activeId.value = value.candidates[0]?.id ?? ''
      selectedStepId.value = value.candidates[0]?.steps[0]?.id ?? null
    }
  },
  { immediate: true },
)

const activeCandidate = computed(() => task.value?.candidates.find((item) => item.id === activeId.value) ?? null)
const evaluation = computed(() => (activeId.value ? store.evaluations[activeId.value] : null))
const selectedStep = computed(
  () => activeCandidate.value?.steps.find((step) => step.id === selectedStepId.value) ?? null,
)
const verdicts = computed(() =>
  Object.fromEntries(
    Object.entries(store.evaluations).map(([id, ev]) => [id, ev.verdict]),
  ),
)
const batchTone = computed(() => {
  const kind = store.batch.kind
  if (kind === 'portfolio') return 'go'
  if (kind === 'batch_invalid') return 'drop'
  return 'warn'
})
const statusTone = computed(() => {
  if (!task.value) return 'tag-neutral'
  if (task.value.status === 'decided') return 'tag-go'
  if (task.value.status === 'ready') return 'tag-warn'
  return 'tag-neutral'
})

function selectCandidate(id: string) {
  activeId.value = id
  selectedStepId.value = task.value?.candidates.find((item) => item.id === id)?.steps[0]?.id ?? null
}

function openEvidence() {
  if (selectedStep.value) drawerOpen.value = true
}

async function runCollect() {
  if (!task.value || !activeCandidate.value) return
  if (store.dataMode === 'demo') {
    ElMessage.warning('演示模式不发起网络请求；请切换到「实时采集」。')
    return
  }
  collecting.value = true
  try {
    const result = await store.collect(task.value.id, activeCandidate.value.id)
    lastCalls.value = result.calls
    const gaps = result.steps.filter((step) => step.status === 'unknown').map((step) => step.label)
    if (result.notes.length > 0 || result.budgetExceeded || gaps.length > 0) {
      const detail = result.notes.join('；') || `待补证：${gaps.join('、')}`
      ElMessage.warning(`采集完成：${result.calls} 次调用；${detail}`)
    } else {
      ElMessage.success(`采集完成：${result.calls} 次调用`)
    }
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '采集失败')
  } finally {
    collecting.value = false
  }
}

function openCost() {
  if (!activeCandidate.value) return
  costForm.rent = activeCandidate.value.rent === null ? '' : String(activeCandidate.value.rent)
  costForm.area = activeCandidate.value.area === null ? '' : String(activeCandidate.value.area)
  costForm.leaseYears =
    activeCandidate.value.leaseYears === null ? '' : String(activeCandidate.value.leaseYears)
  costVisible.value = true
}

function saveCost() {
  if (!task.value || !activeCandidate.value) return
  const num = (value: string) => (value.trim() === '' ? null : Number(value))
  try {
    store.updateCandidateCost(task.value.id, activeCandidate.value.id, {
      rent: num(costForm.rent),
      area: num(costForm.area),
      leaseYears: num(costForm.leaseYears),
    })
    costVisible.value = false
    ElMessage.success('成本已更新')
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '成本校验失败')
  }
}

function markDecided() {
  if (!task.value) return
  try {
    store.markDecided(task.value.id)
    ElMessage.success('结论已确认，任务进入「已决策」')
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '状态流转失败')
  }
}

function archive() {
  if (!task.value) return
  try {
    store.archiveTask(task.value.id)
    ElMessage.success('任务已归档')
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '状态流转失败')
  }
}
</script>

<template>
  <main v-if="task" class="page workbench">
    <div class="crumb no-print">
      <router-link to="/tasks">← 任务列表</router-link>
      <span>/</span>
      <span>{{ task.name }}</span>
    </div>

    <div class="page-head">
      <div>
        <h2>
          {{ task.name }}
          <span class="tag" :class="statusTone">{{ TASK_STATUS_LABEL[task.status] }}</span>
        </h2>
        <p>
          {{ CATEGORY_LABEL[task.category] }} · {{ TASK_TYPE_LABEL[task.taskType] }} ·
          {{ task.candidates.length }} 个候选
          <span v-if="store.dataMode === 'demo'" class="tag tag-warn">演示数据</span>
          <span v-if="task.asOf" class="tag tag-warn">冻结样例 · 截至 {{ task.asOf.slice(5, 10) }}</span>
        </p>
      </div>
      <div class="head-actions">
        <BudgetBar :calls="lastCalls" :budget="SITE_BUDGET" />
        <el-button
          v-if="task.status === 'ready'"
          type="success"
          @click="markDecided"
        >
          确认结论
        </el-button>
        <el-button v-if="task.status === 'decided'" @click="archive">归档</el-button>
        <el-button :loading="collecting" :disabled="task.status === 'archived'" @click="runCollect">
          采集当前候选
        </el-button>
        <el-button type="primary" @click="router.push(`/report/${task.id}`)">生成报告</el-button>
      </div>
    </div>

    <section class="batch" :class="`batch-${batchTone}`">
      <div>
        <span class="tag" :class="batchTone === 'go' ? 'tag-go' : batchTone === 'drop' ? 'tag-drop' : 'tag-warn'">
          批次
        </span>
        <strong>{{ store.batch.headline }}</strong>
      </div>
      <p>{{ store.batch.detail }}</p>
      <ul v-if="store.batch.ranked">
        <li v-for="item in store.batch.ranked" :key="item.id">{{ item.name }} · {{ item.score }}</li>
      </ul>
    </section>

    <div class="candidate-tabs">
      <button
        v-for="candidate in task.candidates"
        :key="candidate.id"
        type="button"
        class="candidate-tab"
        :class="{ active: candidate.id === activeId }"
        @click="selectCandidate(candidate.id)"
      >
        <span>{{ candidate.name }}</span>
        <span
          class="tag"
          :class="
            verdicts[candidate.id] === 'go'
              ? 'tag-go'
              : verdicts[candidate.id] === 'drop'
                ? 'tag-drop'
                : 'tag-warn'
          "
        >
          {{ verdicts[candidate.id] === 'go' ? '可谈' : verdicts[candidate.id] === 'drop' ? '放弃' : '补证' }}
        </span>
      </button>
    </div>

    <div v-if="activeCandidate && evaluation" class="work-grid">
      <aside class="rail-col card">
        <h4>步骤轨</h4>
        <StepRail :steps="activeCandidate.steps" :selected="selectedStepId" @select="selectedStepId = $event" />
        <div class="cost-box">
          <button type="button" class="cost-head" @click="openCost">
            <span>成本</span>
            <span class="hint">编辑</span>
          </button>
          <p class="mono">
            租金 {{ activeCandidate.rent ?? '—' }} · 面积 {{ activeCandidate.area ?? '—' }} · 租期
            {{ activeCandidate.leaseYears ?? '—' }}
          </p>
        </div>
      </aside>

      <section class="main-col">
        <VerdictCard :candidate="activeCandidate" :evaluation="evaluation" />

        <article v-if="selectedStep" class="step-card card">
          <header>
            <h4>{{ selectedStep.label }} · {{ STATUS_LABEL[selectedStep.status] }}</h4>
            <el-button size="small" :disabled="selectedStep.evidence.length === 0" @click="openEvidence">
              查看证据（{{ selectedStep.evidence.length }}）
            </el-button>
          </header>
          <p>{{ selectedStep.summary }}</p>
          <p v-if="selectedStep.blocker" class="blocker">阻断：{{ selectedStep.blocker }}</p>
        </article>

        <article class="notes card">
          <h4>采集说明</h4>
          <p class="hint">
            单点预算 {{ SITE_BUDGET }} 次（当前批次 {{ task.candidates.length }} 点，合计上限 {{ task.candidates.length * SITE_BUDGET }} 次）；失败项转为「补证」，不写 0、不写空数组。
          </p>
        </article>
      </section>

      <section class="map-col">
        <MapPanel compact :candidates="task.candidates" :selected-id="activeId" :verdicts="verdicts" />
      </section>
    </div>

    <EvidenceDrawer v-model="drawerOpen" :candidate="activeCandidate" :step="selectedStep" />

    <el-dialog v-model="costVisible" title="编辑成本" width="420px">
      <div class="cost-form">
        <label>租金（元/月，0–200,000）<el-input v-model="costForm.rent" /></label>
        <label>面积（㎡，10–2,000）<el-input v-model="costForm.area" /></label>
        <label>租期（年，1–10）<el-input v-model="costForm.leaseYears" /></label>
      </div>
      <template #footer>
        <el-button @click="costVisible = false">取消</el-button>
        <el-button type="primary" @click="saveCost">保存</el-button>
      </template>
    </el-dialog>
  </main>

  <main v-else class="page">
    <p>任务不存在。 <router-link to="/tasks">返回列表</router-link></p>
  </main>
</template>

<style scoped>
.workbench {
  padding-top: 16px;
}

.crumb {
  display: flex;
  gap: 8px;
  font-size: 12px;
  color: var(--muted);
  margin-bottom: 10px;
}

.head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.batch {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 12px 14px;
  margin-bottom: 14px;
  background: #fff;
}

.batch-go {
  border-left: 4px solid var(--accent);
}

.batch-warn {
  border-left: 4px solid var(--warn);
}

.batch-drop {
  border-left: 4px solid var(--danger);
}

.batch > div {
  display: flex;
  align-items: center;
  gap: 8px;
}

.batch p {
  font-size: 12px;
  color: var(--muted);
  margin-top: 4px;
}

.batch ul {
  margin: 6px 0 0;
  padding-left: 18px;
  font-size: 12px;
}

.candidate-tabs {
  display: flex;
  gap: 6px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}

.candidate-tab {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #fff;
  cursor: pointer;
}

.candidate-tab.active {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
}

.work-grid {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr) 420px;
  gap: 14px;
  align-items: start;
}

.rail-col h4,
.step-card h4,
.notes h4 {
  font-size: 13px;
  margin-bottom: 8px;
}

.main-col {
  display: grid;
  gap: 12px;
}

.step-card header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.step-card p {
  margin-top: 6px;
  font-size: 13px;
}

.blocker {
  color: var(--danger);
}

.cost-box {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px dashed var(--line);
}

.cost-head {
  display: flex;
  justify-content: space-between;
  width: 100%;
  border: 0;
  background: transparent;
  padding: 0;
  cursor: pointer;
  font-size: 12px;
}

.cost-head span:first-child {
  font-weight: 600;
}

.cost-box p {
  margin-top: 4px;
  color: var(--muted);
  font-size: 11px;
}

.cost-form {
  display: grid;
  gap: 10px;
}

.cost-form label {
  display: grid;
  gap: 4px;
  font-size: 12px;
  color: var(--muted);
}

/* 窄屏按单列排：先任务头与操作，再步骤、证据、地图，避免三列硬挤 */
@media (max-width: 1000px) {
  .page-head {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }

  .head-actions {
    flex-wrap: wrap;
  }

  .work-grid {
    grid-template-columns: 1fr;
  }

  .rail-col {
    order: 2;
  }

  .main-col {
    order: 1;
  }

  .map-col {
    order: 3;
  }
}
</style>
