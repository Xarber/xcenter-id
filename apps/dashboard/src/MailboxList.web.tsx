import {useState,type FormEvent} from 'react';
import {Archive,BadgeCheck,FileText,Folder,Inbox,Mail,Paperclip,RefreshCw,Search,Send,ShieldAlert,ShieldCheck,Star,Trash2,UserRound} from 'lucide-react';

export type MailFolder={name:string;total:number;unread:number};
export type MailSummary={id:string;folder:string;flags:string[];received:number;size:number;subject:string;from:string;to:string;preview:string;hasAttachments:boolean;badges?:{verified:boolean;admin:boolean}};
export type MailboxResult={messages:MailSummary[];total:number;nextOffset:number|null;folders:MailFolder[]};
export type MailChange={action:'move';folder:string}|{action:'read'|'flagged';enabled:boolean};
const builtIn={INBOX:['Inbox',Inbox],Archive:['Archive',Archive],Sent:['Sent',Send],Drafts:['Drafts',FileText],Junk:['Junk',ShieldAlert],Trash:['Trash',Trash2],'*':['All mail',Mail]} as const;
export const folderLabel=(name:string)=>Object.hasOwn(builtIn,name)?builtIn[name as keyof typeof builtIn][0]:name;
const date=(value:number)=>new Date(value).toLocaleDateString(undefined,{month:'short',day:'numeric'});

export function MailboxList({folder,data,loading,busy,offset,onFolder,onQuery,onOffset,onRefresh,onOpen,onChange,onDelete,onFolderEdit,failure}:{
  folder:string;data:MailboxResult|null;loading:boolean;busy:boolean;offset:number;failure:string;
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
    <nav className="xc-mail-folders" aria-label="Mail folders">
      {[...folders,{name:'*',total:0,unread:0}].map(({name,unread})=>{
        const Icon=Object.hasOwn(builtIn,name)?builtIn[name as keyof typeof builtIn][1]:Folder;
        return <button key={name} type="button" className="xc-mail-folder" aria-current={folder===name?'page':undefined} onClick={()=>{setSelected([]);setFolderForm(null);onFolder(name);}}><Icon size={17}/><span>{folderLabel(name)}</span>{unread>0&&<small aria-label={unread+' unread'}>{unread}</small>}</button>;
      })}
      <button type="button" className="xc-mail-folder" onClick={()=>{setFolderName('');setFolderForm('create');}}><Folder size={17}/> New folder</button>
    </nav>
    <div className="xc-mail-list-pane">
      <header className="xc-mail-pane-title"><h3>{folderLabel(folder)}</h3><div className="xc-actions">
        {custom&&<><button className="xc-button xc-secondary" onClick={()=>{setFolderName(folder);setFolderForm('rename');}}>Rename</button>
          <button className="xc-button xc-secondary" disabled={disabled||folders.find(item=>item.name===folder)?.total!==0} onClick={()=>void onFolderEdit('delete',folder)}>Delete empty folder</button></>}
        <button type="button" className="xc-button xc-secondary" aria-label="Refresh mail" disabled={disabled} onClick={onRefresh}><RefreshCw size={17}/></button>
      </div></header>
      {folderForm&&<form className="xc-mail-search" onSubmit={editFolder}>
        <input aria-label="Folder name" autoFocus maxLength={120} required value={folderName} onChange={event=>setFolderName(event.target.value)} />
        <button className="xc-button xc-primary" disabled={disabled}>{folderForm==='create'?'Create folder':'Save name'}</button>
        <button type="button" className="xc-button xc-secondary" onClick={()=>setFolderForm(null)}>Cancel</button>
      </form>}
      <form className="xc-mail-search" role="search" onSubmit={search}>
        <input type="search" maxLength={200} placeholder="Search mail" aria-label="Search mail" value={query} onChange={event=>setQuery(event.target.value)}/>
        <button className="xc-button xc-secondary" aria-label="Search" disabled={disabled}><Search size={17}/></button>
        <select aria-label="Filter messages" value={filter} onChange={event=>{setFilter(event.target.value);setSelected([]);onQuery({q:query.trim(),filter:event.target.value,sort});}}>
          <option value="all">All</option><option value="unread">Unread</option><option value="read">Read</option><option value="flagged">Flagged</option><option value="attachments">Attachments</option>
        </select>
        <select aria-label="Sort messages" value={sort} onChange={event=>{setSort(event.target.value);setSelected([]);onQuery({q:query.trim(),filter,sort:event.target.value});}}>
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="subject">Subject</option><option value="sender">Sender</option><option value="size">Size</option>
        </select>
      </form>
      {messages.length>0&&<div className="xc-mail-selection">
        <label><input type="checkbox" checked={selection.length===messages.length} onChange={event=>setSelected(event.target.checked?messages.map(item=>item.id):[])}/> {selection.length?selection.length+' selected':'Select all'}</label>
        {selection.length>0&&<div className="xc-actions">
          <button className="xc-button xc-secondary" disabled={disabled} onClick={()=>void change({action:'read',enabled:true})}>Mark read</button>
          <button className="xc-button xc-secondary" disabled={disabled} onClick={()=>void change({action:'read',enabled:false})}>Mark unread</button>
          <button className="xc-button xc-secondary" disabled={disabled} onClick={()=>void change({action:'flagged',enabled:true})}>Flag</button>
          <button className="xc-button xc-secondary" disabled={disabled} onClick={()=>void change({action:'flagged',enabled:false})}>Unflag</button>
          <button className="xc-button xc-secondary" disabled={disabled} onClick={()=>void change({action:'move',folder:folder==='Archive'?'INBOX':'Archive'})}>{folder==='Archive'?'Move to Inbox':'Archive'}</button>
          <button className="xc-button xc-secondary" disabled={disabled} onClick={()=>folder==='Trash'?void onDelete(selection).then(ok=>{if(ok)setSelected([]);}):void change({action:'move',folder:'Trash'})}>{folder==='Trash'?'Delete permanently':'Move to Trash'}</button>
          <select aria-label="Move selected messages to" value="" disabled={disabled} onChange={event=>{if(event.target.value)void change({action:'move',folder:event.target.value});}}><option value="">Move to…</option>{folders.filter(item=>item.name!==folder&&item.name!=='Drafts'&&item.name!=='Sent').map(item=><option key={item.name} value={item.name}>{folderLabel(item.name)}</option>)}</select>
        </div>}
      </div>}
      {failure?<p role="alert">{failure}</p>:loading&&!data?<p role="status">Loading mail…</p>:!messages.length?<p className="xc-empty">{query||filter!=='all'?'No messages match these filters.':'No messages in '+folderLabel(folder)+'.'}</p>:null}
      <ul className="xc-mail-list" aria-busy={loading}>
        {messages.map(item=>{
          const unread=!item.flags.includes('\\Seen');
          const subject=item.subject||'(No subject)';
          return <li className={unread?'xc-mail-row xc-mail-unread':'xc-mail-row'} key={item.id}>
            <input type="checkbox" aria-label={'Select '+subject} checked={selected.includes(item.id)} disabled={disabled} onChange={event=>setSelected(current=>event.target.checked?[...current,item.id]:current.filter(id=>id!==item.id))}/>
            <button type="button" className="xc-mail-open" onClick={()=>onOpen(item)}>
              <span className="xc-avatar" aria-hidden="true"><UserRound size={17}/></span>
              <span className="xc-mail-lines"><span className="xc-mail-address">{folder==='Sent'||folder==='Drafts'?item.to||'No recipient':item.from||'Unknown sender'}{item.badges?.verified&&<BadgeCheck size={15} aria-label="Verified sender"/>}{item.badges?.admin&&<ShieldCheck size={15} aria-label="Administrator"/>}</span>
                <span className="xc-mail-subject">{unread&&<span className="xc-mail-dot" aria-label="Unread"/>}{subject}</span><span className="xc-mail-snippet">{item.preview}</span>
              </span>
              <span className="xc-mail-indicators"><time dateTime={new Date(item.received).toISOString()}>{date(item.received)}</time><span>{item.flags.includes('\\Flagged')&&<Star size={15} aria-label="Flagged"/>}{item.hasAttachments&&<Paperclip size={15} aria-label="Has attachments"/>}</span></span>
            </button>
          </li>;
        })}
      </ul>
      {data&&(offset>0||data.nextOffset!==null)&&<footer className="xc-mail-pagination">
        <button className="xc-button xc-secondary" disabled={!offset||disabled} onClick={()=>{setSelected([]);onOffset(offset-50);}}>Previous</button>
        <span>{Math.min(offset+1,data.total)}–{Math.min(offset+messages.length,data.total)} of {data.total}</span>
        <button className="xc-button xc-secondary" disabled={data.nextOffset===null||disabled} onClick={()=>{setSelected([]);onOffset(data.nextOffset??offset);}}>Next</button>
      </footer>}
    </div>
  </div>;
}
