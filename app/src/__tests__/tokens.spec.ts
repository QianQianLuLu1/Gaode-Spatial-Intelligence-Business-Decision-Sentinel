import { describe, expect, it } from 'vitest'
import tokens from '../styles/tokens.css?raw'
import base from '../styles/base.css?raw'

/**
 * 令牌契约：旧名必须仍指向同名色值（零视觉回归），新组件只认 --color-*。
 * 这里读样式源码而不是 document —— jsdom 里没有构建产物，读源码才能锁住「定义」本身。
 */
function declared(css: string, name: string): string | undefined {
  const pattern = new RegExp(`${name}:\\s*([^;]+);`)
  return pattern.exec(css)?.[1]?.trim()
}

describe('设计令牌', () => {
  it('核心语义色齐备且有值', () => {
    const required = [
      '--color-primary',
      '--color-on-primary',
      '--color-accent',
      '--color-destructive',
      '--color-background',
      '--color-card',
      '--color-border',
      '--color-ring',
      '--color-ink',
      '--color-muted',
    ]
    for (const name of required) expect(declared(tokens, name), name).toBeTruthy()
  })

  it('字号/间距/动效三组档位齐备', () => {
    for (const name of ['--text-caption', '--text-meta', '--text-body', '--text-title']) {
      expect(declared(tokens, name), name).toBeDefined()
    }
    for (const step of [1, 2, 3, 4, 5, 6]) expect(declared(tokens, `--space-${step}`), `--space-${step}`).toBeDefined()
    expect(declared(tokens, '--motion-fast')).toBe('150ms')
    expect(declared(tokens, '--motion-medium')).toBe('250ms')
    expect(declared(tokens, '--motion-slow')).toBe('400ms')
  })

  it('旧名保留为别名，指向同名令牌（零视觉回归）', () => {
    expect(declared(base, '--bg')).toBe('var(--color-background)')
    expect(declared(base, '--card')).toBe('var(--color-card)')
    expect(declared(base, '--ink')).toBe('var(--color-ink)')
    expect(declared(base, '--line')).toBe('var(--color-line)')
    expect(declared(base, '--accent')).toBe('var(--status-realtime)')
    expect(declared(base, '--warn')).toBe('var(--status-cached)')
    expect(declared(base, '--danger')).toBe('var(--status-unreachable)')
  })

  it('减少动态偏好落地为全局降级', () => {
    expect(base).toContain('prefers-reduced-motion: reduce')
  })
})
