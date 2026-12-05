import {startAuthentication,startRegistration} from '@simplewebauthn/browser';
import {EyeOff,KeyRound,LockKeyhole} from 'lucide-react';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {api} from './web-account';

export type FolderProtection =
  | {kind:'create';name:string;parent:string|null}
  | {kind:'unlock';folder:string;method:'pin'|'passkey'}
  | {kind:'hide';folder:string};

export default function SecureFolderDialog({task,complete,cancel}:{
  task:FolderProtection;complete:(id?:string)=>Promise<void>;cancel:()=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [method,setMethod]=useState<'pin'|'passkey'|null>(null);
  const [busy,setBusy]=useState(false);
  const running=useRef(false);
  const [feedback,setFeedback]=useState('');
  useEffect(()=>{dialog.current?.showModal();},[]);
  const selected=task.kind==='unlock'?task.method:method;
  const title=task.kind==='create'?'Protect this folder':task.kind==='hide'?'Hide this folder':'Unlock secure folder';

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(running.current)return;
    const values=new FormData(event.currentTarget);
    running.current=true;
    setBusy(true);setFeedback('');
    try{
      if(task.kind==='hide'){
        await api('files/secure/hide',{folder:task.folder,phrase:values.get('phrase')});
        await complete();
      }else if(task.kind==='create'){
        let secure;
        if(selected==='pin'){
          const pin=values.get('pin');
          if(pin!==values.get('repeat'))throw new Error('The PINs don’t match.');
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
        if(selected==='pin')await api('files/secure/unlock',{folder,pin:values.get('pin')});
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
  return <dialog ref={dialog} className="xc-intro xc-release-dialog xc-secure-dialog" aria-label={title} onCancel={event=>{
    event.preventDefault();if(!busy)cancel();
  }}>
    <div className="xc-row-head">{task.kind==='hide'?<EyeOff size={20}/>:<LockKeyhole size={20}/>}<h2>{title}</h2></div>
    <form className="xc-stack" onSubmit={event=>void submit(event)}>
      {task.kind==='create'&&<>
        <p>Choose one way to unlock {task.name}. Keep your PIN or folder passkey safe. It is required to recover access to these files.</p>
        <div className="xc-actions" aria-label="Unlock method">
          <button type="button" className={'xc-button '+(method==='pin'?'xc-primary':'xc-secondary')} aria-pressed={method==='pin'} disabled={busy} onClick={()=>setMethod('pin')}><LockKeyhole size={16}/> PIN</button>
          <button type="button" className={'xc-button '+(method==='passkey'?'xc-primary':'xc-secondary')} aria-pressed={method==='passkey'} disabled={busy} onClick={()=>setMethod('passkey')}><KeyRound size={16}/> Folder passkey</button>
        </div>
      </>}
      {task.kind==='hide'?<>
        <p>Type this passphrase in the New folder name field to find this folder again. Its PIN or passkey still unlocks it.</p>
        <label>Folder passphrase<input name="phrase" type="password" autoComplete="new-password" minLength={8} maxLength={160} required autoFocus/></label>
      </>:selected==='pin'?<>
        <label>Folder PIN<input name="pin" type="password" inputMode="numeric" pattern="[0-9]{6,12}" minLength={6} maxLength={12}
          autoComplete={task.kind==='create'?'new-password':'off'} required autoFocus/></label>
        {task.kind==='create'&&<label>Repeat PIN<input name="repeat" type="password" inputMode="numeric" pattern="[0-9]{6,12}" maxLength={12} autoComplete="new-password" required/></label>}
      </>:selected==='passkey'?<p>{task.kind==='create'?'Create a passkey just for this folder.':'Use the passkey registered for this folder.'}</p>:null}
      {feedback&&<p role="alert">{feedback}</p>}
      <div className="xc-actions">
        <button type="button" className="xc-button xc-secondary" disabled={busy} onClick={cancel}>Cancel</button>
        <button className="xc-button xc-primary" disabled={busy||task.kind==='create'&&!selected}>
          {busy?'Working…':task.kind==='hide'?'Hide folder':task.kind==='unlock'?'Unlock folder':'Create secure folder'}
        </button>
      </div>
    </form>
  </dialog>;
}

export async function removeFolderPasskeys(ids:readonly string[]=[]){
  const manager=window.PublicKeyCredential as typeof PublicKeyCredential|undefined;
  if(!manager?.signalUnknownCredential)return;
  await Promise.allSettled(ids.map(credentialId=>manager.signalUnknownCredential({rpId:location.hostname,credentialId})));
}
