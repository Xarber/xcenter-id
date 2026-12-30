import {accountMessage,formatAccountMessage} from './account-locale';
import {useEffect,useRef,useState,type PointerEvent,type MouseEvent} from 'react';
import Skeleton from './Skeleton.web';
import LibraryViewer from './LibraryViewer.web';
import {useFileTransfers} from './file-transfers';
import {useAppFileEdits} from './app-file-edits';
import {useConfirmDialog,useDialog} from './dialog-model';
import { Archive, LockKeyhole, BookOpen, Code2, File, FileText, Folder, Image as PhotoIcon, Library, Mic, Music, Pencil, Plus, Trash2, Settings2, Upload } from 'lucide-react';
import { useAppFileContainer, useAppRecordEditor, useContainerFiles, type AppFileContainer as Container, type ContainerFolder } from './account-file-containers';
import { isLibraryKind, libraryLabel } from './media-library';
import AppIcon from './AppIcon.web';
import { formatBytes } from './storage-summary';
import { api, fileAsBase64 } from './web-account';

export default function AppFileContainer({ app, service, back }: { app: Container; service?:string; back?:()=>void }) {
  const confirmAction=useConfirmDialog();
  const showDialog=useDialog();
  const hold=useRef<{x:number;y:number;timer:ReturnType<typeof setTimeout>}|null>(null);
  const fired=useRef(false);
  const cancelHold=()=>{if(hold.current)clearTimeout(hold.current.timer);hold.current=null;};
  useEffect(()=>cancelHold,[]);
  function contextProps(open:()=>void){
    return {
      onContextMenu:(event:MouseEvent)=>{event.preventDefault();cancelHold();fired.current=false;open();},
      onPointerDown:(event:PointerEvent)=>{if(event.button!==0||event.pointerType==='mouse'&&!matchMedia('(max-width:650px)').matches)return;cancelHold();fired.current=false;hold.current={x:event.clientX,y:event.clientY,timer:setTimeout(()=>{fired.current=true;open();},500)};},
      onPointerMove:(event:PointerEvent)=>{if(hold.current&&Math.hypot(event.clientX-hold.current.x,event.clientY-hold.current.y)>10)cancelHold();},
      onPointerUp:cancelHold,onPointerCancel:cancelHold,onPointerLeave:cancelHold,
      onClickCapture:(event:MouseEvent)=>{if(fired.current){event.preventDefault();event.stopPropagation();fired.current=false;}}
    };
  }

  const root=service?'app-storage/'+service+'/browse':'file-containers/'+encodeURIComponent(app.client);
  const filePath=service?'app-storage/'+service+'/files':'app-files/'+encodeURIComponent(app.client);
  const { collection, setCollection, folder, loading, error, more, path, refresh } = useAppFileContainer(root, !!(service||app.canManage), api);
  const {page:files,folderId,setFolderId,failure,moreFiles,reload}=useContainerFiles(filePath,!collection,api);
  const edits=useAppFileEdits(filePath,api,reload);
  const transfers=useFileTransfers();
  const replacement=useRef<string|null>(null);
  const replacePicker=useRef<HTMLInputElement>(null);
  const uploadPicker=useRef<HTMLInputElement>(null);

  function chooseReplacement(id:string){
    replacement.current=id;
    replacePicker.current?.click();
  }

  const editor = useAppRecordEditor(app.client,api,refresh);
  const {draft,setDraft,busy} = editor;
  const activeCrumb=files?.breadcrumbs?.at(-1);
  const folderKind=activeCrumb?.kind;
  const anyLibrary=!service&&isLibraryKind(folderKind);
  const specializedLibrary=anyLibrary&&folderKind!=='photos';

  function folderIcon(item:ContainerFolder){
    switch(item.kind){
      case 'photos':return <PhotoIcon size={18} aria-label={accountMessage('libPhotos',"Photo library")}/>;
      case 'music':return <Music size={18} aria-label={accountMessage('libMusic',"Music library")}/>;
      case 'recordings':return <Mic size={18} aria-label={accountMessage('libRecordings',"Recordings library")}/>;
      case 'notes':return <FileText size={18} aria-label={accountMessage('libNotes',"Notes library")}/>;
      case 'pdfs':return <BookOpen size={18} aria-label={accountMessage('libPdfs',"PDF library")}/>;
      case 'code':return <Code2 size={18} aria-label={accountMessage('libCode',"Code library")}/>;
      case 'zip':return <Archive size={18} aria-label={accountMessage('libZip',"ZIP library")}/>;
      case 'library':return <Library size={18} aria-label={accountMessage('libLibrary',"Library")}/>;
      default:return <Folder size={18}/>;
    }
  }
  return <section className="xc-card xc-pad xc-stack">
    <nav className="xc-actions xc-file-path" aria-label={accountMessage('fiCurrentFolder',"Current folder")}>
      {back?<button className="xc-button xc-secondary" type="button" onClick={back}>{accountMessage('uiBackToStorage',"Back to storage")}</button>:<a href="/files">{accountMessage('fiYourFiles',"Your files")}</a>}
      {(collection||folderId) && <button className="xc-button xc-secondary" type="button" disabled={loading} onClick={() => {setCollection('');setFolderId(null);}}>{app.name}</button>}
      {!collection&&files?.breadcrumbs?.map(crumb=><button key={crumb.id} className="xc-button xc-secondary" type="button" onClick={()=>setFolderId(crumb.id)}>{crumb.name}</button>)}
    </nav>
    <div className="xc-row-head"><AppIcon icon={app.icon}/><h2>{collection || activeCrumb?.name || app.name}</h2></div>
    <input type="file" hidden ref={replacePicker} onChange={event=>{
      const source=event.currentTarget.files?.[0];
      const id=replacement.current;
      replacement.current=null;
      event.currentTarget.value='';
      const current=files?.files.find(file=>file.id===id);
      if(!source||!current?.writable||service)return;
      transfers.add([{name:current.name,size:source.size,read:(offset,size)=>fileAsBase64(source.slice(offset,offset+size))}],
        folderId,api,reload,edits.report,()=>({path:filePath+'/uploads',body:{replace:current.id,size:source.size}}));
    }}/>
    {!service&&!collection&&files?.canUpload&&<div className="xc-actions">
      <input type="file" hidden multiple ref={uploadPicker} onChange={event=>{
        const picked=Array.from(event.currentTarget.files??[]);
        event.currentTarget.value='';
        transfers.add(picked.map(source=>({name:source.name,size:source.size,
          read:(offset,size)=>fileAsBase64(source.slice(offset,offset+size))})),folderId,api,reload,edits.report,
          source=>({path:filePath+'/uploads',body:{name:source.name,size:source.size,folder:folderId}}));
      }}/>
      <button className="xc-button xc-secondary" type="button" onClick={()=>uploadPicker.current?.click()}><Upload size={16}/> {accountMessage('uiUploadHere',"Upload here")}</button>
      {files.canCreate&&<>
        <button className="xc-button xc-secondary" type="button" onClick={()=>edits.setFolderDraft({name:'',parent:folderId})}>{accountMessage('fiNewFolder',"New folder")}</button>
        <button className="xc-button xc-secondary" type="button" onClick={()=>edits.setFolderDraft({name:'',parent:folderId,library:true})}>{accountMessage('uiNewLibrary',"New library")}</button>
      </>}
    </div>}
    {!collection&&edits.moving&&<div className="xc-actions">
      <span>{formatAccountMessage('uiMovingName',{name:edits.moving.name})}</span>
      {(edits.moving.directory?files?.canCreate:files?.canUpload)&&edits.moving.parent!==folderId&&edits.moving.id!==folderId&&
        <button className="xc-button xc-primary" type="button" disabled={edits.busy} onClick={()=>void edits.moveHere(folderId)}>{accountMessage('dpMoveHere',"Move here")}</button>}
      <button className="xc-button xc-secondary" type="button" onClick={()=>edits.setMoving(undefined)}>{accountMessage('uiCancelMove',"Cancel move")}</button>
    </div>}
    {edits.folderDraft&&<form className="xc-inline-form" onSubmit={event=>{event.preventDefault();edits.saveFolder();}}>
      <label>{accountMessage('fiFolderName',"Folder name")}<input required maxLength={160} value={edits.folderDraft.name} onChange={event=>{
        if(edits.folderDraft)edits.setFolderDraft({...edits.folderDraft,name:event.currentTarget.value});
      }}/></label>
      <button className="xc-button xc-primary" disabled={edits.busy}>{accountMessage('nfSaveFolder',"Save folder")}</button>
      <button className="xc-button xc-secondary" type="button" onClick={()=>edits.setFolderDraft(undefined)}>{accountMessage('cancel',"Cancel")}</button>
    </form>}
    {transfers.rows.map(row=><div key={row.key} className="xc-actions" role="status">
      <span>{row.finishing?accountMessage('uiSaving',"Saving"):accountMessage('uiUploading',"Uploading")} {row.name}</span>
      <progress value={row.sent} max={Math.max(1,row.size)} aria-label={formatAccountMessage('uiUploadingName',{name:row.name})}/>
      <button type="button" className="xc-button xc-secondary" disabled={row.finishing} onClick={()=>transfers.cancel(row.key)}>{accountMessage('cancel',"Cancel")}</button>
    </div>)}
    <p>{service?accountMessage('uiServiceStorage',"Service storage"):accountMessage('uiAppFolder',"App folder")} · {formatBytes(service?app.bytes:app.visibleBytes??app.bytes)}</p>
    {service&&<p className="xc-actions" style={{alignItems:'flex-start',gap:8}}><LockKeyhole aria-hidden size={16}/><span style={{flex:1,minWidth:160}}>{accountMessage('sealedDownloadHint','Downloads are encrypted. To open a .age file, you need this app’s export key from the server operator.')}</span></p>}
    {!collection&&anyLibrary&&folderKind&&folderKind!=='photos'&&<LibraryViewer kind={folderKind} items={files?.files??[]}
      mediaBase={'/account/'+filePath} apiPrefix={filePath} canEdit={false}
      onMove={!service&&files?.canUpload?item=>edits.setMoving({...item,parent:folderId,directory:false}):undefined}
      onReplace={!service?item=>chooseReplacement(item.id):undefined}
      onDownload={item=>window.location.assign('/account/'+filePath+'/'+item.id)}
      onRename={!service?(item,name)=>{const match=files?.files.find(f=>f.id===item.id);if(!match?.browseable||!match?.editable)return Promise.reject(new Error('This file cannot be renamed.'));return edits.change(match,'PUT',{name});}:undefined}
      onDelete={!service?item=>{const match=files?.files.find(f=>f.id===item.id);if(!match?.browseable||!match?.editable)return;void confirmAction(formatAccountMessage('fiRemoveConfirm',{name:item.name})).then(ok=>{if(ok)void edits.change(match,'DELETE',{});});}:undefined}
      onRefresh={async()=>{reload();}}/>}

    {app.canManage&&!service&&!folderId&&draft&&<form className="xc-stack" onSubmit={event=>{event.preventDefault();void editor.submit();}}>
      {!draft.revision&&<>
        <label>{accountMessage('uiCollection',"Collection")}<input value={draft.collection} onChange={event=>setDraft({...draft,collection:event.currentTarget.value})} required maxLength={80}/></label>
        <label>{accountMessage('uiRecordID',"Record ID")}<input value={draft.id} onChange={event=>setDraft({...draft,id:event.currentTarget.value})} required maxLength={80}/></label>
      </>}
      <label>{accountMessage('uiJSONData',"JSON data")}<textarea rows={8} value={draft.json} onChange={event=>setDraft({...draft,json:event.currentTarget.value})}/></label>
      <div className="xc-actions">
        <button className="xc-button xc-primary" disabled={busy}>{accountMessage('uiSaveRecord',"Save record")}</button>
        <button className="xc-button xc-secondary" type="button" disabled={busy} onClick={()=>setDraft(undefined)}>{accountMessage('cancel',"Cancel")}</button>
        {!!draft.revision&&<button className="xc-button xc-secondary" type="button" disabled={busy} onClick={async()=>{
          if(await confirmAction(accountMessage('uiRecordDeleteQuestion','Permanently remove this record?')))void editor.submit(true);
        }}>{accountMessage('uiRemoveRecord',"Remove record")}</button>}
      </div>
    </form>}
    {edits.rename&&<form className="xc-inline-form" onSubmit={event=>{
      event.preventDefault();
      if(edits.rename)void edits.change(edits.rename.file,'PUT',{name:edits.rename.name});
    }}>
      <label>{accountMessage('lvFileName',"File name")}<input required maxLength={160} value={edits.rename.name} onChange={event=>{
        if(edits.rename)edits.setRename({...edits.rename,name:event.target.value});
      }}/></label>
      <button className="xc-button xc-primary" disabled={edits.busy}>{accountMessage('fiSaveName',"Save name")}</button>
      <button className="xc-button xc-secondary" type="button" onClick={()=>edits.setRename(undefined)}>{accountMessage('cancel',"Cancel")}</button>
    </form>}
    {editor.message&&<p role="status">{editor.message}</p>}
    {!specializedLibrary&&<>
    <table className="xc-file-table"><thead><tr><th scope="col">{accountMessage('fiName',"Name")}</th><th scope="col">{accountMessage('lvSize',"Size")}</th><th scope="col"><span className="xc-sr">{accountMessage('fiActions',"Actions")}</span></th></tr></thead>
      <tbody>
        {app.canManage&&!service&&!folderId&&<tr><td colSpan={3}><button className="xc-file-new" type="button" disabled={busy} onClick={()=>editor.create(collection)}><Plus size={18}/> {accountMessage('uiNewRecord',"New record")}</button></td></tr>}
        {!collection&&files?.folders?.map(item=><tr key={item.id}><td>
          <button className="xc-file-name" style={{background:'none',border:0,cursor:'pointer'}} type="button" onClick={()=>setFolderId(item.id)}>{folderIcon(item)}<strong>{item.name}</strong>{item.kind&&<small style={{color:'var(--muted)',marginLeft:6}}>{libraryLabel(item.kind)}</small>}</button>
        </td><td>{formatBytes(item.size??0)}</td><td>{!service&&item.editable&&
          <button type="button" className="xc-file-icon" aria-label={formatAccountMessage('fiActionsFor',{name:item.name})} onClick={()=>showDialog(item.name,undefined,[
            ...(files.canUpload&&item.writable?[{text:accountMessage('lvMove','Move'),onPress:()=>edits.setMoving({...item,parent:folderId,directory:true})}]:[]),
            {text:accountMessage('pkRename','Rename'),onPress:()=>edits.setFolderDraft({item,name:item.name,parent:folderId})},
            {text:accountMessage('dirDelete','Delete'),style:'destructive',onPress:()=>void confirmAction(formatAccountMessage('uiDeleteNameQuestion',{name:item.name}),accountMessage('nfDeleteFolder','Delete folder')).then(ok=>{
              if(ok)void edits.changeFolder(item,'DELETE',{});
            })},
            {text:accountMessage('cancel','Cancel'),style:'cancel'},
          ])}><Settings2 size={16}/></button>}</td></tr>)}
        {!folderId&&folder?.collections.map(item=><tr key={item.collection}><td>
          <button className="xc-file-new" type="button" onClick={()=>setCollection(item.collection)}><Folder size={18}/>{item.collection}</button>
        </td><td>{formatBytes(item.bytes)}</td><td/></tr>)}
        {folder?.records.map(record=><tr key={record.id} className="xc-context-row" {...(app.canManage&&!service?contextProps(()=>showDialog(record.id,undefined,[{text:accountMessage('uiEditRecordAction','Edit record'),onPress:()=>void editor.edit(collection,record.id)},{text:accountMessage('uiDownloadJsonAction','Download JSON'),onPress:()=>window.location.assign('/account/'+path+'/'+encodeURIComponent(record.id))},{text:accountMessage('cancel','Cancel'),style:'cancel'}])):{})}>
          <td><a className="xc-file-name" href={'/account/'+path+'/'+encodeURIComponent(record.id)}>{service?<LockKeyhole size={18}/>:<File size={18}/>}<strong>{record.id}.json{service?'.age':''}</strong></a></td>
          <td>{formatBytes(record.bytes)}</td><td>{app.canManage&&!service&&<button type="button" className="xc-file-icon xc-compact-file-menu" aria-label={formatAccountMessage('uiEditName',{name:record.id})} onClick={()=>void editor.edit(collection,record.id)}><Pencil size={16}/></button>}<div className="xc-file-actions">
            {app.canManage&&!service&&<button className="xc-file-icon" type="button" disabled={busy} aria-label={formatAccountMessage('uiEditName',{name:record.id})} onClick={()=>void editor.edit(collection,record.id)}><Pencil size={16}/></button>}
          </div></td>
        </tr>)}
        {!collection&&files?.files.map(file=>{
          const editable=!service&&file.browseable&&file.editable;
          const menu=()=>showDialog(file.name,undefined,[
            {text:accountMessage('lvDownload','Download'),onPress:()=>window.location.assign('/account/'+filePath+'/'+file.id)},
            ...(!service&&file.writable?[{text:accountMessage('lvReplace','Replace'),onPress:()=>chooseReplacement(file.id)}]:[]),
            ...(editable&&files.canUpload&&file.writable?[{text:accountMessage('lvMove','Move'),onPress:()=>edits.setMoving({...file,parent:folderId,directory:false})}]:[]),
            ...(editable?[{text:accountMessage('pkRename','Rename'),onPress:()=>edits.setRename({file,name:file.name})},{text:accountMessage('dirDelete','Delete'),style:'destructive' as const,onPress:()=>void confirmAction(formatAccountMessage('fiRemoveConfirm',{name:file.name})).then(ok=>{if(ok)void edits.change(file,'DELETE',{});})}]:[]),
            {text:accountMessage('cancel','Cancel'),style:'cancel'}
          ]);
          return <tr key={file.id} className="xc-context-row" {...contextProps(menu)}><td>
          <a className="xc-file-name" href={'/account/'+filePath+'/'+file.id}>{service?<LockKeyhole size={18}/>:<File size={18}/>}<strong>{file.name}{service?'.age':''}</strong></a>
        </td><td>{formatBytes(file.size)}</td><td>
          {editable&&<button type="button" className="xc-file-icon xc-compact-file-menu" aria-label={formatAccountMessage('fiActionsFor',{name:file.name})} onClick={menu}><Settings2 size={16}/></button>}
          {editable&&<div className="xc-file-actions xc-app-file-actions">
            {file.writable&&<button type="button" className="xc-file-icon" aria-label={formatAccountMessage('lvReplaceName',{name:file.name})}
              onClick={()=>chooseReplacement(file.id)}><Upload size={16}/></button>}
            <button type="button" className="xc-file-icon" aria-label={formatAccountMessage('lvRenameName',{name:file.name})} disabled={edits.busy}
              onClick={()=>edits.setRename({file,name:file.name})}><Pencil size={16}/></button>
            <button type="button" className="xc-file-icon" aria-label={formatAccountMessage('lvDeleteName',{name:file.name})} disabled={edits.busy} onClick={async()=>{
              if(await confirmAction(formatAccountMessage('fiRemoveConfirm',{name:file.name}),accountMessage('uiDeleteFileAction','Delete file')))void edits.change(file,'DELETE',{});
            }}><Trash2 size={16}/></button>
          </div>}
        </td></tr>})}
      </tbody>
    </table>
    </>}
    {folder?.nextCursor && <button className="xc-button xc-secondary" disabled={loading} onClick={() => void more()}>{accountMessage('uiLoadMore',"Load more")}</button>}
    {!collection&&files?.nextCursor&&<button className="xc-button xc-secondary" onClick={()=>void moreFiles()}>{accountMessage('uiLoadMoreFiles',"Load more files")}</button>}
    {!loading&&!specializedLibrary&&!folder?.collections.length&&!folder?.records.length&&(collection||files&&!files.files.length&&!(files.folders?.length))&&<p>{accountMessage('fiFolderEmpty',"This folder is empty.")}</p>}
    {(loading||!collection&&!files&&!failure) && <Skeleton kind="files" card={false} label={accountMessage('uiLoadingFolder',"Loading folder")}/>}
    {(error||failure||edits.failure) && <p role="alert">{error||failure||edits.failure}</p>}
  </section>;
}
