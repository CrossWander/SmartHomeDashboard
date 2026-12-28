// The palettes of Halcyon, a Home Assistant theme by M1ck0: https://github.com/M1ck0/halcyon (themes/halcyon.yaml).
// The colours, the roundness and the fonts are theirs, but for the orange: a muddy one on light pages, it is honey here
// (Tactile's is its accent, and stays). MIT License, Copyright (c) 2026 M1ck0: the text
// goes with the site as public/LICENSE-halcyon.txt (the build drops comments).
import type { PaletteId } from '../look'

export type Tokens = Record<
  'bg' | 'surface' | 'surface-2' | 'surface-3' | 'line' | 'text' | 'text-2' | 'muted' | 'faint' | 'accent' | 'accent-text' | 'green' | 'orange' | 'red' | 'cyan',
  string
>
/** null: Inter, which every page has. */
export type Font = 'figtree' | 'jetbrains-mono' | 'nunito' | 'doto' | null
export type Palette = { title: string; font: Font; /** The corners, of the skin's own. */ round: number; modes: { dark: Tokens; light?: Tokens } }

export const PALETTES: Record<PaletteId, Palette> = {
  modern: {
    title: 'Modern',
    font: null,
    round: 1,
    modes: {
      dark: { bg: '#0b0e13', surface: '#151922', 'surface-2': '#242933', 'surface-3': '#222834', line: 'rgba(255, 255, 255, 0.07)', text: '#eef1f7', 'text-2': '#c9cfdc', muted: '#8a93a5', faint: '#6a7587', accent: '#8e9dff', 'accent-text': '#c3cbff', green: '#7ee2a8', orange: '#f7bd5c', red: '#ff7a90', cyan: '#6fd3ff' },
      light: { bg: '#e8ecf2', surface: '#ffffff', 'surface-2': '#f2f4f8', 'surface-3': '#e7eaf0', line: 'rgba(15, 23, 42, 0.08)', text: '#151a24', 'text-2': '#363d4b', muted: '#606777', faint: '#798295', accent: '#5563e0', 'accent-text': '#3f4bc4', green: '#1f9e5f', orange: '#e8a02b', red: '#d9475f', cyan: '#1b8fc4' },
    },
  },
  night: {
    title: 'Night',
    font: null,
    round: 1,
    modes: {
      dark: { bg: '#000000', surface: '#0a0b0f', 'surface-2': '#1b1d23', 'surface-3': '#171a21', line: 'rgba(255, 255, 255, 0.06)', text: '#c5cad4', 'text-2': '#a6adba', muted: '#7e8595', faint: '#61697a', accent: '#7480d6', 'accent-text': '#a9b2f0', green: '#62b98a', orange: '#d3a551', red: '#d66579', cyan: '#5ab0d6' },
    },
  },
  mono: {
    title: 'Mono',
    font: 'figtree',
    round: 1,
    modes: {
      dark: { bg: '#0f0f0e', surface: '#1a1a18', 'surface-2': '#242422', 'surface-3': '#2e2e2b', line: 'rgba(255, 255, 255, 0.07)', text: '#f2f2ee', 'text-2': '#d4d4cf', muted: '#999995', faint: '#797974', accent: '#f2f2ee', 'accent-text': '#f2f2ee', green: '#5fcf8f', orange: '#f2b957', red: '#ff6b5e', cyan: '#6fd3ff' },
      light: { bg: '#f2f2ef', surface: '#ffffff', 'surface-2': '#f2f2ef', 'surface-3': '#e6e6e2', line: 'rgba(17, 17, 17, 0.08)', text: '#111111', 'text-2': '#2e2e2c', muted: '#646460', faint: '#81817a', accent: '#111111', 'accent-text': '#111111', green: '#2f9d62', orange: '#e39d2a', red: '#d9473a', cyan: '#1b8fc4' },
    },
  },
  mission: {
    title: 'Mission',
    font: 'jetbrains-mono',
    round: 0.4,
    modes: {
      dark: { bg: '#0a0a0b', surface: '#111113', 'surface-2': '#1e1e1f', 'surface-3': '#1e1e21', line: 'rgba(255, 255, 255, 0.09)', text: '#ededee', 'text-2': '#c8c8cc', muted: '#8a8a90', faint: '#6b6b72', accent: '#cdf25e', 'accent-text': '#d4f56a', green: '#9be37a', orange: '#f2b957', red: '#ff6a5f', cyan: '#6fd3ff' },
      light: { bg: '#f3f3f1', surface: '#ffffff', 'surface-2': '#f4f4f2', 'surface-3': '#ececea', line: 'rgba(17, 17, 17, 0.1)', text: '#111111', 'text-2': '#303030', muted: '#676764', faint: '#858580', accent: '#9ccc1c', 'accent-text': '#4d6600', green: '#3f9d2f', orange: '#e39d2a', red: '#d9473a', cyan: '#1b8fc4' },
    },
  },
  tactile: {
    title: 'Tactile',
    font: 'nunito',
    round: 1.1,
    modes: {
      dark: { bg: '#25272b', surface: '#27292e', 'surface-2': '#2f3237', 'surface-3': '#34373d', line: 'rgba(255, 255, 255, 0.06)', text: '#e9eaec', 'text-2': '#c9cbd0', muted: '#a0a3a9', faint: '#7f838d', accent: '#f08a4b', 'accent-text': '#f5a06a', green: '#7ccf8a', orange: '#f08a4b', red: '#ff7a70', cyan: '#6fc3e8' },
      light: { bg: '#ebe8e3', surface: '#edeae5', 'surface-2': '#e2dfd9', 'surface-3': '#dedad3', line: 'rgba(43, 41, 37, 0.07)', text: '#2b2925', 'text-2': '#4a4640', muted: '#615d57', faint: '#7f786b', accent: '#e8743b', 'accent-text': '#984318', green: '#5fae6a', orange: '#e8743b', red: '#d9534a', cyan: '#3a9cc4' },
    },
  },
  dot: {
    title: 'Dot',
    font: 'doto',
    round: 0.85,
    modes: {
      dark: { bg: '#0d0d0d', surface: '#171717', 'surface-2': '#1f1f1f', 'surface-3': '#292929', line: 'rgba(255, 255, 255, 0.07)', text: '#f2f2f2', 'text-2': '#cfcfcf', muted: '#a3a3a3', faint: '#808080', accent: '#ff6a50', 'accent-text': '#ff8a73', green: '#5fcf8f', orange: '#f2b957', red: '#ff6b5e', cyan: '#6fd3ff' },
      light: { bg: '#eeeeec', surface: '#ffffff', 'surface-2': '#f5f5f3', 'surface-3': '#ebebe8', line: 'rgba(17, 17, 17, 0.07)', text: '#111111', 'text-2': '#333331', muted: '#5f5f5b', faint: '#80807c', accent: '#d04329', 'accent-text': '#b23f2a', green: '#2f9d62', orange: '#e39d2a', red: '#d9473a', cyan: '#1b8fc4' },
    },
  },
  minimal: {
    title: 'Minimal',
    font: null,
    round: 0.6,
    modes: {
      dark: { bg: '#0e0e0e', surface: '#141414', 'surface-2': '#202020', 'surface-3': '#242424', line: 'rgba(255, 255, 255, 0.06)', text: '#ededea', 'text-2': '#c8c8c4', muted: '#8e8e8a', faint: '#71716f', accent: '#ededea', 'accent-text': '#ededea', green: '#7cc99a', orange: '#e6b45f', red: '#f0786c', cyan: '#72c6e8' },
      light: { bg: '#fafaf9', surface: '#ffffff', 'surface-2': '#f4f4f2', 'surface-3': '#ececea', line: 'rgba(17, 17, 17, 0.07)', text: '#1a1a19', 'text-2': '#3a3a37', muted: '#686864', faint: '#85857d', accent: '#1a1a19', 'accent-text': '#1a1a19', green: '#3f8f5a', orange: '#d79a34', red: '#c9473a', cyan: '#2f87b0' },
    },
  },
  condensed: {
    title: 'Condensed',
    font: null,
    round: 0.15,
    modes: {
      dark: { bg: '#0d1117', surface: '#141a22', 'surface-2': '#1e252f', 'surface-3': '#232b36', line: 'rgba(255, 255, 255, 0.08)', text: '#e6ebf1', 'text-2': '#c3cbd5', muted: '#8b96a5', faint: '#6a798c', accent: '#4c8dff', 'accent-text': '#7aaaff', green: '#4cc38a', orange: '#f2b950', red: '#ff6b6b', cyan: '#5cc8f0' },
      light: { bg: '#eef0f3', surface: '#ffffff', 'surface-2': '#f3f5f8', 'surface-3': '#e8ecf1', line: 'rgba(20, 30, 50, 0.10)', text: '#14181f', 'text-2': '#323a45', muted: '#5c6673', faint: '#788493', accent: '#2563eb', 'accent-text': '#1d4fd0', green: '#1f8f4e', orange: '#e0961f', red: '#d23c3c', cyan: '#0e87b5' },
    },
  },
  glass: {
    title: 'Glass',
    font: null,
    round: 1.15,
    modes: {
      dark: { bg: '#0b0e1a', surface: 'rgba(12, 15, 30, 0.58)', 'surface-2': 'rgba(255, 255, 255, 0.06)', 'surface-3': 'rgba(255, 255, 255, 0.11)', line: 'rgba(255, 255, 255, 0.12)', text: '#eef0f7', 'text-2': '#dadded', muted: '#c3c8dc', faint: '#7a809a', accent: '#8f9bff', 'accent-text': '#c4cbff', green: '#5fd39a', orange: '#f3bb58', red: '#ff7a72', cyan: '#62cdf2' },
      light: { bg: '#e4e8f3', surface: 'rgba(255, 255, 255, 0.58)', 'surface-2': 'rgba(255, 255, 255, 0.46)', 'surface-3': 'rgba(255, 255, 255, 0.70)', line: 'rgba(255, 255, 255, 0.65)', text: '#141826', 'text-2': '#30364a', muted: '#4c5366', faint: '#747d94', accent: '#5157e8', 'accent-text': '#3036b0', green: '#1f9a5c', orange: '#e59c2a', red: '#d9413b', cyan: '#1a8fc0' },
    },
  },
  monochrome: {
    title: 'Monochrome',
    font: null,
    round: 0.8,
    modes: {
      dark: { bg: '#0a0a0a', surface: '#141414', 'surface-2': '#202020', 'surface-3': '#262626', line: 'rgba(255, 255, 255, 0.09)', text: '#f0f0f0', 'text-2': '#cfcfcf', muted: '#9a9a9a', faint: '#747474', accent: '#f0f0f0', 'accent-text': '#f0f0f0', green: '#c8c8c8', orange: '#a8a8a8', red: '#ffffff', cyan: '#bcbcbc' },
      light: { bg: '#f4f4f4', surface: '#ffffff', 'surface-2': '#f0f0f0', 'surface-3': '#e6e6e6', line: 'rgba(0, 0, 0, 0.09)', text: '#111111', 'text-2': '#3a3a3a', muted: '#666666', faint: '#7f7f7f', accent: '#111111', 'accent-text': '#111111', green: '#3d3d3d', orange: '#5a5a5a', red: '#1a1a1a', cyan: '#4a4a4a' },
    },
  },
  porcelain: {
    title: 'Porcelain',
    font: 'figtree',
    round: 1,
    modes: {
      dark: { bg: '#0a0d15', surface: '#171b27', 'surface-2': '#232838', 'surface-3': '#2d3345', line: 'rgba(255, 255, 255, 0.09)', text: '#f1f2f7', 'text-2': '#d0d4df', muted: '#9aa1b3', faint: '#7f869a', accent: '#b4bde0', 'accent-text': '#c4cbe8', green: '#86c5a4', orange: '#dcb06c', red: '#d9534f', cyan: '#90b2e2' },
      light: { bg: '#ffffff', surface: '#e9e9ed', 'surface-2': '#ffffff', 'surface-3': '#dcdde3', line: 'rgba(11, 19, 37, 0.09)', text: '#0b1325', 'text-2': '#323849', muted: '#5a5e6b', faint: '#6f7380', accent: '#3f4a6d', 'accent-text': '#333d5c', green: '#3f8a68', orange: '#d39c45', red: '#cf4443', cyan: '#5b7fb5' },
    },
  },
}
