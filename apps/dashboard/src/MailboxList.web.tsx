import {accountMessage,formatAccountMessage} from './account-locale';
import Skeleton from './Skeleton.web';
import {useState,type FormEvent} from 'react';
import {Archive,BadgeCheck,FileText,Folder,Inbox,Mail,Paperclip,RefreshCw,Search,Send,ShieldAlert,ShieldCheck,Star,Trash2,UserRound} from 'lucide-react';

import type {MailChange,MailSummary,MailboxResult} from './mail-message';
export type {MailFolder,MailSummary,MailboxResult,MailChange} from './mail-message';
const builtIn={INBOX:['Inbox',Inbox],Archive:['Archive',Archive],Sent:['Sent',Send],Drafts:['Drafts',FileText],Junk:['Junk',ShieldAlert],Trash:['Trash',Trash2],'*':['All mail',Mail]} as const;
export const folderLabel=(name:string)=>Object.hasOwn(builtIn,name)?builtIn[name as keyof typeof builtIn][0]:name;
const date=(value:number)=>new Date(value).toLocaleDateString(undefined,{month:'short',day:'numeric'});

export function MailboxList({offline=false,folder,data,loading,busy,offset,onFolder,onQuery,onOffset,onRefresh,onOpen,onChange,onDelete,onFolderEdit,failure}:{
  offline?:boolean;folder:string;data:MailboxResult|null;loading:boolean;busy:boolean;offset:number;failure:string;
  onFolder:(name:string)=>void;onQuery:(query:Record<string,string>)=>void;onOffset:(offset:number)=>void;onRefresh:()=>void;
  onOpen:(item:MailSummary)=>void;onChange:(ids:string[],change:MailChange)=>Promise<boolean>;onDelete:(ids:string[])=>Promise<boolean>;
  onFolderEdit:(action:'create'|'rename'|'delete',name:string,next?:string)=>Promise<boolean>;
}){
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState('all');
  const [sort,setSort]=useState('newest');
  const [selected,setSelected]=useState<string[]>([]);
  const [folderForm,setFolderForm]=useState<'create'|'rename'|null>(null);
  const [folderName,setFolderName]=useState('');
  const folders=data?.folders??Object.keys(builtIn).filter(name=>name!=='*').map(name=>({name,total:0,unread:0}));
  const messages=data?.messages??[];
  const selection=messages.filter(item=>selected.includes(item.id)).map(item=>item.id);
  const disabled=busy||loading;
  const custom=!Object.hasOwn(builtIn,folder);
  function search(event:FormEvent){
    event.preventDefault();
    setSelected([]);
    onQuery({q:query.trim(),filter,sort});
  }
  async function editFolder(event:FormEvent){
    event.preventDefault();
    if(folderForm&&await onFolderEdit(folderForm,folderForm==='create'?folderName.trim():folder,folderName.trim()))setFolderForm(null);
  }
  async function change(action:MailChange){
    if(await onChange(selection,action))setSelected([]);
  }
  return <div className="xc-mail-layout">
    <nav className="xc-mail-folders" aria-label={accountMessage('nfMailFolders',"Mail folders")}>
      {[...folders,{name:'*',total:0,unread:0}].map(({name,unread})=>{
        const Icon=Object.hasOwn(builtIn,name)?builtIn[name as keyof typeof builtIn][1]:Folder;
        return <button key={name} type="button" className="xc-mail-folder" aria-current={folder===name?'page':undefined} onClick={()=>{setSelected([]);setFolderForm(null);onFolder(name);}}><Icon size={17}/><span>{folderLabel(name)}</span>{unread>0&&<small aria-label={formatAccountMessage('nfUnreadCount',{count:unread})}>{unread}</small>}</button>;
      })}
      <button type="button" disabled={offline} className="xc-mail-folder" onClick={()=>{setFolderName('');setFolderForm('create');}}><Folder size={17}/> {accountMessage('fiNewFolder',"New folder")}</button>
    </nav>
    <div className="xc-mail-list-pane">
      <header className="xc-mail-pane-title"><h3>{folderLabel(folder)}</h3><div className="xc-actions">
        {custom&&!offline&&<><button className="xc-button xc-secondary" onClick={()=>{setFolderName(folder);setFolderForm('rename');}}>{accountMessage('pkRename',"Rename")}</button>
          <button className="xc-button xc-secondary" disabled={disabled||folders.find(item=>item.name===folder)?.total!==0} onClick={()=>void onFolderEdit('delete',folder)}>{accountMessage('nfDeleteEmptyFolder',"Delete empty folder")}</button></>}
        <button type="button" className="xc-button xc-secondary" aria-label={accountMessage('uiRefreshMail',"Refresh mail")} disabled={disabled} onClick={onRefresh}><RefreshCw size={17}/></button>
      </div></header>
      {!offline&&folderForm&&<form className="xc-mail-search" onSubmit={editFolder}>
        <input aria-label={accountMessage('fiFolderName',"Folder name")} autoFocus maxLength={120} required value={folderName} onChange={event=>setFolderName(event.target.value)} />
        <button className="xc-button xc-primary" disabled={disabled}>{folderForm==='create'?accountMessage('uiCreateFolder',"Create folder"):accountMessage('fiSaveName',"Save name")}</button>
        <button type="button" className="xc-button xc-secondary" onClick={()=>setFolderForm(null)}>{accountMessage('cancel',"Cancel")}</button>
      </form>}
      <form className="xc-mail-search" role="search" onSubmit={search}>
        <input type="search" maxLength={200} placeholder={accountMessage('nfSearchMail',"Search mail")} aria-label={accountMessage('nfSearchMail',"Search mail")} value={query} onChange={event=>setQuery(event.target.value)}/>
        <button className="xc-button xc-secondary" aria-label={accountMessage('search',"Search")} disabled={disabled}><Search size={17}/></button>
        <select aria-label={accountMessage('uiFilterMessages',"Filter messages")} value={filter} onChange={event=>{setFilter(event.target.value);setSelected([]);onQuery({q:query.trim(),filter:event.target.value,sort});}}>
          <option value="all">{accountMessage('uiAll',"All")}</option><option value="unread">{accountMessage('nfUnread',"Unread")}</option><option value="read">{accountMessage('nfRead',"Read")}</option><option value="flagged">{accountMessage('nfFlagged',"Flagged")}</option><option value="attachments">{accountMessage('nfAttachments',"Attachments")}</option>
        </select>
        <select aria-label={accountMessage('uiSortMessages',"Sort messages")} value={sort} onChange={event=>{setSort(event.target.value);setSelected([]);onQuery({q:query.trim(),filter,sort:event.target.value});}}>
          <option value="newest">{accountMessage('nfNewest',"Newest first")}</option><option value="oldest">{accountMessage('nfOldest',"Oldest first")}</option><option value="subject">{accountMessage('subject',"Subject")}</option><option value="sender">{accountMessage('nfSender',"Sender")}</option><option value="size">{accountMessage('lvSize',"Size")}</option>
        </select>
      </form>
      {!offline&&messages.length>0&&<div className="xc-mail-selection">
        <label><input type="checkbox" checked={selection.length===messages.length} onChange={event=>setSelected(event.target.checked?messages.map(item=>item.id):[])}/> {selection.length?formatAccountMessage('fiSelectedOther',{count:selection.length}):accountMessage('nfSelectAll',"Select all")}</label>
        {selection.length>0&&<div className="xc-actions">
          <button className="xc-button xc-secondary" disabled={disabled} onClick={()=>void change({action:'read',enabled:true})}>{accountMessage('nfMarkRead',"Mark read")}</button>
          <button className="xc-button xc-secondary" disabled={disabled} onClick={()=>void change({action:'read',enabled:false})}>{accountMessage('nfMarkUnread',"Mark unread")}</button>
          <button className="xc-button xc-secondary" disabled={disabled} onClick={()=>void change({action:'flagged',enabled:true})}>{accountMessage('nfFlag',"Flag")}</button>
          <button className="xc-button xc-secondary" disabled={disabled} onClick={()=>void change({action:'flagged',enabled:false})}>{accountMessage('nfUnflag',"Unflag")}</button>
          <button className="xc-button xc-secondary" disabled={disabled} onClick={()=>void change({action:'move',folder:folder==='Archive'?'INBOX':'Archive'})}>{folder==='Archive'?accountMessage('nfMoveToInbox',"Move to Inbox"):accountMessage('nfArchive',"Archive")}</button>
          <button className="xc-button xc-secondary" disabled={disabled} onClick={()=>folder==='Trash'?void onDelete(selection).then(ok=>{if(ok)setSelected([]);}):void change({action:'move',folder:'Trash'})}>{folder==='Trash'?accountMessage('nfDeletePermanently',"Delete permanently"):accountMessage('nfMoveToTrash',"Move to Trash")}</button>
          <select aria-label={accountMessage('uiMoveSelectedMessagesTo',"Move selected messages to")} value="" disabled={disabled} onChange={event=>{if(event.target.value)void change({action:'move',folder:event.target.value});}}><option value="">{accountMessage('nfMoveTo',"Move to…")}</option>{folders.filter(item=>item.name!==folder&&item.name!=='Drafts'&&item.name!=='Sent').map(item=><option key={item.name} value={item.name}>{folderLabel(item.name)}</option>)}</select>
        </div>}
      </div>}
      {failure?<p role="alert">{failure}</p>:loading&&!data?<Skeleton kind="mail" count={6} card={false} label={accountMessage('uiLoadingMail',"Loading mail")}/>:!messages.length?<p className="xc-empty">{query||filter!=='all'?accountMessage('uiNoMessagesMatchTheseFilters',"No messages match these filters."):formatAccountMessage('uiMailboxEmptyName',{name:folderLabel(folder)})+'.'}</p>:null}
      <ul className="xc-mail-list" aria-busy={loading}>
        {messages.map(item=>{
          const unread=!item.flags.includes('\\Seen');
          const subject=item.subject||'(No subject)';
          return <li className={unread?'xc-mail-row xc-mail-unread':'xc-mail-row'} key={item.id}>
            <input type="checkbox" aria-label={formatAccountMessage('uiSelectName',{name:subject})} checked={!offline&&selected.includes(item.id)} disabled={offline||disabled} onChange={event=>setSelected(current=>event.target.checked?[...current,item.id]:current.filter(id=>id!==item.id))}/>
            <button type="button" className="xc-mail-open" onClick={()=>onOpen(item)}>
              <span className="xc-avatar" aria-hidden="true"><UserRound size={17}/></span>
              <span className="xc-mail-lines"><span className="xc-mail-address">{folder==='Sent'||folder==='Drafts'?item.to||accountMessage('uiNoRecipientLabel','No recipient'):item.from||accountMessage('nfUnknownSender','Unknown sender')}{item.badges?.verified&&<BadgeCheck size={15} aria-label={accountMessage('nfVerifiedSender',"Verified sender")}/>}{item.badges?.admin&&<ShieldCheck size={15} aria-label={accountMessage('nfAdministrator',"Administrator")}/>}</span>
                <span className="xc-mail-subject">{unread&&<span className="xc-mail-dot" aria-label={accountMessage('nfUnread',"Unread")}/>}{subject}</span><span className="xc-mail-snippet">{item.preview}</span>
              </span>
              <span className="xc-mail-indicators"><time dateTime={new Date(item.received).toISOString()}>{date(item.received)}</time><span>{item.flags.includes('\\Flagged')&&<Star size={15} aria-label={accountMessage('nfFlagged',"Flagged")}/>}{item.hasAttachments&&<Paperclip size={15} aria-label={accountMessage('uiHasAttachments',"Has attachments")}/>}</span></span>
            </button>
          </li>;
        })}
      </ul>
      {data&&(offset>0||data.nextOffset!==null)&&<footer className="xc-mail-pagination">
        <button className="xc-button xc-secondary" disabled={!offset||disabled} onClick={()=>{setSelected([]);onOffset(offset-50);}}>{accountMessage('lvPrevious',"Previous")}</button>
        <span>{Math.min(offset+1,data.total)}–{Math.min(offset+messages.length,data.total)} of {data.total}</span>
        <button className="xc-button xc-secondary" disabled={data.nextOffset===null||disabled} onClick={()=>{setSelected([]);onOffset(data.nextOffset??offset);}}>{accountMessage('lvNext',"Next")}</button>
      </footer>}
    </div>
  </div>;
}
