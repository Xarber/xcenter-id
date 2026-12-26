// SPDX-License-Identifier: AGPL-3.0-only
import {rekeyPendingUploads,type Store} from './pending-uploads.ts';
import {rekeyDrafts} from './pending-mail.ts';
import {rekeyDirectory} from './pending-directory.ts';
import {rekeyReminders} from './pending-reminders.ts';
import {rekeyPendingEdits} from './pending-edits.ts';

type Binding={id:string;token:string};
// The replacement identity must come from a fresh authenticated account read.
// A matching display name, email or username is never sufficient.
export async function recoverSessionOutbox(
  previous:Binding,next:Binding,storage:(owner:string,token:string)=>Store,
  publish:()=>Promise<void>,
){
  if(previous.id!==next.id||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(next.id)||
    !previous.token||!next.token)throw Error('The saved account does not match.');
  if(next.token===previous.token)return publish();
  const source=storage(next.id,previous.token),target=storage(next.id,next.token);
  return rekeyPendingUploads(next.id,source,target,()=>rekeyPendingEdits(next.id,source,target,()=>
    rekeyReminders(next.id,source,target,()=>rekeyDirectory(next.id,source,target,()=>
      rekeyDrafts(next.id,source,target,publish)))));
}
