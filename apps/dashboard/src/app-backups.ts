import {accountMessage,formatAccountMessage} from './account-locale.ts';

export const backupFileModes = {
  get none(){return accountMessage('uiBackupNoFiles','No files');},
  get all(){return accountMessage('uiBackupEveryFile','All app files');},
  get browseable(){return accountMessage('uiBackupVisibleFiles','Browseable files');},
  get editable(){return accountMessage('uiBackupEditableFiles','Browseable and editable files');},
} as const;
export type BackupFileMode = keyof typeof backupFileModes;
export type BackupSelection = {records:string[]|null;files:BackupFileMode};
export const backupSelectors=(text:string)=>text.split(/[,\n]/).map(value=>value.trim()).filter(Boolean);

export type BackupPolicy = {version:number;restore:boolean;selection:BackupSelection};
export type Backup = {id:string;sha256?:string;version:number;created:number;bytes:number;records:number;files:number;appCreated:boolean;requested:number|null;selection:BackupSelection};
export type Backups = {policy:BackupPolicy|null;allowApp:boolean;snapshots:Backup[]};

export function canRestore(policy:BackupPolicy|null,backup:Backup) {
  return !!policy?.restore&&policy.version===backup.version&&
    JSON.stringify(policy.selection)===JSON.stringify(backup.selection);
}

export function backupContents({records,files}:Pick<Backup,'records'|'files'>){
  const recordCount=records===1?accountMessage('uiOneBackupRecord','1 record')
    :formatAccountMessage('uiMoreBackupRecords',{count:records});
  const fileCount=files===1?accountMessage('uiOneBackupFile','1 file')
    :formatAccountMessage('uiMoreBackupFiles',{count:files});
  return recordCount+' · '+fileCount;
}
