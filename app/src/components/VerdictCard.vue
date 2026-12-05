<script setup lang="ts">
import { computed } from 'vue'
import { STEP_LABEL, VERDICT_LABEL } from '@/domain/site/constants'
import type { CandidateSite, SiteEvaluation } from '@/domain/site/types'

const props = defineProps<{
  candidate: CandidateSite
  evaluation: SiteEvaluation
}>()

const tone = computed(() =>
  props.evaluation.verdict === 'go' ? 'go' : props.evaluation.verdict === 'drop' ? 'drop' : 'warn',
)
</script>

<template>
  <section class="verdict" :class="`tone-${tone}`">
    <div class="verdict-top">
      <div>
        <span class="tag" :class="`tag-${tone}`">{{ VERDICT_LABEL[evaluation.verdict] }}</span>
        <h3>{{ evaluation.headline }}</h3>
      </div>
      <div class="metrics">
        <div><strong>{{ evaluation.confidence }}</strong><span>置信度</span></div>
        <div><strong>{{ Math.round(evaluation.coverage * 100) }}%</strong><span>硬门槛覆盖</span></div>
        <div><strong>{{ Math.round(evaluation.proxyRatio * 100) }}%</strong><span>代理占比</span></div>
      </div>
    </div>

    <div class="verdict-body">
      <p v-if="evaluation.blockers.length">
        <b>阻断项：</b>{{ evaluation.blockers.map((id) => STEP_LABEL[id]).join('、') }}
      </p>
      <p v-if="evaluation.missing.length">
        <b>缺口：</b>{{ evaluation.missing.map((id) => STEP_LABEL[id]).join('、') }}
      </p>
      <p v-if="evaluation.conditions.length">
        <b>附加条件：</b>{{ evaluation.conditions.join('；') }}
      </p>
      <p class="meta">{{ candidate.name }} · {{ candidate.address || '地址未填' }}</p>
    </div>
  </section>
</template>

<style scoped>
.verdict {
  border: 1px solid var(--line);
  border-left-width: 4px;
  border-radius: 10px;
  padding: 14px;
  background: #fff;
}

.tone-go {
  border-left-color: var(--accent);
}

.tone-warn {
  border-left-color: var(--warn);
}

.tone-drop {
  border-left-color: var(--danger);
}

.verdict-top {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: flex-start;
}

h3 {
  margin-top: 6px;
  font-size: 17px;
  letter-spacing: -0.01em;
}

.metrics {
  display: flex;
  gap: 18px;
  flex-shrink: 0;
}

.metrics div {
  display: grid;
  justify-items: end;
}

.metrics strong {
  font-size: 15px;
}

.metrics span {
  font-size: 11px;
  color: var(--muted);
}

.verdict-body {
  display: grid;
  gap: 4px;
  margin-top: 10px;
  font-size: 13px;
}

.verdict-body b {
  font-weight: 600;
}

.meta {
  color: var(--muted);
  font-size: 12px;
  margin-top: 4px;
}
</style>
