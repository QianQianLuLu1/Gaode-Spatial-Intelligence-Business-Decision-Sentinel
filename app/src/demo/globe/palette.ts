export interface GlobePalette {
  ocean: string
  land: string
  line: string
  grid: string
  space: string
  beacon: string
  beaconRing: string
}

const DARK: GlobePalette = {
  ocean: '#17354f',
  land: '#4d5852',
  line: '#93a196',
  grid: 'rgba(147, 161, 150, 0.18)',
  space: '#0b1118',
  beacon: '#f2dfa8',
  beaconRing: 'rgba(242, 223, 168, 0.45)',
}

/* 浅色不是把深色反相，而是把陆海对比压低、网格提亮，保证信标仍可读 */
const LIGHT: GlobePalette = {
  ocean: '#dfe8e3',
  land: '#7f9184',
  line: '#506157',
  grid: 'rgba(31, 95, 70, 0.18)',
  space: '#eef1ec',
  beacon: '#1f5f46',
  beaconRing: 'rgba(31, 95, 70, 0.4)',
}

export function demoPalette(mode: 'dark' | 'light'): GlobePalette {
  return mode === 'light' ? LIGHT : DARK
}
