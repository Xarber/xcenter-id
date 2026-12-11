import type {ComponentProps} from 'react';
import type {Ionicons} from '@expo/vector-icons';
export function nativeActionIcon(label:string):ComponentProps<typeof Ionicons>['name']{
  const value=label.toLowerCase();
  if(/delete|remove|revoke|unlink/.test(value))return 'trash-outline';
  if(/cancel|close|decline/.test(value))return 'close-outline';
  if(/authenticate|passkey|secure|pin/.test(value))return 'lock-closed-outline';
  if(/unhide|hide/.test(value))return value.startsWith('unhide')?'eye-outline':'eye-off-outline';
  if(/rename|edit|change/.test(value))return 'pencil-outline';
  if(/move/.test(value))return 'folder-open-outline';
  if(/download/.test(value))return 'download-outline';
  if(/share|forward/.test(value))return 'share-outline';
  if(/save|confirm|approve|accept|select|turn on/.test(value))return 'checkmark-outline';
  if(/upload|attach/.test(value))return 'cloud-upload-outline';
  if(/create|new|add/.test(value))return 'add-outline';
  if(/search/.test(value))return 'search-outline';
  if(/refresh|load more/.test(value))return 'refresh-outline';
  if(/reply|send/.test(value))return 'send-outline';
  if(/sign out/.test(value))return 'log-out-outline';
  if(/sign in/.test(value))return 'log-in-outline';
  if(/archive/.test(value))return 'archive-outline';
  if(/flag/.test(value))return 'flag-outline';
  if(/mail|email/.test(value))return 'mail-outline';
  if(/back|previous/.test(value))return 'chevron-back-outline';
  if(/next/.test(value))return 'chevron-forward-outline';
  if(/photo|library/.test(value))return 'images-outline';
  if(/folder|files/.test(value))return 'folder-outline';
  return 'chevron-forward-outline';
}
