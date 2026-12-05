<script setup lang="ts">
import { computed, ref } from 'vue'
import { useTaskStore } from '@/stores/task'
import { demoTask } from '@/domain/site/fixtures'
import { UNROUTED_LIMITS } from '@/domain/site/constants'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  created: [id: string]
}>()

const store = useTaskStore()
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
    name: `候选点 ${index + 1}`,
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

const taskName = ref('长沙茶咖首店三选一')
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
    name: candidate.name,
    address: candidate.address,
    lng: String(candidate.lngLat[0]),
    lat: String(candidate.lngLat[1]),
    rent: candidate.rent === null ? '' : String(candidate.rent),
    area: candidate.area === null ? '' : String(candidate.area),
    leaseYears: candidate.leaseYears === null ? '' : String(candidate.leaseYears),
    mallName: candidate.mallName,
    floor: candidate.floor,
    entrance: candidate.entrance,
  }))
  taskName.value = demo.name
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
    error.value = '任务名不能为空'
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
        name: item.name.trim() || `候选点 ${index + 1}`,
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
    error.value = err instanceof Error ? err.message : '创建失败'
  }
}

function reset() {
  taskName.value = '长沙茶咖首店三选一'
  brand.value = 'QianLu'
  category.value = 'coffee'
  taskType.value = 'street_new'
  rows.value = [row(0)]
  unroutedText.value = ''
  error.value = ''
}
</script>

<template>
  <el-dialog v-model="visible" title="新建选址任务" width="880px" @closed="reset">
    <div class="form-head">
      <el-input v-model="taskName" placeholder="任务名" />
      <el-input v-model="brand" placeholder="品牌" style="max-width: 180px" />
    </div>

    <div class="form-grid">
      <label>
        城市
        <el-input model-value="长沙" disabled />
      </label>
      <label>
        品类
        <el-select v-model="category">
          <el-option label="咖啡" value="coffee" />
          <el-option label="茶饮" value="tea" />
        </el-select>
      </label>
      <label>
        任务类型
        <el-select v-model="taskType">
          <el-option label="街边新店" value="street_new" />
          <el-option label="商场店" value="mall_inline" />
        </el-select>
      </label>
    </div>

    <div class="candidates-head">
      <h4>候选点（1–3 个）</h4>
      <div>
        <el-button size="small" @click="fillChangsha">载入长沙三点</el-button>
        <el-button size="small" :disabled="rows.length >= 3" @click="addRow">添加候选</el-button>
      </div>
    </div>

    <div v-for="(item, index) in rows" :key="index" class="candidate-row">
      <div class="candidate-title">
        <span>#{{ index + 1 }}</span>
        <el-button v-if="rows.length > 1" link type="danger" @click="removeRow(index)">移除</el-button>
      </div>
      <div class="candidate-grid">
        <el-input v-model="item.name" placeholder="候选点名" />
        <el-input v-model="item.address" placeholder="地址（用于地理编码）" />
        <el-input v-model="item.lng" placeholder="经度 GCJ-02" />
        <el-input v-model="item.lat" placeholder="纬度 GCJ-02" />
        <el-input v-model="item.rent" placeholder="租金 元/月" />
        <el-input v-model="item.area" placeholder="面积 ㎡" />
        <el-input v-model="item.leaseYears" placeholder="租期 年" />
      </div>
      <div v-if="taskType === 'mall_inline'" class="mall-grid">
        <el-input v-model="item.mallName" maxlength="60" show-word-limit placeholder="父级商场（如 长沙IFS）" />
        <el-input v-model="item.floor" maxlength="20" placeholder="楼层（如 L3）" />
        <el-input v-model="item.entrance" maxlength="30" placeholder="入口（如 商场东门）" />
      </div>
    </div>

    <div class="unrouted-block">
      <div class="unrouted-head">
        <h4>未纳入链路的输入（可选）</h4>
        <span class="muted">{{ unroutedCount }}/{{ UNROUTED_LIMITS.maxItems }} 条</span>
      </div>
      <el-input
        v-model="unroutedText"
        type="textarea"
        :rows="3"
        :placeholder="`客户口头承诺、物业限制等，每行一条（≤${UNROUTED_LIMITS.maxItems} 条，每条≤${UNROUTED_LIMITS.maxLength} 字）`"
      />
      <p class="hint">只写入报告第五段，不参与硬门槛判定，也不计入证据覆盖率。</p>
    </div>

    <el-alert v-if="error" :title="error" type="error" show-icon :closable="false" class="form-error" />
    <p class="hint">坐标使用高德 GCJ-02；成本可留空，留空会进入「补证」，不会默认为 0。</p>

    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button @click="submit(true)">保存草稿</el-button>
      <el-button type="primary" @click="submit(false)">创建任务</el-button>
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
  background: #fafbf9;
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
</style>
