import { API_VERSION, type ValdevraPluginManifest } from '@cmsvaldevra/sdk';

export const RETURN_TO_PROJECT_PLUGIN_ID = 'valdevra-return-to-project';

export const valdevraReturnToProjectManifest: ValdevraPluginManifest = {
  id: RETURN_TO_PROJECT_PLUGIN_ID,
  name: 'Return to Project',
  version: '1.0.0',
  apiVersion: API_VERSION,
  author: 'Studio Valdevra',
  description:
    'Injects a Return to Project Dashboard link inside every menu across all frontend themes, visible strictly to authorized users who administrate the owning project, with per-theme label and placement settings.',
  permissions: [
    'ui:slots',
    'auth:read',
    'settings:read',
    'settings:write',
    'hooks:read',
    'services:register',
  ],
};
