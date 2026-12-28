import data from '../generated/content.json'
import type { ContentBundle } from './types.ts'

export const content = data as unknown as ContentBundle
