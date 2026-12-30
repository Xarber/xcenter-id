import {accountMessage,formatAccountMessage} from './account-locale';
import type {LibraryPreviewArgs} from './LibraryViewer';
import {useFileTransfers} from './file-transfers';
import {useAppFileEdits} from './app-file-edits';
import LibraryViewer from './LibraryViewer';
import {isLibraryKind,libraryLabel} from './media-library';
import {useDialog} from './dialog-model';
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useState } from 'react';
import { Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import AppIcon from './AppIcon';
import { useAppFileContainer, useAppRecordEditor, useContainerFiles, type AppFileContainer as Container, type ContainerFolder } from './account-file-containers';
import { nativeRequest } from './native-account';
import { pickDocumentsAsync, shareDownload } from './native-files';
import type { DashboardTheme } from './native-surfaces';
import { formatBytes } from './storage-summary';

export default function AppFileContainer({ app, token, colors, back, service, initialCollection, openCollection, openPreview }: {
  app: Container; token: string; colors: Pick<DashboardTheme,'ink'|'muted'|'accent'|'soft'|'danger'|'panel'|'line'>; back?: () => void; service?:string;
  initialCollection?:string; openCollection?:(name:string)=>void; openPreview?:(args:LibraryPreviewArgs)=>void;
}) {
  const showDialog=useDialog();
  const compact=useWindowDimensions().width<650;
  const request = useCallback((path: string, data?:object, method?:string, signal?:AbortSignal) => nativeRequest(path, token, data, method, signal), [token]);
  const root=service?'app-storage/'+service+'/browse':'file-containers/'+encodeURIComponent(app.client);
  const filePath=service?'app-storage/'+service+'/files':'app-files/'+encodeURIComponent(app.client);
  const { collection, setCollection, folder, loading, error, more, path, refresh } = useAppFileContainer(root, !!(service||app.canManage), request, initialCollection);
  const {page:files,folderId,setFolderId,failure,moreFiles,reload}=useContainerFiles(filePath,!collection,request);
  const edits=useAppFileEdits(filePath,request,reload);
  const transfers=useFileTransfers();
  async function replace(id:string){
    const current=files?.files.find(file=>file.id===id);
    if(!current?.writable||service)return;
    try{
      const picked=await pickDocumentsAsync(false);
      if(!picked.length)return;
      transfers.add(picked,folderId,request,reload,edits.report,
        source=>({path:filePath+'/uploads',body:{replace:current.id,size:source.size}}));
    }catch(error){edits.report(error);}
  }

  async function upload(){
    if(service||!files?.canUpload)return;
    try{
      const picked=await pickDocumentsAsync(true);
      transfers.add(picked,folderId,request,reload,edits.report,
        source=>({path:filePath+'/uploads',body:{name:source.name,size:source.size,folder:folderId}}));
    }catch(error){edits.report(error);}
  }

  function markFileForMove(id:string){
    const file=files?.files.find(item=>item.id===id);
    if(!service&&files?.canUpload&&file?.writable)edits.setMoving({...file,parent:folderId,directory:false});
  }

  const editor=useAppRecordEditor(app.client,request,refresh);
  const {draft,setDraft,busy}=editor;
  const [downloadError, setDownloadError] = useState('');
  const activeCrumb=files?.breadcrumbs?.at(-1);
  const folderKind=activeCrumb?.kind;
  const anyLibrary=!service&&isLibraryKind(folderKind);
  const specializedLibrary=anyLibrary&&folderKind!=='photos';

  const folderIconName=(item:ContainerFolder):React.ComponentProps<typeof Ionicons>['name']=>
    item.kind==='photos'?'images-outline':item.kind==='music'?'musical-notes-outline':item.kind==='recordings'?'mic-outline':item.kind==='notes'?'document-text-outline':item.kind==='pdfs'?'book-outline':item.kind==='code'?'code-slash-outline':item.kind==='zip'?'archive-outline':item.kind==='library'?'library-outline':'folder-outline';

  const action = (label: string, onPress: () => void, icon: React.ComponentProps<typeof Ionicons>['name'],menu?:{text:string;onPress:()=>void;style?:'destructive'}[]) =>
    <Pressable accessibilityRole="button" disabled={loading||busy||edits.busy} onPress={onPress}
      onLongPress={menu?.length?()=>showDialog(label,undefined,[...menu,{text:accountMessage('cancel','Cancel'),style:'cancel'}]):undefined}
      onPointerDown={menu?.length?event=>{if(event.nativeEvent.button===2)showDialog(label,undefined,[...menu,{text:accountMessage('cancel','Cancel'),style:'cancel'}]);}:undefined}
      accessibilityActions={menu?.map(item=>({name:item.text,label:item.text}))}
      onAccessibilityAction={event=>menu?.find(item=>item.text===event.nativeEvent.actionName)?.onPress()}
      style={({pressed})=>({minHeight:44,flexDirection:'row',alignItems:'center',gap:8,padding:8,borderRadius:10,backgroundColor:pressed?colors.soft:'transparent'})}>
      <Ionicons accessible={false} name={icon} size={19} color={colors.accent}/>
      <Text style={{color:colors.ink,flexShrink:1}}>{label}</Text>
    </Pressable>;
  function fileActions(file:NonNullable<typeof files>['files'][number]){
    return !service&&file.browseable&&file.editable?([
        ...(file.writable?[[accountMessage('lvReplace',"Replace"),'cloud-upload-outline',()=>void replace(file.id)] as const]:[]),
        ...(files?.canUpload&&file.writable?[[accountMessage('lvMove',"Move"),'arrow-forward-outline',()=>edits.setMoving({...file,parent:folderId,directory:false})] as const]:[]),
        [accountMessage('pkRename',"Rename"),'pencil-outline',()=>edits.setRename({file,name:file.name})],
        [accountMessage('dirDelete',"Delete"),'trash-outline',()=>showDialog(formatAccountMessage('fiRemoveConfirm',{name:file.name}),undefined,[
          {text:accountMessage('cancel','Cancel'),style:'cancel'},{text:accountMessage('uiDeleteFileAction','Delete file'),style:'destructive',onPress:()=>void edits.change(file,'DELETE',{})},
        ]),true],
      ] as const):[];
  }
  function showLibraryFileMenu(id:string){
    const file=files?.files.find(item=>item.id===id);
    if(!file||edits.busy)return;
    const actions=fileActions(file).map(([text,,onPress,destructive])=>({
      text,onPress,style:destructive?'destructive' as const:undefined
    }));
    showDialog(file.name,undefined,[
      {text:accountMessage('fiDownloadOriginal','Download original'),onPress:()=>void shareDownload(filePath+'/'+file.id,file.name+(service?'.age':''),token)
        .catch(()=>setDownloadError(accountMessage('uiFileDownloadError','Could not download this file.')))},
      ...actions,{text:accountMessage('cancel','Cancel'),style:'cancel'}
    ]);
  }
  const fileRow={flexDirection:'row' as const,alignItems:'center' as const,borderTopWidth:1,borderColor:colors.line,minHeight:45,gap:8};
  return <View style={{gap:12}}>
    {back&&<Pressable accessibilityRole="button" onPress={back} style={{minHeight:44,justifyContent:'center'}}>
      <Text style={{color:colors.accent}}>{service?accountMessage('uiBackToStorage',"Back to storage"):accountMessage('fiBackToFiles',"Back to your files")}</Text>
    </Pressable>}
    {(collection||folderId)&&!openCollection&&action(formatAccountMessage('uiBackName',{name:app.name}),()=>{setCollection('');setFolderId(null);},'arrow-back')}
    {!collection&&!!files?.breadcrumbs?.length&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
      {files.breadcrumbs.map(c=><Pressable key={c.id} accessibilityRole="button" onPress={()=>setFolderId(c.id)} style={{paddingHorizontal:10,paddingVertical:6,borderRadius:8,backgroundColor:colors.soft}}><Text style={{color:colors.ink}}>{c.name}</Text></Pressable>)}
    </View>}
    <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
      <AppIcon icon={app.icon} color={colors.accent}/>
      <Text accessibilityRole="header" style={{fontWeight:'700',fontSize:18,color:colors.ink,flex:1}}>{collection || activeCrumb?.name || app.name}</Text>
    </View>
    {!service&&!collection&&files?.canUpload&&action(accountMessage('uiUploadHere',"Upload here"),()=>void upload(),'cloud-upload-outline')}
    {!service&&!collection&&files?.canCreate&&<View style={{flexDirection:'row',flexWrap:'wrap'}}>
      {action(accountMessage('fiNewFolder',"New folder"),()=>edits.setFolderDraft({name:'',parent:folderId}),'folder-outline')}
      {action(accountMessage('uiNewLibrary',"New library"),()=>edits.setFolderDraft({name:'',parent:folderId,library:true}),'library-outline')}
    </View>}
    {!collection&&edits.moving&&<View>
      <Text style={{color:colors.ink}}>{formatAccountMessage('uiMovingName',{name:edits.moving.name})}</Text>
      {(edits.moving.directory?files?.canCreate:files?.canUpload)&&edits.moving.parent!==folderId&&edits.moving.id!==folderId&&
        action(accountMessage('dpMoveHere',"Move here"),()=>void edits.moveHere(folderId),'arrow-forward-outline')}
      {action(accountMessage('uiCancelMove',"Cancel move"),()=>edits.setMoving(undefined),'close-outline')}
    </View>}
    {edits.folderDraft&&<View style={{gap:8}}>
      <TextInput accessibilityLabel={accountMessage('fiFolderName',"Folder name")} maxLength={160} value={edits.folderDraft.name} onChangeText={name=>{
        if(edits.folderDraft)edits.setFolderDraft({...edits.folderDraft,name});
      }} style={{color:colors.ink,minHeight:44,borderColor:colors.line,borderWidth:1,paddingHorizontal:8}}/>
      {action(accountMessage('nfSaveFolder',"Save folder"),edits.saveFolder,'checkmark-outline')}
      {action(accountMessage('cancel',"Cancel"),()=>edits.setFolderDraft(undefined),'close-outline')}
    </View>}
    {transfers.rows.map(row=><View key={row.key} style={{flexDirection:'row',alignItems:'center',gap:12}}>
      <Text accessibilityLiveRegion="polite" style={{color:colors.ink,flex:1}}>{row.finishing?accountMessage('uiSaving',"Saving"):(formatAccountMessage('uiUploadingName',{name:Math.floor(row.sent/Math.max(1,row.size)*100)+'%'}))} · {row.name}</Text>
      {!row.finishing&&action(accountMessage('cancel',"Cancel"),()=>transfers.cancel(row.key),'close-outline')}
    </View>)}
    <Text style={{color:colors.muted}}>{service?accountMessage('uiServiceStorage',"Service storage"):accountMessage('uiAppFolder',"App folder")} · {formatBytes(service?app.bytes:app.visibleBytes??app.bytes)}</Text>
    {service&&<View style={{flexDirection:'row',gap:8,alignItems:'flex-start'}}>
      <Ionicons accessible={false} name="lock-closed-outline" color={colors.muted} size={17}/>
      <Text style={{flex:1,color:colors.muted}}>{accountMessage('sealedDownloadHint','Downloads are encrypted. To open a .age file, you need this app’s export key from the server operator.')}</Text>
    </View>}
    {!collection&&specializedLibrary&&folderKind&&<LibraryViewer kind={folderKind} items={files?.files??[]} token={token}
      mediaPathPrefix={'/account/'+filePath} apiPathPrefix={filePath} request={request} canEdit={false}
      onItemMenu={item=>showLibraryFileMenu(item.id)}
      onOpenPreview={openPreview?(item)=>openPreview({item,kind:folderKind,items:files?.files??[],token,request,mediaPathPrefix:'/account/'+filePath,apiPathPrefix:filePath,canEdit:false,onMove:!service&&files?.canUpload?target=>markFileForMove(target.id):undefined,onReplace:!service?target=>void replace(target.id):undefined,onRename:!service?(target,name)=>{const match=files?.files.find(f=>f.id===target.id);if(!match?.browseable||!match?.editable)return Promise.reject(new Error('This file cannot be renamed.'));return edits.change(match,'PUT',{name});}:undefined,onDelete:!service?target=>{const match=files?.files.find(f=>f.id===target.id);if(!match?.browseable||!match?.editable)return;showDialog(formatAccountMessage('fiRemoveConfirm',{name:target.name}),undefined,[{text:accountMessage('cancel','Cancel'),style:'cancel'},{text:accountMessage('uiDeleteFileAction','Delete file'),style:'destructive',onPress:()=>void edits.change(match,'DELETE',{})}]);}:undefined,onDownload:target=>{setDownloadError('');void shareDownload(filePath+'/'+target.id,target.name,token).catch(()=>setDownloadError(accountMessage('uiFileDownloadError','Could not download this file.')));},onRefresh:async()=>{reload();}}):undefined}
      onDownload={item=>{setDownloadError('');void shareDownload(filePath+'/'+item.id,item.name,token).catch(()=>setDownloadError(accountMessage('uiFileDownloadError','Could not download this file.')));}}
      onMove={!service&&files?.canUpload?item=>markFileForMove(item.id):undefined}
      onReplace={!service?item=>void replace(item.id):undefined}
      onRename={!service?(item,name)=>{const match=files?.files.find(f=>f.id===item.id);if(!match?.browseable||!match?.editable)return Promise.reject(new Error('This file cannot be renamed.'));return edits.change(match,'PUT',{name});}:undefined}
      onDelete={!service?item=>{const match=files?.files.find(f=>f.id===item.id);if(!match?.browseable||!match?.editable)return;showDialog(formatAccountMessage('fiRemoveConfirm',{name:item.name}),undefined,[{text:accountMessage('cancel','Cancel'),style:'cancel'},{text:accountMessage('dirDelete','Delete'),style:'destructive',onPress:()=>void edits.change(match,'DELETE',{})}],);}:undefined}
      onRefresh={async()=>{reload();}} colors={colors}/>}
    {app.canManage&&!service&&!folderId&&action(accountMessage('uiNewRecord',"New record"),()=>editor.create(collection),'add-outline')}
    {app.canManage&&!service&&draft&&<View style={{gap:8}}>
      {!draft.revision&&<>
        <TextInput accessibilityLabel={accountMessage('uiCollection',"Collection")} placeholder={accountMessage('uiCollection',"Collection")} placeholderTextColor={colors.muted} value={draft.collection}
          onChangeText={value=>setDraft({...draft,collection:value})} autoCapitalize="none" style={{color:colors.ink,minHeight:44,borderColor:colors.line,borderWidth:1,paddingHorizontal:8}}/>
        <TextInput accessibilityLabel={accountMessage('uiRecordID',"Record ID")} placeholder={accountMessage('uiRecordID',"Record ID")} placeholderTextColor={colors.muted} value={draft.id}
          onChangeText={value=>setDraft({...draft,id:value})} autoCapitalize="none" style={{color:colors.ink,minHeight:44,borderColor:colors.line,borderWidth:1,paddingHorizontal:8}}/>
      </>}
      <TextInput accessibilityLabel={accountMessage('uiJSONData',"JSON data")} multiline value={draft.json} onChangeText={json=>setDraft({...draft,json})}
        autoCapitalize="none" autoCorrect={false} style={{color:colors.ink,minHeight:110,borderColor:colors.line,borderWidth:1,padding:8}}/>
      {action(accountMessage('uiSaveRecord',"Save record"),()=>void editor.submit(),'checkmark-outline')}
      {action(accountMessage('cancel',"Cancel"),()=>setDraft(undefined),'close-outline')}
      {!!draft.revision&&action(accountMessage('uiRemoveRecord',"Remove record"),()=>showDialog(accountMessage('uiRemoveThisRecord',"Remove this record?"),accountMessage('uiRecordDeleteHint','This permanently deletes the record.'),[
        {text:accountMessage('cancel','Cancel'),style:'cancel'},{text:accountMessage('pkRemove','Remove'),style:'destructive',onPress:()=>void editor.submit(true)},
      ]),'trash-outline')}
    </View>}
    {edits.rename&&<View style={{gap:8}}>
      <TextInput accessibilityLabel={accountMessage('lvFileName',"File name")} maxLength={160} value={edits.rename.name} onChangeText={name=>{
        if(edits.rename)edits.setRename({...edits.rename,name});
      }} style={{color:colors.ink,minHeight:44,borderColor:colors.line,borderWidth:1,paddingHorizontal:8}}/>
      {action(accountMessage('fiSaveName',"Save name"),()=>{if(edits.rename&&!edits.busy)void edits.change(edits.rename.file,'PUT',{name:edits.rename.name});},'checkmark-outline')}
      {action(accountMessage('cancel',"Cancel"),()=>edits.setRename(undefined),'close-outline')}
    </View>}
    {!!editor.message&&<Text accessibilityLiveRegion="polite" style={{color:colors.ink}}>{editor.message}</Text>}
    {!specializedLibrary&&<>
    <View style={fileRow}><Text accessibilityRole="header" style={{flex:1,color:colors.muted}}>{accountMessage('fiName',"Name")}</Text>
      <Text accessibilityRole="header" style={{color:colors.muted}}>{accountMessage('lvSize',"Size")}</Text></View>
    {!collection&&files?.folders?.map(item=><View style={fileRow} key={item.id}><View style={{flex:1}}>
      {action(item.name+(item.kind?' ('+libraryLabel(item.kind)+')':''),()=>setFolderId(item.id),folderIconName(item),!service&&item.editable?[
        ...(files.canUpload&&item.writable?[{text:accountMessage('lvMove','Move'),onPress:()=>edits.setMoving({...item,parent:folderId,directory:true})}]:[]),
        {text:accountMessage('pkRename','Rename'),onPress:()=>edits.setFolderDraft({item,name:item.name,parent:folderId})},
        {text:accountMessage('dirDelete','Delete'),style:'destructive',onPress:()=>showDialog(formatAccountMessage('uiDeleteNameQuestion',{name:item.name}),undefined,[
          {text:accountMessage('cancel','Cancel'),style:'cancel'},{text:accountMessage('nfDeleteFolder','Delete folder'),style:'destructive',onPress:()=>void edits.changeFolder(item,'DELETE',{})},
        ])},
      ]:undefined)}</View>
      <Text style={{color:colors.muted}}>{formatBytes(item.size??0)}</Text>
    </View>)}
    {!folderId&&folder?.collections.map(item=><View style={fileRow} key={item.collection}><View style={{flex:1}}>
      {action(item.collection,()=> (openCollection??setCollection)(item.collection),'folder-outline')}</View>
      <Text style={{color:colors.muted}}>{formatBytes(item.bytes)}</Text>
    </View>)}
    {folder?.records.map(record=><View key={record.id} style={fileRow}>
      <View style={{flex:1}}>{action(record.id+(service?'.json.age':'.json'),()=>{
        setDownloadError('');
        void shareDownload(path+'/'+encodeURIComponent(record.id),record.id+(service?'.json.age':'.json'),token).catch(()=>setDownloadError(accountMessage('uiRecordDownloadError','Could not download this record.')));
      },service?'lock-closed-outline':'document-outline',app.canManage&&!service?[{text:accountMessage('lvEdit','Edit'),onPress:()=>void editor.edit(collection,record.id)}]:undefined)}</View>
      <Text style={{color:colors.muted}}>{formatBytes(record.bytes)}</Text>
      {!compact&&app.canManage&&!service&&<Pressable accessibilityRole="button" accessibilityLabel={formatAccountMessage('uiEditName',{name:record.id})} onPress={()=>void editor.edit(collection,record.id)} style={{padding:12}} disabled={busy}>
        <Ionicons name="pencil-outline" size={19} color={colors.accent}/>
      </Pressable>}
    </View>)}
    {!!folder?.nextCursor&&action(accountMessage('uiLoadMore',"Load more"),()=>void more(),'ellipsis-horizontal')}
    {!collection&&files?.files.map(file=>{
      const actions=fileActions(file);
      const menu=actions.map(([text,,onPress,destructive])=>({text,onPress,style:destructive?'destructive' as const:undefined}));
      return <View style={fileRow} key={file.id}>
        <View style={{flex:1}}>{action(file.name+(service?'.age':''),()=>{
          setDownloadError('');
          void shareDownload(filePath+'/'+file.id,file.name+(service?'.age':''),token).catch(()=>setDownloadError(accountMessage('uiFileDownloadError','Could not download this file.')));
        },service?'lock-closed-outline':'document-outline',edits.busy?undefined:menu)}</View>
        <Text style={{color:colors.muted}}>{formatBytes(file.size)}</Text>
        {!compact&&actions.map(([label,icon,press,destructive])=><Pressable key={label} accessibilityRole="button" accessibilityLabel={label+' '+file.name}
          disabled={edits.busy} onPress={press} style={{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'}}>
          <Ionicons accessible={false} name={icon} size={18} color={destructive?colors.danger:colors.accent}/>
        </Pressable>)}
      </View>;
    })}
    </>}
    {!collection&&files?.nextCursor&&action(accountMessage('uiLoadMoreFiles',"Load more files"),()=>void moreFiles(),'ellipsis-horizontal')}
    {!loading&&!specializedLibrary&&!folder?.collections.length&&!folder?.records.length&&(collection||files&&!files.files.length&&!(files.folders?.length))&&<Text style={{color:colors.muted}}>{accountMessage('fiFolderEmpty',"This folder is empty.")}</Text>}
    {loading&&<Text accessibilityRole="progressbar" style={{color:colors.muted}}>{accountMessage('fiLoadingFolder',"Loading folder…")}</Text>}
    {!!(error||failure||downloadError||edits.failure)&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{error||failure||downloadError||edits.failure}</Text>}
  </View>;
}
