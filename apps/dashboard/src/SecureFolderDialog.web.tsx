import {startAuthentication,startRegistration} from '@simplewebauthn/browser';
import {Eye,EyeOff,KeyRound,LockKeyhole,Pencil,Settings2,Trash2} from 'lucide-react';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {api} from './web-account';

export type FolderSetting = 'pin'|'phrase'|'name'|'delete';

export type FolderProtection =
  | {kind:'create';name:string;parent:string|null}
  | {kind:'unlock';folder:string;method:'pin'|'passkey'}
  | {kind:'settings';folder:string;method:'pin'|'passkey';hidden:boolean;name:string;editing?:FolderSetting};

export default function SecureFolderDialog({task,complete,cancel}:{
  task:FolderProtection;complete:(id?:string, outcome?:'deleted')=>Promise<void>;cancel:()=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [method,setMethod]=useState<'pin'|'passkey'|null>(null);
  const [editing,setEditing]=useState<FolderSetting|null>(task.kind==='settings'?task.editing??null:null);
  const [busy,setBusy]=useState(false);
  const running=useRef(false);
  const [feedback,setFeedback]=useState('');
  useEffect(()=>{dialog.current?.showModal();},[]);
  const selected=task.kind==='unlock'?task.method:method;
  const title=task.kind==='create'?'Protect this folder':task.kind==='settings'?'Secure folder settings':'Unlock secure folder';
  const pinFields=selected==='pin'&&task.kind!=='settings'||editing==='pin';
  const confirmPin=task.kind==='create'||editing==='pin';

  async function perform(values?:FormData){
    if(running.current)return;
    running.current=true;
    setBusy(true);setFeedback('');
    try{
      if(task.kind==='settings'){
        const {folder}=task;
        if(!values)await api('files/secure/unhide',{folder});
        else if(editing==='phrase')await api('files/secure/hide',{folder,phrase:values.get('phrase')});
        else if(editing==='pin'){
          if(values.get('pin')!==values.get('repeat'))throw new Error('The PINs don’t match.');
          await api('files/secure/pin',{folder,pin:values.get('pin')});
        }else if(editing==='name'){
          await api('files/folders/'+folder,{name:values.get('name')},'PATCH');
        }else if(editing==='delete'){
          const result=await api('files/folders/'+folder+'?recursive=1',{},'DELETE');
          void removeFolderPasskeys(result.folderCredentials).catch(()=>{});
          await complete(undefined,'deleted');
          return;
        }else return;
        await complete();
      }else if(task.kind==='create'){
        let secure;
        if(selected==='pin'){
          const pin=values?.get('pin');
          if(pin!==values?.get('repeat'))throw new Error('The PINs don’t match.');
          secure={method:selected,pin};
        }else if(selected==='passkey'){
          const {options,ticket}=await api('files/secure/enroll',{});
          const response=await startRegistration({optionsJSON:options});
          secure={method:selected,ticket,response};
        }else return;
        const {id}=await api('files/folders',{name:task.name,folder:task.parent,secure});
        await complete(id);
      }else{
        const {folder}=task;
        if(selected==='pin')await api('files/secure/unlock',{folder,pin:values?.get('pin')});
        else{
          const {options,ticket}=await api('files/secure/options',{folder});
          const response=await startAuthentication({optionsJSON:options});
          await api('files/secure/unlock',{folder,ticket,response});
        }
        await complete();
      }
    }catch(error){
      setFeedback(error instanceof Error?(error.name==='NotAllowedError'?'Passkey request canceled.':error.message):'Could not complete the request.');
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
      {task.kind==='create'&&<>
        <p>Choose one way to unlock {task.name}. Keep your PIN or folder passkey safe. It is required to recover access to these files.</p>
        <div className="xc-actions" aria-label="Unlock method">
          <button type="button" className={'xc-button '+(method==='pin'?'xc-primary':'xc-secondary')} aria-pressed={method==='pin'} disabled={busy} onClick={()=>setMethod('pin')}><LockKeyhole size={16}/> PIN</button>
          <button type="button" className={'xc-button '+(method==='passkey'?'xc-primary':'xc-secondary')} aria-pressed={method==='passkey'} disabled={busy} onClick={()=>setMethod('passkey')}><KeyRound size={16}/> Folder passkey</button>
        </div>
      </>}
      {task.kind==='settings'&&!editing&&<div className="xc-actions">
        {task.hidden?<><button type="button" className="xc-button xc-secondary" disabled={busy} onClick={()=>void perform()}><Eye size={16}/> Unhide folder</button>
          <button type="button" className="xc-button xc-secondary" disabled={busy} onClick={()=>setEditing('phrase')}>Change passphrase</button></>:
          <button type="button" className="xc-button xc-secondary" disabled={busy} onClick={()=>setEditing('phrase')}><EyeOff size={16}/> Hide folder</button>}
        {task.method==='pin'&&<button type="button" className="xc-button xc-secondary" disabled={busy} onClick={()=>setEditing('pin')}><KeyRound size={16}/> Change PIN</button>}
        <button type="button" className="xc-button xc-secondary" disabled={busy} onClick={()=>setEditing('name')}><Pencil size={16}/> Rename folder</button>
        <button type="button" className="xc-button xc-secondary" disabled={busy} onClick={()=>setEditing('delete')}><Trash2 size={16}/> Delete folder</button>
      </div>}
      {task.kind==='settings'&&editing==='name'?
        <label>Folder name<input name="name" defaultValue={task.name} maxLength={160} required autoFocus/></label>:
      task.kind==='settings'&&editing==='delete'?
        <p>Permanently delete {task.name} and everything inside it?</p>:
      editing==='phrase'?<>
        <p>Type this passphrase in the New folder name field to find this folder again. Its PIN or passkey still unlocks it.</p>
        <label>Folder passphrase<input name="phrase" type="password" autoComplete="new-password" minLength={8} maxLength={160} required autoFocus/></label>
      </>:pinFields?<>
        <label>{editing==='pin'?'New folder PIN':'Folder PIN'}<input name="pin" type="password" inputMode="numeric" pattern="[0-9]{4,12}" minLength={4} maxLength={12}
          aria-describedby="secure-pin-length" autoComplete={confirmPin?'new-password':'off'} required autoFocus/></label>
        <small id="secure-pin-length">Use 4–12 digits. Six or more is recommended.</small>
        {confirmPin&&<label>Repeat PIN<input name="repeat" type="password" inputMode="numeric" pattern="[0-9]{4,12}" maxLength={12} autoComplete="new-password" required/></label>}
      </>:selected==='passkey'?<p>{task.kind==='create'?'Create a passkey just for this folder.':'Use the passkey registered for this folder.'}</p>:null}
      {feedback&&<p role="alert">{feedback}</p>}
      <div className="xc-actions">
        <button type="button" className="xc-button xc-secondary" disabled={busy} onClick={editing?()=>{setEditing(null);setFeedback('');}:cancel}>
          {editing?'Back':task.kind==='settings'?'Done':'Cancel'}
        </button>
        {(task.kind!=='settings'||editing)&&<button className="xc-button xc-primary" disabled={busy||task.kind==='create'&&!selected}>
          {busy?'Working…':editing==='delete'?'Permanently delete folder':task.kind==='settings'?'Save changes':task.kind==='unlock'?'Unlock folder':'Create secure folder'}
        </button>}
      </div>
    </form>
  </dialog>;
}

export async function removeFolderPasskeys(ids:readonly string[]=[]){
  const manager=window.PublicKeyCredential as typeof PublicKeyCredential|undefined;
  if(!manager?.signalUnknownCredential)return;
  await Promise.allSettled(ids.map(credentialId=>manager.signalUnknownCredential({rpId:location.hostname,credentialId})));
}
