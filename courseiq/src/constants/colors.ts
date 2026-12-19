import type { Color } from '../types.ts'

export const COURSE_COLORS: Color[] = [
  { bg: '#3B82F6', light: '#EFF6FF', text: '#1E40AF', border: '#BFDBFE' }, // blue
  { bg: '#10B981', light: '#ECFDF5', text: '#065F46', border: '#A7F3D0' }, // emerald
  { bg: '#F59E0B', light: '#FFFBEB', text: '#92400E', border: '#FDE68A' }, // amber
  { bg: '#EF4444', light: '#FEF2F2', text: '#991B1B', border: '#FECACA' }, // red
  { bg: '#8B5CF6', light: '#F5F3FF', text: '#4C1D95', border: '#DDD6FE' }, // violet
  { bg: '#EC4899', light: '#FDF2F8', text: '#9D174D', border: '#FBCFE8' }, // pink
  { bg: '#06B6D4', light: '#ECFEFF', text: '#164E63', border: '#A5F3FC' }, // cyan
  { bg: '#F97316', light: '#FFF7ED', text: '#7C2D12', border: '#FED7AA' }, // orange
  { bg: '#84CC16', light: '#F7FEE7', text: '#3F6212', border: '#D9F99D' }, // lime
  { bg: '#6366F1', light: '#EEF2FF', text: '#312E81', border: '#C7D2FE' }, // indigo
]

/** The first color not used yet; after ten courses they repeat */
export const nextColor = (used: Color[]) =>
  COURSE_COLORS.find(c => !used.some(u => u.bg === c.bg)) ?? COURSE_COLORS[used.length % COURSE_COLORS.length]
