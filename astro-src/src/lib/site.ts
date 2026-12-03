import { config } from '../config'

export type LocalizedText = string | Record<string, string>

export function localizedText(
  value: LocalizedText,
  locale: string,
  fallback = 'default',
) {
  if (typeof value === 'string') return value
  return value[locale] ?? value[fallback] ?? Object.values(value)[0] ?? ''
}

export function siteDescription(locale: string) {
  return localizedText(config.description, locale)
}
