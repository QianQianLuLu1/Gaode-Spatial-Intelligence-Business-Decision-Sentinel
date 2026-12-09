<script setup lang="ts">
import { computed } from 'vue'
import { confidenceLabel, pick, stepLabel, verdictLabel } from '@/domain/site/labels'
import { dominantMode, newestAsOf } from '@/domain/site/evidence'
import { useLocale } from '@/i18n/useLocale'
import SourceBadge from '@/components/SourceBadge.vue'
import type { CandidateSite, SiteEvaluation } from '@/domain/site/types'

const props = defineProps<{
  candidate: CandidateSite
  evaluation: SiteEvaluation
}>()

const { locale, t } = useLocale()
const tone = computed(() =>
  props.evaluation.verdict === 'go' ? 'go' : props.evaluation.verdict === 'drop' ? 'drop' : 'warn',
)
const conditions = computed(() =>
  locale.value === 'en' && props.evaluation.conditionsEn?.length
    ? props.evaluation.conditionsEn
    : props.evaluation.conditions,
)

/* 结论卡自己带来源徽标：不能只靠顶栏 stripe，用户翻到哪张卡都要能判断是不是实时。 */
const sourceMode = computed(() => dominantMode(props.candidate.steps))
const sourceAsOf = computed(() => newestAsOf(props.candidate.steps))
</script>

<template>
  <section class="verdict" :class="`tone-${tone}`">
    <div class="verdict-top">
      <div>
        <span class="tag" :class="`tag-${tone}`">{{ verdictLabel(evaluation.verdict, locale) }}</span>
        <SourceBadge :mode="sourceMode" :as-of="sourceAsOf" compact />
        <h3>{{ pick(evaluation.headline, evaluation.headlineEn, locale) }}</h3>
      </div>
      <div class="metrics">
        <div><strong>{{ confidenceLabel(evaluation.confidence, locale) }}</strong><span>{{ t('verdict.confidence') }}</span></div>
        <div><strong>{{ Math.round(evaluation.coverage * 100) }}%</strong><span>{{ t('verdict.coverage') }}</span></div>
        <div><strong>{{ Math.round(evaluation.proxyRatio * 100) }}%</strong><span>{{ t('verdict.proxy') }}</span></div>
      </div>
    </div>

    <div class="verdict-body">
      <p v-if="evaluation.blockers.length">
        <b>{{ t('verdict.blockers') }}</b>{{ evaluation.blockers.map((id) => stepLabel(id, locale)).join(t('verdict.listSeparator')) }}
      </p>
      <p v-if="evaluation.missing.length">
        <b>{{ t('verdict.missing') }}</b>{{ evaluation.missing.map((id) => stepLabel(id, locale)).join(t('verdict.listSeparator')) }}
      </p>
      <p v-if="conditions.length">
        <b>{{ t('verdict.conditions') }}</b>{{ conditions.join(t('domain.semicolon')) }}
      </p>
      <p class="meta">
        {{ pick(candidate.name, candidate.nameEn, locale) }} ·
        {{ pick(candidate.address, candidate.addressEn, locale) || t('verdict.addressEmpty') }}
      </p>
    </div>
  </section>
</template>

<style scoped>
.verdict {
  border: 1px solid var(--line);
  border-left-width: 4px;
  border-radius: 10px;
  padding: 14px;
  background: var(--color-card);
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
  font-size: var(--text-meta);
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

@media (max-width: 760px) {
  .verdict-top {
    flex-direction: column;
  }

  .metrics {
    gap: 14px;
  }

  .metrics div {
    justify-items: start;
  }
}
</style>
