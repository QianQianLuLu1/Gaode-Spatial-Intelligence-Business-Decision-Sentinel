import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SettingsDialog from '@/components/SettingsDialog.vue'
import { setLocale } from '@/i18n'

describe('settings language switch', () => {
  beforeEach(() => {
    localStorage.clear()
    setLocale('zh')
  })

  it('默认中文，英文仅作为可选项', () => {
    const wrapper = mount(SettingsDialog)
    const radios = wrapper.findAll('input[name="locale"]')
    expect(radios).toHaveLength(2)
    expect((radios[0].element as HTMLInputElement).checked).toBe(true)
    expect((radios[1].element as HTMLInputElement).checked).toBe(false)
    expect(wrapper.text()).toContain('中文（默认）')
  })

  it('切到 English 后立即生效，切回中文也生效', async () => {
    const wrapper = mount(SettingsDialog)
    const radios = wrapper.findAll('input[name="locale"]')
    await radios[1].setValue(true)
    expect(wrapper.text()).toContain('Settings')
    expect(document.documentElement.lang).toBe('en')

    await radios[0].setValue(true)
    expect(wrapper.text()).toContain('设置')
    expect(document.documentElement.lang).toBe('zh-CN')
  })
})
