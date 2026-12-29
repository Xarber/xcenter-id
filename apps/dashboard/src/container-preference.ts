// SPDX-License-Identifier: AGPL-3.0-only
import {useAccountSetting,type SavedPreview} from './use-account-setting';
import {accountMessage} from './account-locale';

export const preferencePath='file-container-preferences';
type Preference='showAll'|'developerRecords';
type Input={developer:boolean;offline:boolean;session?:string};
type Request=(data:Partial<Record<Preference,boolean>>|undefined,signal:AbortSignal)=>Promise<unknown>;
export function useContainerPreference({developer,offline,session}:Input,request:Request,preview:SavedPreview){
  const key:Preference=developer?'developerRecords':'showAll';
  const title=developer?accountMessage('uiShowMyAppsRecords',"Show my apps’ records"):accountMessage('uiShowAllAppContainers','Show all app containers');
  const hint=developer?accountMessage('uiDeveloperFilesHint','Browse your own linked apps’ private records and files.'):
    accountMessage('uiIncludePrivateFolders','Include non-browseable app folders that contain data.');
  function read(value:unknown){
    const option=(value as Record<Preference,unknown>|null)?.[key];
    if(typeof option!=='boolean')throw Error(accountMessage('fiPreferenceRetry','Couldn’t refresh this setting.'));
    return option;
  }
  const setting=useAccountSetting<boolean,Partial<Record<Preference,boolean>>>(key,session,offline,preview,read,request);
  return {...setting,title,hint,change:(enabled:boolean)=>enabled===setting.value?undefined:setting.save({[key]:enabled})};
}
