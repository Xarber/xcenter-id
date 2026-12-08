import {useEffect,useRef,useState,type PointerEvent,type MouseEvent} from 'react';
import Skeleton from './Skeleton.web';
import LibraryViewer from './LibraryViewer.web';
import {useAppFileEdits} from './app-file-edits';
import {useConfirmDialog,useDialog} from './dialog-model';
import { Archive, BookOpen, Code2, File, FileText, FileUp, Folder, FolderPlus, Image as PhotoIcon, Library, Mic, Music, Pencil, Plus, Replace, Trash2, Settings2, X } from 'lucide-react';
import { useAppFileContainer, useAppRecordEditor, useContainerFiles, type AppFileContainer as Container, type ContainerFolder } from './account-file-containers';
import { isLibraryKind, libraryAccept, libraryLabel } from './media-library';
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
  const editor = useAppRecordEditor(app.client,api,refresh);
  const {draft,setDraft,busy} = editor;
  const [creatingFolder,setCreatingFolder]=useState(false);
  const [folderName,setFolderName]=useState('');
  const [libraryToggle,setLibraryToggle]=useState(false);
  const [renamingFolder,setRenamingFolder]=useState<ContainerFolder|null>(null);
  const activeCrumb=files?.breadcrumbs?.at(-1);
  const folderKind=activeCrumb?.kind;
  const anyLibrary=isLibraryKind(folderKind);
  const specializedLibrary=anyLibrary&&folderKind!=='photos';
  const canWriteFiles=!service&&!!app.canManage;

  function folderIcon(item:ContainerFolder){
    switch(item.kind){
      case 'photos':return <PhotoIcon size={18} aria-label="Photo library"/>;
      case 'music':return <Music size={18} aria-label="Music library"/>;
      case 'recordings':return <Mic size={18} aria-label="Recordings library"/>;
      case 'notes':return <FileText size={18} aria-label="Notes library"/>;
      case 'pdfs':return <BookOpen size={18} aria-label="PDF library"/>;
      case 'code':return <Code2 size={18} aria-label="Code library"/>;
      case 'zip':return <Archive size={18} aria-label="ZIP library"/>;
      case 'library':return <Library size={18} aria-label="Library"/>;
      default:return <Folder size={18}/>;
    }
  }
  return <section className="xc-card xc-pad xc-stack">
    <nav className="xc-actions xc-file-path" aria-label="Current folder">
      {back?<button className="xc-button xc-secondary" type="button" onClick={back}>Back to storage</button>:<a href="/files">Your files</a>}
      {(collection||folderId) && <button className="xc-button xc-secondary" type="button" disabled={loading} onClick={() => {setCollection('');setFolderId(null);}}>{app.name}</button>}
      {!collection&&files?.breadcrumbs?.map(crumb=><button key={crumb.id} className="xc-button xc-secondary" type="button" onClick={()=>setFolderId(crumb.id)}>{crumb.name}</button>)}
    </nav>
    <div className="xc-row-head"><AppIcon icon={app.icon}/><h2>{collection || activeCrumb?.name || app.name}</h2></div>
    <p>{service?'Service storage':'App folder'} · {formatBytes(service?app.bytes:app.visibleBytes??app.bytes)}</p>
    {!service&&!collection&&canWriteFiles&&<div className="xc-actions" style={{alignItems:'flex-start',flexWrap:'wrap'}}>
      <label className="xc-button xc-secondary" style={{cursor:'pointer'}}><FileUp size={16}/> Upload files
        <input className="xc-sr" type="file" multiple accept={libraryAccept(folderKind)} disabled={edits.busy} onChange={event=>{
          const selected=Array.from(event.currentTarget.files??[]);
          event.currentTarget.value='';
          if(selected.length)edits.uploadFiles(selected.map(f=>({name:f.name,size:f.size,read:(o,s)=>fileAsBase64(f.slice(o,o+s))})),folderId);
        }}/>
      </label>
      {activeCrumb&&<div>
        <button type="button" className="xc-button xc-secondary" disabled={edits.busy||(!folderKind&&!!activeCrumb.convertError)} title={!folderKind?activeCrumb.convertError:undefined}
          onClick={()=>void edits.convertFolder(activeCrumb.id,folderKind?'regular':'library')}>
          <Settings2 size={16}/> {folderKind?'Convert to regular folder':'Convert to library'}
        </button>
        {!folderKind&&!!activeCrumb.convertError&&<small className="xc-error-footprint" role="note">{activeCrumb.convertError}</small>}
      </div>}
    </div>}

    {!collection&&anyLibrary&&folderKind&&folderKind!=='photos'&&<LibraryViewer kind={folderKind} items={files?.files??[]}
      mediaBase={'/account/'+filePath} apiPrefix={filePath} canEdit={canWriteFiles&&!edits.busy}
      onDownload={item=>window.location.assign('/account/'+filePath+'/'+item.id)}
      onRename={canWriteFiles?item=>edits.setRename({file:item,name:item.name}):undefined}
      onDelete={canWriteFiles?item=>void confirmAction('Permanently remove '+item.name+'?').then(ok=>{if(ok)void edits.change(item,'DELETE',{});}):undefined}
      onCreateFile={canWriteFiles?async(name,bytes)=>{const copy=new Uint8Array(bytes.byteLength);copy.set(bytes);const blob=new Blob([copy.buffer]);edits.uploadFiles([{name,size:blob.size,read:(o,s)=>fileAsBase64(blob.slice(o,o+s))}],folderId);}:undefined}
      onRefresh={async()=>{reload();}}/>}

    {app.canManage&&!service&&!folderId&&draft&&<form className="xc-stack" onSubmit={event=>{event.preventDefault();void editor.submit();}}>
      {!draft.revision&&<>
        <label>Collection<input value={draft.collection} onChange={event=>setDraft({...draft,collection:event.currentTarget.value})} required maxLength={80}/></label>
        <label>Record ID<input value={draft.id} onChange={event=>setDraft({...draft,id:event.currentTarget.value})} required maxLength={80}/></label>
      </>}
      <label>JSON data<textarea rows={8} value={draft.json} onChange={event=>setDraft({...draft,json:event.currentTarget.value})}/></label>
      <div className="xc-actions">
        <button className="xc-button xc-primary" disabled={busy}>Save record</button>
        <button className="xc-button xc-secondary" type="button" disabled={busy} onClick={()=>setDraft(undefined)}>Cancel</button>
        {!!draft.revision&&<button className="xc-button xc-secondary" type="button" disabled={busy} onClick={async()=>{
          if(await confirmAction('Permanently remove this record?'))void editor.submit(true);
        }}>Remove record</button>}
      </div>
    </form>}
    {edits.rename&&<form className="xc-inline-form" onSubmit={event=>{
      event.preventDefault();
      if(edits.rename)void edits.change(edits.rename.file,'PUT',{name:edits.rename.name});
    }}>
      <label>File name<input required maxLength={160} value={edits.rename.name} onChange={event=>{
        if(edits.rename)edits.setRename({...edits.rename,name:event.target.value});
      }}/></label>
      <button className="xc-button xc-primary" disabled={edits.busy}>Save name</button>
      <button className="xc-button xc-secondary" type="button" onClick={()=>edits.setRename(undefined)}>Cancel</button>
    </form>}
    {renamingFolder&&<form className="xc-inline-form" onSubmit={event=>{
      event.preventDefault();
      const target=renamingFolder;
      setRenamingFolder(null);
      void edits.renameFolder(target.id,target.name);
    }}>
      <label>Folder name<input required maxLength={160} value={renamingFolder.name} onChange={e=>setRenamingFolder({...renamingFolder,name:e.currentTarget.value})}/></label>
      <button className="xc-button xc-primary" disabled={edits.busy}>Save</button>
      <button className="xc-button xc-secondary" type="button" onClick={()=>setRenamingFolder(null)}>Cancel</button>
    </form>}
    {editor.message&&<p role="status">{editor.message}</p>}
    {!specializedLibrary&&<>
    <table className="xc-file-table"><thead><tr><th scope="col">Name</th><th scope="col">Size</th><th scope="col"><span className="xc-sr">Actions</span></th></tr></thead>
      <tbody>
        {canWriteFiles&&!anyLibrary&&!collection&&<tr><td colSpan={3}>{creatingFolder?<form className="xc-file-name-form" onSubmit={event=>{
          event.preventDefault();
          const name=folderName.trim();if(!name)return;
          setCreatingFolder(false);setFolderName('');
          void edits.createFolder(name,libraryToggle,folderId);
        }}>
          <input autoFocus aria-label="New folder name" value={folderName} onChange={e=>setFolderName(e.currentTarget.value)} maxLength={160} required/>
          <button type="button" className="xc-file-icon xc-folder-secure-toggle" aria-label="Library" title="Library" aria-pressed={libraryToggle} onClick={()=>setLibraryToggle(!libraryToggle)}><Library size={17}/></button>
          <button type="submit" className="xc-file-icon" aria-label="Create folder" disabled={edits.busy}><Plus size={16}/></button>
          <button type="button" className="xc-file-icon" aria-label="Cancel" onClick={()=>setCreatingFolder(false)}><X size={16}/></button>
        </form>:<button className="xc-file-new" type="button" disabled={edits.busy} onClick={()=>{setFolderName('');setLibraryToggle(false);setCreatingFolder(true);}}><FolderPlus size={18}/> New folder</button>}</td></tr>}
        {app.canManage&&!service&&!folderId&&<tr><td colSpan={3}><button className="xc-file-new" type="button" disabled={busy} onClick={()=>editor.create(collection)}><Plus size={18}/> New record</button></td></tr>}
        {!collection&&files?.folders?.map(item=><tr key={item.id} className="xc-context-row"><td>
          <button className="xc-file-name" style={{background:'none',border:0,cursor:'pointer'}} type="button" onClick={()=>setFolderId(item.id)}>{folderIcon(item)}<strong>{item.name}</strong>{item.kind&&<small style={{color:'var(--muted)',marginLeft:6}}>{libraryLabel(item.kind)}</small>}</button>
        </td><td>{formatBytes(item.size??0)}</td><td>{canWriteFiles&&<div className="xc-file-actions">
          <button type="button" className="xc-file-icon" aria-label={'Rename '+item.name} onClick={()=>setRenamingFolder(item)}><Pencil size={16}/></button>
          <button type="button" className="xc-file-icon" aria-label={'Delete '+item.name} onClick={async()=>{if(await confirmAction('Permanently remove '+item.name+' and all contents?'))void edits.deleteFolder(item.id);}}><Trash2 size={16}/></button>
        </div>}</td></tr>)}
        {!folderId&&folder?.collections.map(item=><tr key={item.collection}><td>
          <button className="xc-file-new" type="button" onClick={()=>setCollection(item.collection)}><Folder size={18}/>{item.collection}</button>
        </td><td>{formatBytes(item.bytes)}</td><td/></tr>)}
        {folder?.records.map(record=><tr key={record.id} className="xc-context-row" {...(app.canManage&&!service?contextProps(()=>showDialog(record.id,undefined,[{text:'Edit record',onPress:()=>void editor.edit(collection,record.id)},{text:'Download JSON',onPress:()=>window.location.assign('/account/'+path+'/'+encodeURIComponent(record.id))},{text:'Cancel',style:'cancel'}])):{})}>
          <td><a className="xc-file-name" href={'/account/'+path+'/'+encodeURIComponent(record.id)}><File size={18}/><strong>{record.id}.json</strong></a></td>
          <td>{formatBytes(record.bytes)}</td><td>{app.canManage&&!service&&<button type="button" className="xc-file-icon xc-compact-file-menu" aria-label={'Edit '+record.id} onClick={()=>void editor.edit(collection,record.id)}><Pencil size={16}/></button>}<div className="xc-file-actions">
            {app.canManage&&!service&&<button className="xc-file-icon" type="button" disabled={busy} aria-label={'Edit '+record.id} onClick={()=>void editor.edit(collection,record.id)}><Pencil size={16}/></button>}
          </div></td>
        </tr>)}
        {!collection&&files?.files.map(file=>{
          const editable=!service&&file.browseable&&file.editable;
          const menu=()=>showDialog(file.name,undefined,[
            {text:'Download',onPress:()=>window.location.assign('/account/'+filePath+'/'+file.id)},
            ...(editable?[{text:'Rename',onPress:()=>edits.setRename({file,name:file.name})},{text:'Replace',onPress:()=>document.getElementById('replace-'+file.id)?.click()},{text:'Delete',style:'destructive' as const,onPress:()=>void confirmAction('Permanently remove '+file.name+'?').then(ok=>{if(ok)void edits.change(file,'DELETE',{});})}]:[]),
            {text:'Cancel',style:'cancel'}
          ]);
          return <tr key={file.id} className="xc-context-row" {...contextProps(menu)}><td>
          <a className="xc-file-name" href={'/account/'+filePath+'/'+file.id}><File size={18}/><strong>{file.name}</strong></a>
        </td><td>{formatBytes(file.size)}</td><td>
          {editable&&<button type="button" className="xc-file-icon xc-compact-file-menu" aria-label={'Actions for '+file.name} onClick={menu}><Settings2 size={16}/></button>}
          {editable&&<div className="xc-file-actions xc-app-file-actions">
            <button type="button" className="xc-file-icon" aria-label={'Rename '+file.name} disabled={edits.busy}
              onClick={()=>edits.setRename({file,name:file.name})}><Pencil size={16}/></button>
            <label className="xc-file-icon" title={'Replace '+file.name}><Replace size={16} aria-hidden/>
              <input id={'replace-'+file.id} className="xc-sr" type="file" aria-label={'Replace '+file.name} disabled={edits.busy} onChange={event=>{
                const picked=event.currentTarget.files?.[0];
                event.currentTarget.value='';
                if(picked)edits.replace(file,{name:file.name,size:picked.size,read:(offset,size)=>fileAsBase64(picked.slice(offset,offset+size))});
              }}/></label>
            <button type="button" className="xc-file-icon" aria-label={'Delete '+file.name} disabled={edits.busy} onClick={async()=>{
              if(await confirmAction('Permanently delete '+file.name+'?','Delete file'))void edits.change(file,'DELETE',{});
            }}><Trash2 size={16}/></button>
          </div>}
        </td></tr>})}
      </tbody>
    </table>
    </>}
    {edits.transfer.rows.map(row=><div className="xc-file-actions xc-transfer" key={row.key}>
      <span>{row.finishing?'Saving ': 'Replacing '}{row.name}</span>
      <progress aria-label={'Replacing '+row.name} max={row.size||1} value={row.sent}/>
      <button type="button" className="xc-file-icon" aria-label={'Cancel replacement of '+row.name} disabled={row.finishing}
        onClick={()=>edits.transfer.cancel(row.key)}><X size={16}/></button>
    </div>)}
    {folder?.nextCursor && <button className="xc-button xc-secondary" disabled={loading} onClick={() => void more()}>Load more</button>}
    {!collection&&files?.nextCursor&&<button className="xc-button xc-secondary" onClick={()=>void moreFiles()}>Load more files</button>}
    {!loading&&!specializedLibrary&&!folder?.collections.length&&!folder?.records.length&&(collection||files&&!files.files.length&&!(files.folders?.length))&&<p>This folder is empty.</p>}
    {(loading||!collection&&!files&&!failure) && <Skeleton kind="files" card={false} label="Loading folder"/>}
    {(error||failure||edits.failure) && <p role="alert">{error||failure||edits.failure}</p>}
  </section>;
}
