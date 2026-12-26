import {accountMessage,localizedProblem} from './account-locale.ts';
import { useEffect, useState } from 'react';
import type { LibraryKind } from './media-library';

export type AppFileContainer = {
  client: string;
  name: string;
  bytes: number;
  icon?: string | null;
  showInFiles?: boolean;
  canManage?: boolean;
  canBrowse?: boolean;
  visibleBytes?: number;
};
type Collection = { collection: string; records: number; bytes: number };
type RecordEntry = { id: string; bytes: number };
export type ContainerFile = {id:string;size:number;name:string;browseable?:boolean;editable?:boolean;writable?:boolean;favorite?:boolean};
export type ContainerFolder = {id:string;name:string;kind?:LibraryKind;convertError?:string;size?:number;created?:number;browseable?:boolean;editable?:boolean;writable?:boolean};
type FilePage = {files:ContainerFile[];folders?:ContainerFolder[];breadcrumbs?:ContainerFolder[];canUpload?:boolean;canCreate?:boolean;nextCursor:string|null};

export function useContainerFiles(path:string,enabled:boolean,request:(path:string)=>Promise<FilePage>){
  const [page,setPage]=useState<FilePage>();
  const [folderId,selectFolder]=useState<string|null>(null);
  function setFolderId(id:string|null){
    if(id===folderId)return;
    setPage(undefined);
    selectFolder(id);
  }
  const [revision,setRevision]=useState(0);
  const [failure,setFailure]=useState('');
  useEffect(()=>{selectFolder(null);},[path]);
  useEffect(()=>{
    if(!enabled)return;
    let active=true;
    setPage(undefined);
    setFailure('');
    const target=path+(folderId?'?folder='+encodeURIComponent(folderId):'');
    void request(target).then(result=>{if(active)setPage(result);}).catch(()=>{if(active)setFailure(accountMessage('uiLoadFilesError','Could not load files.'));});
    return ()=>{active=false;};
  },[path,folderId,enabled,request,revision]);
  async function moreFiles(){
    if(!page?.nextCursor)return;
    const cursor=page.nextCursor;
    const loadingPage={...page,nextCursor:null};
    setPage(loadingPage);
    try{
      const sep=folderId?'?folder='+encodeURIComponent(folderId)+'&':'?';
      const result=await request(path+sep+'cursor='+encodeURIComponent(cursor));
      setPage(current=>current===loadingPage?{...result,files:[...page.files,...result.files]}:current);
    }catch{
      setPage(current=>current===loadingPage?page:current);
      setFailure(accountMessage('uiLoadMoreFilesError','Could not load more files.'));
    }
  }
  return {page,folderId,setFolderId,failure,moreFiles,reload:()=>setRevision(value=>value+1)};
}

type Folder = { collections: Collection[]; records: RecordEntry[]; nextCursor: string | null };

export function useAppFileContainer(root: string, enabled:boolean, request: (path: string) => Promise<Partial<Folder>>, initialCollection = '') {
  const [revision,refresh] = useState(0);
  const [collection, setCollection] = useState(initialCollection);
  const [folder, setFolder] = useState<Folder>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const path = root + (collection ? '/' + encodeURIComponent(collection) : '');

  useEffect(() => {
    if(!enabled)return;
    let active = true;
    setLoading(true);
    setFolder(undefined);
    setError('');
    void request(path).then(result => {
      if (active) setFolder({
        collections: result.collections ?? [], records: result.records ?? [], nextCursor: result.nextCursor ?? null,
      });
    }).catch(() => { if (active) setError(accountMessage('uiLoadAppFolderError','Could not open this app folder.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [path, request,revision,enabled]);

  async function more() {
    if (!folder?.nextCursor || loading) return;
    setLoading(true);
    setError('');
    try {
      const result = await request(path + '?cursor=' + encodeURIComponent(folder.nextCursor));
      setFolder({ ...folder, records: [...folder.records, ...(result.records ?? [])], nextCursor: result.nextCursor ?? null });
    } catch { setError(accountMessage('uiLoadMoreRecordsError','Could not load more records.')); }
    finally { setLoading(false); }
  }

  return { collection, setCollection, folder, loading:enabled&&loading, error, more, path, refresh:()=>refresh(value=>value+1) };
}

type RecordDraft = { collection: string; id: string; revision: number; json: string };
type Request = (path: string, data?: object, method?: string) => Promise<unknown>;

export function useAppRecordEditor(client: string, request: Request, refresh: () => void) {
  const [draft, setDraft] = useState<RecordDraft>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const entryPath = ({collection,id}:Pick<RecordDraft,'collection'|'id'>) =>
    'file-containers/' + encodeURIComponent(client) + '/' + encodeURIComponent(collection) + '/' + encodeURIComponent(id);

  async function edit(collection: string, id: string) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const record = await request(entryPath({collection,id}) + '?edit=1') as { revision: number; data: unknown };
      setDraft({collection,id,revision:record.revision,json:JSON.stringify(record.data,null,2)});
    } catch { setMessage(accountMessage('uiReadRecordError','Could not read this record.')); }
    finally { setBusy(false); }
  }

  function create(collection: string) {
    setMessage('');
    setDraft({collection,id:'',revision:0,json:'{}'});
  }

  async function submit(remove = false) {
    if (busy || !draft) return;
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(draft.collection) || !/^[A-Za-z0-9_-]{1,80}$/.test(draft.id)) {
      setMessage(accountMessage('uiRecordIdRules','Use 1–80 letters, numbers, hyphens or underscores for the collection and record ID.'));
      return;
    }
    let data: unknown;
    if (!remove) {
      try { data = JSON.parse(draft.json); }
      catch { setMessage(accountMessage('uiValidJsonHint','Enter valid JSON.')); return; }
    }
    setBusy(true);
    setMessage('');
    try {
      await request(entryPath(draft), remove ? {revision:draft.revision} : {revision:draft.revision,data}, remove ? 'DELETE' : 'PUT');
      setDraft(undefined);
      setMessage(remove ? accountMessage('uiRecordRemovedMessage','Record removed.') : accountMessage('uiRecordSavedMessage','Record saved.'));
      refresh();
    } catch (error) { setMessage(error instanceof Error ? localizedProblem(error.message) : accountMessage('uiRecordSaveError','Could not save the record.')); }
    finally { setBusy(false); }
  }

  return { draft, setDraft, busy, message, edit, create, submit };
}
