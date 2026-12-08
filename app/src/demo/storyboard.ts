/**
 * /demo 叙事分镜（P2-1）：城市 L1 → 商圈 L2 → 候选 → 证据图层 → 六段报告 → 结论卡。
 *
 * 这里只排时间轴与步骤 id，不碰判定：每一步对页面做什么由调用方按 id 决定，
 * 因此分镜可以单测、可以随时停，也不会因为播放而改变结论。
 */
export type StoryStepId = 'city' | 'district' | 'candidate' | 'evidence' | 'report' | 'verdict'

export interface StoryStep {
  id: StoryStepId
  /** i18n 键（zh/en 同名），文案与镜头共用一份。 */
  labelKey: string
  ms: number
}

export const STORY_STEPS: readonly StoryStep[] = [
  { id: 'city', labelKey: 'demo.story.city', ms: 2600 },
  { id: 'district', labelKey: 'demo.story.district', ms: 2600 },
  { id: 'candidate', labelKey: 'demo.story.candidate', ms: 3200 },
  { id: 'evidence', labelKey: 'demo.story.evidence', ms: 3600 },
  { id: 'report', labelKey: 'demo.story.report', ms: 4200 },
  { id: 'verdict', labelKey: 'demo.story.verdict', ms: 5200 },
] as const

export const STORY_TOTAL_MS = STORY_STEPS.reduce((sum, step) => sum + step.ms, 0)

export interface StoryboardState {
  index: number
  playing: boolean
  /** 播到最后一格并停住（结论卡），与"没播过"区分开。 */
  done: boolean
}

export interface StoryboardOptions {
  onStep: (step: StoryStep, index: number) => void
  onState: (state: StoryboardState) => void
  setTimer?: (fn: () => void, ms: number) => number
  clearTimer?: (id: number) => void
}

export interface Storyboard {
  start: () => void
  pause: () => void
  next: () => void
  stop: () => void
  state: () => StoryboardState
}

/** 时间轴控制器：幂等 start/stop，任何时刻只有一个待触发的定时器。 */
export function createStoryboard(options: StoryboardOptions): Storyboard {
  const setTimer = options.setTimer ?? ((fn, ms) => globalThis.setTimeout(fn, ms) as unknown as number)
  const clearTimer = options.clearTimer ?? ((id) => globalThis.clearTimeout(id))
  let current: StoryboardState = { index: -1, playing: false, done: false }
  let timer: number | null = null

  function publish(): void {
    options.onState({ ...current })
  }

  function clear(): void {
    if (timer !== null) {
      clearTimer(timer)
      timer = null
    }
  }

  function enter(index: number): void {
    const step = STORY_STEPS[index]
    if (!step) {
      finish()
      return
    }
    current = { index, playing: true, done: false }
    options.onStep(step, index)
    publish()
    timer = setTimer(() => enter(index + 1), step.ms)
  }

  function finish(): void {
    clear()
    current = { index: STORY_STEPS.length - 1, playing: false, done: true }
    publish()
  }

  return {
    start() {
      clear()
      enter(0)
    },
    pause() {
      if (!current.playing) return
      clear()
      current = { ...current, playing: false }
      publish()
    },
    next() {
      clear()
      enter(current.index + 1)
    },
    stop() {
      clear()
      current = { index: -1, playing: false, done: false }
      publish()
    },
    state() {
      return { ...current }
    },
  }
}
