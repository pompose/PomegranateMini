import { colorScheme } from '../../theme'
export function activityTones(seed: string, dark: boolean) {
  const c = colorScheme(seed, dark)
  return {
    primary: c.primary, onPrimary: c.onPrimary,
    fills: [c.primaryContainer, c.secondaryContainer, c.tertiaryContainer],
    inks: [c.onPrimaryContainer, c.onSecondaryContainer, c.onTertiaryContainer],
    card: c.surfaceContainerLow, border: c.outlineVariant,
    text: c.onSurface, muted: c.onSurfaceVariant, surface: c.surface,
  }
}
