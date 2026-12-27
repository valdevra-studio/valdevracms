import { z } from '@/src/valdevra/zodCompat';
import { valdevraReturnToProjectManifest } from './manifest';

export const returnToProjectSettingsSchema = z.object({
  enforceTopRight: z.boolean(),
  requireDashboardPermission: z.boolean(),
  allowThemeOverrides: z.boolean(),
  defaultLabel: z.string().min(1).max(32),
  defaultSize: z.enum(['xs', 'sm', 'md']),
  defaultVariant: z.enum(['outline', 'solid', 'subtle']),
  defaultOffsetTopPx: z.number().min(8).max(96),
  defaultOffsetRightPx: z.number().min(8).max(96),
});

export type ReturnToProjectSettings = z.infer<typeof returnToProjectSettingsSchema>;

export const returnToProjectSettingsDefaults: ReturnToProjectSettings = {
  enforceTopRight: true,
  requireDashboardPermission: true,
  allowThemeOverrides: true,
  defaultLabel: 'Dashboard',
  defaultSize: 'sm',
  defaultVariant: 'outline',
  defaultOffsetTopPx: 12,
  defaultOffsetRightPx: 12,
};

export const returnToProjectSettingsConfig = {
  id: valdevraReturnToProjectManifest.id,
  title: 'Return to Project Settings',
  description:
    'Configure global enforcement and defaults for the icon-only Return to Project Dashboard button displayed on the left right after the logo in every theme (only visible to signed-in users with dashboard permission).',
  schema: returnToProjectSettingsSchema,
  defaults: returnToProjectSettingsDefaults,
};
