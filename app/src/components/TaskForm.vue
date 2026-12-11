<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useTaskStore } from '@/stores/task'
import { registerEscapeDismisser } from '@/composables/viewMachine'
import { demoTask } from '@/domain/site/fixtures'
import { categoryLabel, cityLabel, pick, taskTypeLabel } from '@/domain/site/labels'
import { UNROUTED_LIMITS } from '@/domain/site/constants'
import { useLocale } from '@/i18n/useLocale'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  created: [id: string]
}>()

const store = useTaskStore()
const { locale, t } = useLocale()
const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

interface Row {
  name: string
  address: string
  lng: string
  lat: string
  rent: string
  area: string
  leaseYears: string
  mallName: string
  floor: string
  entrance: string
}

function row(index: number): Row {
  return {
    name: t('form.candidateDefault', { index: index + 1 }),
    address: '',
    lng: '112.987363',
    lat: '28.194129',
    rent: '',
    area: '',
    leaseYears: '',
    mallName: '',
    floor: '',
    entrance: '',
  }
}

const taskName = ref(t('form.demoTaskName'))
const brand = ref('QianLu')
const category = ref<'coffee' | 'tea'>('coffee')
const taskType = ref<'street_new' | 'mall_inline'>('street_new')
const rows = ref<Row[]>([row(0)])
const unroutedText = ref('')
const error = ref('')

const unroutedCount = computed(
  () => unroutedText.value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean).length,
)

function splitUnrouted(): string[] {
  return unroutedText.value
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function addRow() {
  if (rows.value.length >= 3) return
  rows.value.push(row(rows.value.length))
}

function removeRow(index: number) {
  if (rows.value.length <= 1) return
  rows.value.splice(index, 1)
}

function fillChangsha() {
  const demo = demoTask()
  rows.value = demo.candidates.map((candidate) => ({
    name: pick(candidate.name, candidate.nameEn, locale.value),
    address: pick(candidate.address, candidate.addressEn, locale.value),
    lng: String(candidate.lngLat[0]),
    lat: String(candidate.lngLat[1]),
    rent: candidate.rent === null ? '' : String(candidate.rent),
    area: candidate.area === null ? '' : String(candidate.area),
    leaseYears: candidate.leaseYears === null ? '' : String(candidate.leaseYears),
    mallName: candidate.mallName,
    floor: candidate.floor,
    entrance: candidate.entrance,
  }))
  taskName.value = pick(demo.name, demo.nameEn, locale.value)
  brand.value = demo.brand
  category.value = demo.category
  taskType.value = demo.taskType
  unroutedText.value = demo.unroutedInputs.join('\n')
}

function num(value: string): number | null {
  const text = value.replace(/[,，\s]/g, '')
  if (!text) return null
  return Number(text)
}

function submit(draft = false) {
  error.value = ''
  if (!taskName.value.trim()) {
    error.value = t('form.taskNameRequired')
    return
  }
  try {
    const task = store.createTask({
      name: taskName.value,
      city: 'changsha',
      category: category.value,
      taskType: taskType.value,
      brand: brand.value,
      candidates: rows.value.map((item, index) => ({
        name: item.name.trim() || t('form.candidateDefault', { index: index + 1 }),
        address: item.address.trim(),
        lng: Number(item.lng),
        lat: Number(item.lat),
        rent: num(item.rent),
        area: num(item.area),
        leaseYears: num(item.leaseYears),
        mallName: item.mallName,
        floor: item.floor,
        entrance: item.entrance,
      })),
      unroutedInputs: splitUnrouted(),
      saveAsDraft: draft,
    })
    emit('created', task.id)
    visible.value = false
  } catch (err) {
    error.value = err instanceof Error ? err.message : t('form.createFailed')
  }
}

function reset() {
  taskName.value = t('form.demoTaskName')
  brand.value = 'QianLu'
  category.value = 'coffee'
  taskType.value = 'street_new'
  rows.value = [row(0)]
  unroutedText.value = ''
  error.value = ''
}

/* 对话框自己关掉 Esc（:close-on-press-escape="false"），改由机器的 dismisser 消化：
   两个监听都处理同一个 Esc 会让返回栈被多退一格。 */
let offDismisser: (() => void) | null = null

onMounted(() => {
  offDismisser = registerEscapeDismisser(
    () => visible.value,
    () => {
      visible.value = false
    },
  )
})

onBeforeUnmount(() => {
  offDismisser?.()
  offDismisser = null
})
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="t('form.title')"
    width="min(880px, calc(100vw - 24px))"
    :close-on-press-escape="false"
    @closed="reset"
  >
    <div class="form-head">
      <el-input v-model="taskName" :placeholder="t('form.taskName')" />
      <el-input v-model="brand" :placeholder="t('form.brand')" style="max-width: 180px" />
    </div>

    <div class="form-grid">
      <label>
        {{ t('form.city') }}
        <el-input :model-value="cityLabel('changsha', locale)" disabled />
      </label>
      <label>
        {{ t('form.category') }}
        <el-select v-model="category">
          <el-option :label="categoryLabel('coffee', locale)" value="coffee" />
          <el-option :label="categoryLabel('tea', locale)" value="tea" />
        </el-select>
      </label>
      <label>
        {{ t('form.taskType') }}
        <el-select v-model="taskType">
          <el-option :label="taskTypeLabel('street_new', locale)" value="street_new" />
          <el-option :label="taskTypeLabel('mall_inline', locale)" value="mall_inline" />
        </el-select>
      </label>
    </div>

    <div class="candidates-head">
      <h4>{{ t('form.candidates') }}</h4>
      <div>
        <el-button size="small" @click="fillChangsha">{{ t('form.loadChangsha') }}</el-button>
        <el-button size="small" :disabled="rows.length >= 3" @click="addRow">{{ t('form.addCandidate') }}</el-button>
      </div>
    </div>

    <div v-for="(item, index) in rows" :key="index" class="candidate-row">
      <div class="candidate-title">
        <span>#{{ index + 1 }}</span>
        <el-button v-if="rows.length > 1" link type="danger" @click="removeRow(index)">{{ t('form.remove') }}</el-button>
      </div>
      <div class="candidate-grid">
        <el-input v-model="item.name" :placeholder="t('form.candidateName')" />
        <el-input v-model="item.address" :placeholder="t('form.address')" />
        <el-input v-model="item.lng" :placeholder="t('form.lng')" />
        <el-input v-model="item.lat" :placeholder="t('form.lat')" />
        <el-input v-model="item.rent" :placeholder="t('form.rent')" />
        <el-input v-model="item.area" :placeholder="t('form.area')" />
        <el-input v-model="item.leaseYears" :placeholder="t('form.leaseYears')" />
      </div>
      <div v-if="taskType === 'mall_inline'" class="mall-grid">
        <el-input v-model="item.mallName" maxlength="60" show-word-limit :placeholder="t('form.mallName')" />
        <el-input v-model="item.floor" maxlength="20" :placeholder="t('form.floor')" />
        <el-input v-model="item.entrance" maxlength="30" :placeholder="t('form.entrance')" />
      </div>
    </div>

    <div class="unrouted-block">
      <div class="unrouted-head">
        <h4>{{ t('form.unrouted') }}</h4>
        <span class="muted">{{ t('form.unroutedCount', { count: unroutedCount, max: UNROUTED_LIMITS.maxItems }) }}</span>
      </div>
      <el-input
        v-model="unroutedText"
        type="textarea"
        :rows="3"
        :placeholder="t('form.unroutedPlaceholder', { max: UNROUTED_LIMITS.maxItems, length: UNROUTED_LIMITS.maxLength })"
      />
      <p class="hint">{{ t('form.unroutedHint') }}</p>
    </div>

    <el-alert v-if="error" :title="error" type="error" show-icon :closable="false" class="form-error" />
    <p class="hint">{{ t('form.coordHint') }}</p>

    <template #footer>
      <el-button @click="visible = false">{{ t('form.cancel') }}</el-button>
      <el-button @click="submit(true)">{{ t('form.saveDraft') }}</el-button>
      <el-button type="primary" @click="submit(false)">{{ t('form.create') }}</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.form-head {
  display: flex;
  gap: 10px;
  margin-bottom: 14px;
}

.form-head .el-input:first-child {
  flex: 1;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  margin-bottom: 18px;
}

.form-grid label {
  display: grid;
  gap: 6px;
  font-size: 12px;
  color: var(--muted);
}

.candidates-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.candidates-head h4 {
  font-size: 14px;
}

.candidate-row {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 12px;
  margin-bottom: 10px;
  background: var(--color-background-softest);
}

.candidate-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--muted);
}

.candidate-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 8px;
}

.mall-grid {
  display: grid;
  grid-template-columns: 2fr 1fr 1.4fr;
  gap: 8px;
  margin-top: 8px;
}

.unrouted-block {
  margin-top: 16px;
}

.unrouted-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}

.unrouted-head h4 {
  font-size: 14px;
}

.unrouted-block .hint {
  margin-top: 6px;
}

.form-error {
  margin-top: 10px;
}

@media (max-width: 760px) {
  .form-head {
    flex-wrap: wrap;
  }

  .form-head .el-input:first-child {
    flex-basis: 100%;
  }

  .form-head .el-input[style] {
    max-width: 100% !important;
  }

  .form-grid,
  .mall-grid {
    grid-template-columns: 1fr;
  }

  .candidates-head,
  .unrouted-head {
    flex-wrap: wrap;
    gap: 8px;
  }

  .candidate-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
