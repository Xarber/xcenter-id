import {accountMessage,localizedProblem} from './account-locale';
import {desktopFolderApproval,isDesktop} from './desktop-approval.web';
import {startAuthentication,startRegistration} from '@simplewebauthn/browser';
import {ChevronRight,Eye,EyeOff,KeyRound,LockKeyhole,LockKeyholeOpen,Pencil,Settings2,Trash2} from 'lucide-react';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {api} from './web-account';
import {signalRevokedCredentials} from './passkey-signals';
import type {LibraryKind} from './media-library';

export type FolderSetting = 'type'|'method'|'regular'|'phrase'|'name'|'delete';

export type FolderProtection =
  | {kind:'create';name:string;parent:string|null;folderKind?:LibraryKind}
  | {kind:'unlock';folder:string;method:'pin'|'passkey'}
  | {kind:'settings';folder:string;method?:'pin'|'passkey';hidden:boolean;name:string;folderKind?:LibraryKind;convertError?:string;editing?:FolderSetting};

export default function SecureFolderDialog({task,complete,cancel}:{
  task:FolderProtection;complete:(id?:string, outcome?:'deleted',cleanupNotice?:string)=>Promise<void>;cancel:()=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [method,setMethod]=useState<'pin'|'passkey'|null>(null);
  const [editing,setEditing]=useState<FolderSetting|null>(task.kind==='settings'?task.editing??null:null);
  const [busy,setBusy]=useState(false);
  const running=useRef(false);
  const [feedback,setFeedback]=useState('');
  useEffect(()=>{dialog.current?.showModal();},[]);
  const selected=task.kind==='unlock'?task.method:method;
  const title=task.kind==='create'?'Protect this folder':task.kind==='settings'?(task.method?'Secure folder settings':'Folder settings'):'Unlock secure folder';
  const choosingLock=task.kind==='create'||editing==='method';
  const pinFields=selected==='pin'&&(task.kind!=='settings'||choosingLock);
  const confirmPin=choosingLock;

  async function credentials(values:FormData|undefined,folder?:string){
    if(selected==='pin'){
      const pin=values?.get('pin');
      if(pin!==values?.get('repeat'))throw new Error('The PINs don’t match.');
      return {method:selected,pin};
    }
    if(isDesktop){const result=await desktopFolderApproval('desktop-enroll',folder);return result.registration;}
    const {options,ticket}=await api('files/secure/enroll',folder?{folder}:{});
    return {method:'passkey',ticket,response:await startRegistration({optionsJSON:options})};
  }

  async function perform(values?:FormData){
    if(running.current||choosingLock&&!selected)return;
    running.current=true;
    setBusy(true);setFeedback('');
    try{
      if(task.kind==='settings'){
        const {folder}=task;
        let cleanupNotice:string|undefined;
        if(!values)await api('files/secure/unhide',{folder});
        else if(editing==='type')await api('files/folders/'+folder,{kind:task.folderKind?'regular':'library'},'PATCH');
        else if(editing==='phrase')await api('files/secure/hide',{folder,phrase:values.get('phrase')});
        else if(editing==='method'||editing==='regular'){
          const lock=editing==='regular'?{method:'regular'}:await credentials(values,folder);
          const result=await api('files/secure/configure',{folder,...lock});
          if(!await removeFolderPasskeys(result.folderCredentials,result.credentialCleanup))cleanupNotice='Folder passkey revoked. Remove its saved copy in your password manager if it remains visible.';
        }else if(editing==='name'){
          await api('files/folders/'+folder,{name:values.get('name')},'PATCH');
        }else if(editing==='delete'){
          const result=await api('files/folders/'+folder+'?recursive=1',{},'DELETE');
          if(!await removeFolderPasskeys(result.folderCredentials,result.credentialCleanup))cleanupNotice='Folder passkey revoked. Remove its saved copy in your password manager if it remains visible.';
          await complete(undefined,'deleted',cleanupNotice);
          return;
        }else return;
        await complete(undefined,undefined,cleanupNotice);
      }else if(task.kind==='create'){
        if(!selected)return;
        const secure=await credentials(values);
        const {id}=await api('files/folders',{name:task.name,folder:task.parent,kind:task.folderKind,secure});
        await complete(id);
      }else{
        const {folder}=task;
        if(selected==='pin')await api('files/secure/unlock',{folder,pin:values?.get('pin')});
        else if(isDesktop)await desktopFolderApproval('desktop-request',folder);
        else{
          const {options,ticket}=await api('files/secure/options',{folder});
          const response=await startAuthentication({optionsJSON:options});
          await api('files/secure/unlock',{folder,ticket,response});
        }
        await complete();
      }
    }catch(error){
      setFeedback(error instanceof Error?(error.name==='NotAllowedError'?localizedProblem('Passkey request canceled.'):localizedProblem(error.message)):'Could not complete the request.');
    }finally{running.current=false;setBusy(false);}
  }
  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    void perform(new FormData(event.currentTarget));
  }
  return <dialog ref={dialog} className="xc-intro xc-release-dialog xc-secure-dialog" aria-label={title} onCancel={event=>{
    event.preventDefault();if(!busy)cancel();
  }}>
    <div className="xc-row-head">{task.kind==='settings'?<Settings2 size={20}/>:<LockKeyhole size={20}/>}<h2>{title}</h2></div>
    <form className="xc-stack" onSubmit={submit}>
      {choosingLock&&<>
        {task.kind==='create'&&<p>{accountMessage('uiChooseOneWayToUnlock',"Choose one way to unlock")} {task.name}{accountMessage('uiKeepYourPINOrFolderPasskeySafe',". Keep your PIN or folder passkey safe.")}</p>}
        {task.kind==='settings'&&!task.method&&<p>{accountMessage('uiSecureFolderAccessLoss',"Apps will lose access to this folder’s files, and existing file shares will be revoked.")}</p>}
        <div className="xc-actions" aria-label={accountMessage('uiUnlockMethod',"Unlock method")}>
          <button type="button" className={'xc-button '+(method==='pin'?'xc-primary':'xc-secondary')} aria-pressed={method==='pin'} disabled={busy} onClick={()=>setMethod('pin')}><LockKeyhole size={16}/> PIN</button>
          <button type="button" className={'xc-button '+(method==='passkey'?'xc-primary':'xc-secondary')} aria-pressed={method==='passkey'} disabled={busy} onClick={()=>setMethod('passkey')}><KeyRound size={16}/> {accountMessage('uiFolderPasskey',"Folder passkey")}</button>
        </div>
      </>}
      {task.kind==='settings'&&!editing&&<ul className="xc-secure-settings-list">
        {task.method&&<>
          <li><button type="button" disabled={busy} onClick={()=>task.hidden?void perform():setEditing('phrase')}>
            {task.hidden?<Eye size={18}/>:<EyeOff size={18}/>}<span>{task.hidden?accountMessage('nfUnhideFolder',"Unhide folder"):accountMessage('nfHideFolder',"Hide folder")}</span><ChevronRight size={16}/>
          </button></li>
          {task.hidden&&<li><button type="button" disabled={busy} onClick={()=>setEditing('phrase')}>
            <KeyRound size={18}/><span>{accountMessage('uiChangePassphrase',"Change passphrase")}</span><ChevronRight size={16}/>
          </button></li>}
        </>}
        <li><button type="button" disabled={busy} onClick={()=>{setMethod(null);setEditing('method');}}>
          <LockKeyhole size={18}/><span>{task.method?accountMessage('nfChangeLock',"Change PIN / Passkey"):accountMessage('uiMakeSecure',"Make secure")}</span><ChevronRight size={16}/>
        </button></li>
        <li><button type="button" disabled={busy} onClick={()=>setEditing('name')}>
          <Pencil size={18}/><span>{accountMessage('nfRenameFolder',"Rename folder")}</span><ChevronRight size={16}/>
        </button></li>
        {task.method&&<li><button type="button" disabled={busy} onClick={()=>setEditing('regular')}>
          <LockKeyholeOpen size={18}/><span>{accountMessage('uiMakeRegular',"Make regular")}</span><ChevronRight size={16}/>
        </button></li>}
        <li>
          <button type="button" disabled={!task.folderKind&&!!task.convertError} title={!task.folderKind?task.convertError:undefined} onClick={()=>setEditing('type')}>
            <Settings2 size={18}/><span>{task.kind==='settings'&&task.folderKind?accountMessage('nfConvertRegular',"Convert to regular folder"):accountMessage('nfConvertLibrary',"Convert to library")}</span><ChevronRight size={16}/>
          </button>
          {task.kind==='settings'&&!task.folderKind&&!!task.convertError&&<small className="xc-error-footprint" role="note">{task.convertError}</small>}
        </li>
        <li><button type="button" className="xc-secure-delete" disabled={busy} onClick={()=>setEditing('delete')}>
          <Trash2 size={18}/><span>{accountMessage('nfDeleteFolder',"Delete folder")}</span><ChevronRight size={16}/>
        </button></li>
      </ul>}
      {editing==='type'&&<p>{accountMessage('uiLibraryConversionHint',"Original files and folder protection are preserved. Libraries adapt to the file type inside and cannot contain subfolders.")}</p>}
      {editing==='regular'&&<p>{accountMessage('uiDisableFolderLockHint',"Apps with file access can reach files outside secure folders. Secure parent folders and subfolders keep their locks.")}</p>}
      {task.kind==='settings'&&editing==='name'?
        <label>{accountMessage('fiFolderName',"Folder name")}<input name="name" defaultValue={task.name} maxLength={160} required autoFocus/></label>:
      task.kind==='settings'&&editing==='delete'?
        <p>{accountMessage('uiPermanentlyDelete',"Permanently delete")} {task.name} {accountMessage('uiAndEverythingInsideIt',"and everything inside it?")}</p>:
      editing==='phrase'?<>
        <p>{accountMessage('uiHiddenPassphraseHint',"Type this passphrase in the New folder name field to find this folder again. Its PIN or passkey still unlocks it.")}</p>
        <label>{accountMessage('nfFolderPassphrase',"Folder passphrase")}<input name="phrase" type="password" autoComplete="new-password" minLength={8} maxLength={160} required autoFocus/></label>
      </>:pinFields?<>
        <label>{editing==='method'?accountMessage('uiNewFolderPIN',"New folder PIN"):accountMessage('nfFolderPin',"Folder PIN")}<input name="pin" type="password" inputMode="numeric" pattern="[0-9]{4,12}" minLength={4} maxLength={12}
          aria-describedby="secure-pin-length" autoComplete={confirmPin?'new-password':'off'} required autoFocus/></label>
        <small id="secure-pin-length">{accountMessage('nfPinHelp',"Use 4–12 digits. Six or more is recommended.")}</small>
        {confirmPin&&<label>{accountMessage('uiRepeatPIN',"Repeat PIN")}<input name="repeat" type="password" inputMode="numeric" pattern="[0-9]{4,12}" maxLength={12} autoComplete="new-password" required/></label>}
      </>:selected==='passkey'&&(choosingLock||task.kind==='unlock')?
        <p>{choosingLock?accountMessage('uiCreateAPasskeyJustForThisFolder',"Create a passkey just for this folder."):accountMessage('uiUseThePasskeyRegisteredForThisFolder',"Use the passkey registered for this folder.")}</p>:null}
      {feedback&&<p role="alert">{feedback}</p>}
      <div className="xc-actions">
        <button type="button" className="xc-button xc-secondary" disabled={busy} onClick={editing?()=>{setEditing(null);setFeedback('');}:cancel}>
          {editing?accountMessage('shBack',"Back"):task.kind==='settings'?accountMessage('naDone',"Done"):accountMessage('cancel',"Cancel")}
        </button>
        {(task.kind!=='settings'||editing)&&<button className="xc-button xc-primary" disabled={busy||choosingLock&&!selected}>
          {busy?accountMessage('uiWorking',"Working…"):editing==='delete'?accountMessage('uiPermanentlyDeleteFolder',"Permanently delete folder"):editing==='regular'?accountMessage('uiMakeRegular',"Make regular"):task.kind==='settings'?accountMessage('uiSaveChanges',"Save changes"):task.kind==='unlock'?accountMessage('uiUnlockFolder',"Unlock folder"):accountMessage('uiCreateSecureFolder',"Create secure folder")}
        </button>}
      </div>
    </form>
  </dialog>;
}

export async function removeFolderPasskeys(ids:readonly string[]=[],receipt?:string){
  const manager=window.PublicKeyCredential as typeof PublicKeyCredential|undefined;
  if(!ids.length)return true;
  if(/\bXCenterIDDesktop\//.test(navigator.userAgent)&&receipt&&/^[A-Za-z0-9_-]{43}$/.test(receipt)){
    window.open('/passkey-cleanup#'+receipt,'_blank','noopener');
    return true;
  }
  return signalRevokedCredentials(manager,location.hostname,ids);
}
