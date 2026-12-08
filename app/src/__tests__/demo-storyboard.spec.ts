import { describe, expect, it, vi } from 'vitest'
import { STORY_STEPS, STORY_TOTAL_MS, createStoryboard, type StoryboardState } from '@/demo/storyboard'

function harness() {
  const steps: string[] = []
  const states: StoryboardState[] = []
  const board = createStoryboard({
    onStep: (step) => steps.push(step.id),
    onState: (state) => states.push(state),
  })
  return { board, steps, states }
}

describe('演示叙事分镜（P2-1）', () => {
  it('六格顺序固定：城市 → 商圈 → 候选 → 证据 → 报告 → 结论', () => {
    expect(STORY_STEPS.map((step) => step.id)).toEqual([
      'city',
      'district',
      'candidate',
      'evidence',
      'report',
      'verdict',
    ])
    expect(STORY_TOTAL_MS).toBe(STORY_STEPS.reduce((sum, step) => sum + step.ms, 0))
  })

  it('播放按每格时长推进，最后一格停住并标 done', async () => {
    vi.useFakeTimers()
    const { board, steps, states } = harness()
    board.start()
    expect(steps).toEqual(['city'])
    expect(states.at(-1)).toEqual({ index: 0, playing: true, done: false })
    for (const step of STORY_STEPS.slice(0, -1)) await vi.advanceTimersByTimeAsync(step.ms)
    expect(steps).toEqual(STORY_STEPS.map((step) => step.id))
    /* 最后一格不再排下一个定时器，停在这里等用户看结论。 */
    await vi.advanceTimersByTimeAsync(STORY_STEPS.at(-1)!.ms + 1000)
    expect(steps).toEqual(STORY_STEPS.map((step) => step.id))
    expect(states.at(-1)).toEqual({ index: STORY_STEPS.length - 1, playing: false, done: true })
    vi.useRealTimers()
  })

  it('暂停后不再推进，next 立刻进下一格', () => {
    vi.useFakeTimers()
    const { board, steps } = harness()
    board.start()
    board.pause()
    vi.advanceTimersByTime(STORY_TOTAL_MS * 2)
    expect(steps).toEqual(['city'])
    board.next()
    expect(steps).toEqual(['city', 'district'])
    vi.useRealTimers()
  })

  it('复位清零，且不会留下待触发的定时器', () => {
    vi.useFakeTimers()
    const { board, steps, states } = harness()
    board.start()
    board.stop()
    vi.advanceTimersByTime(STORY_TOTAL_MS)
    expect(steps).toEqual(['city'])
    expect(states.at(-1)).toEqual({ index: -1, playing: false, done: false })
    vi.useRealTimers()
  })

  it('重复 start 不叠加定时器（同一格只触发一次）', () => {
    vi.useFakeTimers()
    const { board, steps } = harness()
    board.start()
    board.start()
    vi.advanceTimersByTime(STORY_STEPS[0].ms)
    expect(steps).toEqual(['city', 'city', 'district'])
    vi.useRealTimers()
  })
})
