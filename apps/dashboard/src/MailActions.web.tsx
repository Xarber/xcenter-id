// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useId,useRef,useState} from 'react';
import {Archive,ChevronDown,FolderInput,Inbox,Mail,MailOpen,Star,StarOff,Trash2,X} from 'lucide-react';
import {accountMessage} from './account-locale';
import {mailCommands,type MailChange,type MailCommand,type MailFolder,type mailSelection} from './mail-message';

const symbols={
  read:MailOpen,unread:Mail,readState:MailOpen,flag:Star,unflag:StarOff,
  flagState:Star,inbox:Inbox,archive:Archive,move:FolderInput,trash:Trash2,
} as const;

export default function MailActions({selection,folders,folder,single=false,disabled,perform}:{
  selection:ReturnType<typeof mailSelection>;folders:MailFolder[];folder:string;single?:boolean;
  disabled:boolean;perform:(action:MailChange|'delete')=>void;
}){
  const [picker,setPicker]=useState<{id:MailCommand['id'];scope:string}|null>(null);
  const title=useId();
  const dialog=useRef<HTMLDialogElement>(null);
  const trigger=useRef<HTMLButtonElement|null>(null);
  function closePicker(){
    dialog.current?.close();
    setPicker(null);
    trigger.current?.focus({preventScroll:true});
  }
  const commands=mailCommands(selection,folders,folder,single);
  const scope=JSON.stringify([folder,selection.ids]);
  const active=!disabled&&picker?.scope===scope?commands.find(item=>item.id===picker.id):null;
  useEffect(()=>{
    const popup=dialog.current;
    if(active&&popup&&!popup.open)popup.showModal();
    else if(!active&&picker)setPicker(null);
    return ()=>{if(popup?.open)popup.close();};
  },[active?.id,picker]);
  return <div className="xc-message-tools">
    {commands.map(item=>{
      const Icon=symbols[item.id];
      const pick=item.id==='move'||item.choices.length>1;
      return <button type="button" className="xc-mail-tool" key={item.id} aria-label={item.label} title={item.label}
        aria-haspopup={pick?'dialog':undefined} data-action={item.id} disabled={disabled}
        onClick={event=>{
          if(!pick){perform(item.choices[0].change);return;}
          trigger.current=event.currentTarget;
          setPicker({id:item.id,scope});
        }}>
        <Icon size={20} aria-hidden="true"/>{pick&&<ChevronDown size={11} aria-hidden="true"/>}
      </button>;
    })}
    {active&&<dialog ref={dialog} className="xc-intro xc-mail-options" aria-labelledby={title}
      onCancel={event=>{event.preventDefault();closePicker();}}
      onClick={event=>{if(event.target===event.currentTarget)closePicker();}}>
      <div>
        <header><h3 id={title}>{active.label}</h3>
          <button type="button" className="xc-mail-tool" aria-label={accountMessage('cancel','Cancel')} onClick={closePicker}><X size={20}/></button>
        </header>
        {active.choices.map(({change,label,id},i)=>{
          const Icon=symbols[id];
          return <button className="xc-mail-option" type="button" key={i} onClick={()=>{closePicker();perform(change);}}>
            <Icon size={18} aria-hidden="true"/><span>{label}</span>
          </button>;
        })}
      </div>
    </dialog>}
  </div>;
}
