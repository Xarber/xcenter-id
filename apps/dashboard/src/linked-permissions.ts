import {accountMessage as t} from './account-locale.ts';
export const permissionLabels = {
  profile: 'Account ID, name, username and profile photo',
  app_data: 'Private app storage',
  email: 'Email address',
  age_range: 'Age range',
  friends: 'Friends list',
  account_manage: 'Manage account settings',
  account_overview: 'Account overview',
  offline_access: 'Stay signed in',
  calendars_read:'Read selected calendars',
  calendars_write:'Write selected calendars',
  contacts_read:'Read selected address books',
  contacts_write:'Write selected address books',
  tracked_own:'Manage this app’s tracked items',tracked_read:'Read selected apps’ tracked items',
  tracked_write:'Update selected apps’ tracked items',tracked_read_all:'Read all tracked items',tracked_write_all:'Update all tracked items',
  manage_photo_libraries: 'Manage photo libraries',
  manage_music_libraries: 'Manage music libraries',
  manage_recording_libraries: 'Manage recording libraries',
  manage_note_libraries: 'Manage note libraries',
  manage_pdf_libraries: 'Manage PDF libraries',
  manage_code_libraries: 'Manage code libraries',
  manage_zip_libraries: 'Manage ZIP libraries',
  manage_app_libraries: 'Manage Apps libraries',
  manage_vector_libraries: 'Manage vector libraries',
  manage_spreadsheet_libraries: 'Manage spreadsheet libraries',
  manage_presentation_libraries: 'Manage presentation libraries',
  manage_model_libraries: 'Manage 3D model libraries',
  files_read: 'Read account files',
  files_write: 'Read and write account files',
  shared_files_read: 'Read files shared with you',
};

export type LinkedPermission = {
  scope: keyof typeof permissionLabels;
  required: boolean;
  enabled: boolean;
  canEnable: boolean;
  address?: string;
};

export const permissionLabel=(scope:LinkedPermission['scope'])=>t('scope_'+scope,permissionLabels[scope]??scope);

export const administrativePermission = (item: LinkedPermission) =>
  item.scope === 'account_manage' || item.scope === 'account_overview';

export const riskyPermission = (scope: LinkedPermission['scope']) =>
  ['tracked_read_all','tracked_write_all','tracked_write'].includes(scope) || scope === 'account_manage' || scope === 'files_write' || scope === 'calendars_write' || scope === 'contacts_write';

export const linkedPermissionPath = (client: string) =>
  'connected-apps/' + encodeURIComponent(client) + '/permissions';

export function permissionDescription(permission: LinkedPermission) {
  if (permission.required) {
    return [
      permission.address,
      permission.enabled ? 'This app requires this info to work.' : 'If the app needs a new address, unlink it and link it again.',
    ].filter(Boolean).join(' · ');
  }
  if (permission.scope==='tracked_read'||permission.scope==='tracked_write') return t('permTrackDetails','Choose sources below. Each one needs your permission.');
  if (permission.scope==='tracked_read_all') return t('permTrackAll','Includes locations and history across all sources.');
  if (permission.scope==='tracked_write_all') return t('permTrackAllWrite','Requires permission to read all tracked items.');
  if (permission.scope === 'email') {
    return permission.address ?? (!permission.canEnable ? 'Unlink and link this app again to choose a verified address.' : undefined);
  }
  if (permission.scope === 'account_overview') return 'See storage usage and the number of connected apps.';
  if (permission.scope === 'account_manage') return 'Read linked app permissions, turn off optional grants, and change which parts of your profile are public.';
  if (permission.scope === 'files_write') return 'List, download, add and delete your account files and folders.';
  if (permission.scope === 'calendars_read'||permission.scope === 'contacts_read') return 'Read from collections you select in Calendar and contact accounts.';
  if (permission.scope === 'calendars_write'||permission.scope === 'contacts_write') return 'Create, update and remove items in collections you select in Calendar and contact accounts.';
  if (permission.scope === 'offline_access') return 'Let the app renew your session.';
}
