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

export default function AppFileContainer({ app, token, colors, back, service, initialCollection, openCollection }: {
  app: Container; token: string; colors: Pick<DashboardTheme,'ink'|'muted'|'accent'|'soft'|'danger'|'panel'|'line'>; back?: () => void; service?:string;
  initialCollection?:string; openCollection?:(name:string)=>void;
}) {
  const showDialog=useDialog();
  const compact=useWindowDimensions().width<650;
  const request = useCallback((path: string, data?:object, method?:string, signal?:AbortSignal) => nativeRequest(path, token, data, method, signal), [token]);
  const root=service?'app-storage/'+service+'/browse':'file-containers/'+encodeURIComponent(app.client);
  const filePath=service?'app-storage/'+service+'/files':'app-files/'+encodeURIComponent(app.client);
  const { collection, setCollection, folder, loading, error, more, path, refresh } = useAppFileContainer(root, !!(service||app.canManage), request, initialCollection);
  const {page:files,folderId,setFolderId,failure,moreFiles,reload}=useContainerFiles(filePath,!collection,request);
  const edits=useAppFileEdits(filePath,request,reload);
  const editor=useAppRecordEditor(app.client,request,refresh);
  const {draft,setDraft,busy}=editor;
  const [downloadError, setDownloadError] = useState('');
  const [creatingFolder,setCreatingFolder]=useState(false);
  const [folderName,setFolderName]=useState('');
  const [libraryToggle,setLibraryToggle]=useState(false);
  const [renamingFolder,setRenamingFolder]=useState<ContainerFolder|null>(null);
  const activeCrumb=files?.breadcrumbs?.at(-1);
  const folderKind=activeCrumb?.kind;
  const anyLibrary=isLibraryKind(folderKind);
  const canWriteFiles=!service&&!!app.canManage;

  const folderIconName=(item:ContainerFolder):React.ComponentProps<typeof Ionicons>['name']=>
    item.kind==='photos'?'images-outline':item.kind==='music'?'musical-notes-outline':item.kind==='recordings'?'mic-outline':item.kind==='notes'?'document-text-outline':item.kind==='pdfs'?'book-outline':item.kind==='code'?'code-slash-outline':item.kind==='zip'?'archive-outline':item.kind==='library'?'library-outline':'folder-outline';

  const action = (label: string, onPress: () => void, icon: React.ComponentProps<typeof Ionicons>['name'],menu?:{text:string;onPress:()=>void;style?:'destructive'}[]) =>
    <Pressable accessibilityRole="button" disabled={loading||busy||edits.busy} onPress={onPress}
      onLongPress={menu?.length?()=>showDialog(label,undefined,[...menu,{text:'Cancel',style:'cancel'}]):undefined}
      onPointerDown={menu?.length?event=>{if(event.nativeEvent.button===2)showDialog(label,undefined,[...menu,{text:'Cancel',style:'cancel'}]);}:undefined}
      accessibilityActions={menu?.map(item=>({name:item.text,label:item.text}))}
      onAccessibilityAction={event=>menu?.find(item=>item.text===event.nativeEvent.actionName)?.onPress()}
      style={({pressed})=>({minHeight:44,flexDirection:'row',alignItems:'center',gap:8,padding:8,borderRadius:10,backgroundColor:pressed?colors.soft:'transparent'})}>
      <Ionicons accessible={false} name={icon} size={19} color={colors.accent}/>
      <Text style={{color:colors.ink,flexShrink:1}}>{label}</Text>
    </Pressable>;
  const fileRow={flexDirection:'row' as const,alignItems:'center' as const,borderTopWidth:1,borderColor:colors.line,minHeight:45,gap:8};
  return <View style={{gap:12}}>
    {back&&<Pressable accessibilityRole="button" onPress={back} style={{minHeight:44,justifyContent:'center'}}>
      <Text style={{color:colors.accent}}>{service?'Back to storage':'Back to your files'}</Text>
    </Pressable>}
    {(collection||folderId)&&!openCollection&&action('Back to '+app.name,()=>{setCollection('');setFolderId(null);},'arrow-back')}
    {!collection&&!!files?.breadcrumbs?.length&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
      {files.breadcrumbs.map(c=><Pressable key={c.id} accessibilityRole="button" onPress={()=>setFolderId(c.id)} style={{paddingHorizontal:10,paddingVertical:6,borderRadius:8,backgroundColor:colors.soft}}><Text style={{color:colors.ink}}>{c.name}</Text></Pressable>)}
    </View>}
    <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
      <AppIcon icon={app.icon} color={colors.accent}/>
      <Text accessibilityRole="header" style={{fontWeight:'700',fontSize:18,color:colors.ink,flex:1}}>{collection || activeCrumb?.name || app.name}</Text>
    </View>
    <Text style={{color:colors.muted}}>{service?'Service storage':'App folder'} · {formatBytes(service?app.bytes:app.visibleBytes??app.bytes)}</Text>
    {canWriteFiles&&!collection&&<View style={{gap:6}}>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
        {action('Upload files',()=>{void pickDocumentsAsync(true).then(picked=>{if(picked.length)edits.uploadFiles(picked,folderId);}).catch(edits.report);},'cloud-upload-outline')}
        {activeCrumb&&<Pressable accessibilityRole="button" disabled={edits.busy||(!folderKind&&!!activeCrumb.convertError)} onPress={()=>void edits.convertFolder(activeCrumb.id,folderKind?'regular':'library')}
          style={{minHeight:44,flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:10,borderRadius:10,backgroundColor:colors.soft,opacity:(!folderKind&&activeCrumb.convertError)?0.45:1}}>
          <Ionicons name="settings-outline" size={18} color={colors.accent}/><Text style={{color:colors.ink}}>{folderKind?'Convert to regular folder':'Convert to library'}</Text>
        </Pressable>}
      </View>
      {activeCrumb&&!folderKind&&!!activeCrumb.convertError&&<Text style={{color:'#dc2626',fontSize:12}}>{activeCrumb.convertError}</Text>}
    </View>}
    {!collection&&anyLibrary&&folderKind&&folderKind!=='photos'&&<LibraryViewer kind={folderKind} items={files?.files??[]} token={token}
      mediaPathPrefix={'/account/'+filePath} apiPathPrefix={filePath} request={request} canEdit={canWriteFiles&&!edits.busy}
      onDownload={item=>{setDownloadError('');void shareDownload(filePath+'/'+item.id,item.name,token).catch(()=>setDownloadError('Could not download this file.'));}}
      onRename={canWriteFiles?item=>edits.setRename({file:item,name:item.name}):undefined}
      onDelete={canWriteFiles?item=>showDialog('Permanently delete '+item.name+'?',undefined,[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>void edits.change(item,'DELETE',{})}],):undefined}
      onRefresh={async()=>{reload();}} colors={colors}/>}
    {app.canManage&&!service&&!folderId&&action('New record',()=>editor.create(collection),'add-outline')}
    {canWriteFiles&&!anyLibrary&&!collection&&<View style={fileRow}>
      <Ionicons name="folder-outline" size={20} color={colors.accent}/>
      {creatingFolder?<View style={{flex:1,gap:6}}>
        <TextInput autoFocus accessibilityLabel="New folder name" placeholder="Folder name" placeholderTextColor={colors.muted} value={folderName} onChangeText={setFolderName} style={{color:colors.ink,borderWidth:1,borderColor:colors.line,borderRadius:8,padding:8}}/>
        <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
          <Pressable accessibilityRole="switch" accessibilityLabel="Library" accessibilityState={{checked:libraryToggle}} onPress={()=>setLibraryToggle(!libraryToggle)} style={{padding:8,borderRadius:8,backgroundColor:libraryToggle?colors.soft:undefined}}><Ionicons name="library-outline" size={20} color={colors.accent}/></Pressable>
          {action('Create',()=>{const n=folderName.trim();if(!n)return;setCreatingFolder(false);setFolderName('');void edits.createFolder(n,libraryToggle,folderId);},'checkmark-outline')}
          {action('Cancel',()=>setCreatingFolder(false),'close-outline')}
        </View>
      </View>:action('New folder',()=>{setFolderName('');setLibraryToggle(false);setCreatingFolder(true);},'folder-open-outline')}
    </View>}
    {renamingFolder&&<View style={{gap:8}}>
      <TextInput accessibilityLabel="Folder name" maxLength={160} value={renamingFolder.name} onChangeText={name=>setRenamingFolder({...renamingFolder,name})} style={{color:colors.ink,minHeight:44,borderColor:colors.line,borderWidth:1,paddingHorizontal:8}}/>
      {action('Save folder name',()=>{const target=renamingFolder;setRenamingFolder(null);void edits.renameFolder(target.id,target.name);},'checkmark-outline')}
      {action('Cancel',()=>setRenamingFolder(null),'close-outline')}
    </View>}
    {app.canManage&&!service&&draft&&<View style={{gap:8}}>
      {!draft.revision&&<>
        <TextInput accessibilityLabel="Collection" placeholder="Collection" placeholderTextColor={colors.muted} value={draft.collection}
          onChangeText={value=>setDraft({...draft,collection:value})} autoCapitalize="none" style={{color:colors.ink,minHeight:44,borderColor:colors.line,borderWidth:1,paddingHorizontal:8}}/>
        <TextInput accessibilityLabel="Record ID" placeholder="Record ID" placeholderTextColor={colors.muted} value={draft.id}
          onChangeText={value=>setDraft({...draft,id:value})} autoCapitalize="none" style={{color:colors.ink,minHeight:44,borderColor:colors.line,borderWidth:1,paddingHorizontal:8}}/>
      </>}
      <TextInput accessibilityLabel="JSON data" multiline value={draft.json} onChangeText={json=>setDraft({...draft,json})}
        autoCapitalize="none" autoCorrect={false} style={{color:colors.ink,minHeight:110,borderColor:colors.line,borderWidth:1,padding:8}}/>
      {action('Save record',()=>void editor.submit(),'checkmark-outline')}
      {action('Cancel',()=>setDraft(undefined),'close-outline')}
      {!!draft.revision&&action('Remove record',()=>showDialog('Remove this record?','This permanently deletes the record.',[
        {text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:()=>void editor.submit(true)},
      ]),'trash-outline')}
    </View>}
    {edits.rename&&<View style={{gap:8}}>
      <TextInput accessibilityLabel="File name" maxLength={160} value={edits.rename.name} onChangeText={name=>{
        if(edits.rename)edits.setRename({...edits.rename,name});
      }} style={{color:colors.ink,minHeight:44,borderColor:colors.line,borderWidth:1,paddingHorizontal:8}}/>
      {action('Save name',()=>{if(edits.rename&&!edits.busy)void edits.change(edits.rename.file,'PUT',{name:edits.rename.name});},'checkmark-outline')}
      {action('Cancel',()=>edits.setRename(undefined),'close-outline')}
    </View>}
    {!!editor.message&&<Text accessibilityLiveRegion="polite" style={{color:colors.ink}}>{editor.message}</Text>}
    <View style={fileRow}><Text accessibilityRole="header" style={{flex:1,color:colors.muted}}>Name</Text>
      <Text accessibilityRole="header" style={{color:colors.muted}}>Size</Text></View>
    {!collection&&files?.folders?.map(item=><View style={fileRow} key={item.id}><View style={{flex:1}}>
      {action(item.name+(item.kind?' ('+libraryLabel(item.kind)+')':''),()=>setFolderId(item.id),folderIconName(item),canWriteFiles?[
        {text:'Rename',onPress:()=>setRenamingFolder(item)},
        {text:'Delete',style:'destructive',onPress:()=>showDialog('Remove '+item.name+' and all contents?',undefined,[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>void edits.deleteFolder(item.id)}])},
      ]:undefined)}</View>
      <Text style={{color:colors.muted}}>{formatBytes(item.size??0)}</Text>
    </View>)}
    {!folderId&&folder?.collections.map(item=><View style={fileRow} key={item.collection}><View style={{flex:1}}>
      {action(item.collection,()=> (openCollection??setCollection)(item.collection),'folder-outline')}</View>
      <Text style={{color:colors.muted}}>{formatBytes(item.bytes)}</Text>
    </View>)}
    {folder?.records.map(record=><View key={record.id} style={fileRow}>
      <View style={{flex:1}}>{action(record.id+'.json',()=>{
        setDownloadError('');
        void shareDownload(path+'/'+encodeURIComponent(record.id),record.id+'.json',token).catch(()=>setDownloadError('Could not download this record.'));
      },'document-outline',app.canManage&&!service?[{text:'Edit',onPress:()=>void editor.edit(collection,record.id)}]:undefined)}</View>
      <Text style={{color:colors.muted}}>{formatBytes(record.bytes)}</Text>
      {!compact&&app.canManage&&!service&&<Pressable accessibilityRole="button" accessibilityLabel={'Edit '+record.id} onPress={()=>void editor.edit(collection,record.id)} style={{padding:12}} disabled={busy}>
        <Ionicons name="pencil-outline" size={19} color={colors.accent}/>
      </Pressable>}
    </View>)}
    {!!folder?.nextCursor&&action('Load more',()=>void more(),'ellipsis-horizontal')}
    {!collection&&files?.files.map(file=>{
      const actions=!service&&file.browseable&&file.editable?([
        ['Rename','pencil-outline',()=>edits.setRename({file,name:file.name})],
        ['Replace','swap-horizontal-outline',()=>void pickDocumentsAsync(false).then(([picked])=>{
          if(picked)edits.replace(file,{...picked,name:file.name});
        }).catch(edits.report)],
        ['Delete','trash-outline',()=>showDialog('Permanently delete '+file.name+'?',undefined,[
          {text:'Cancel',style:'cancel'},{text:'Delete file',style:'destructive',onPress:()=>void edits.change(file,'DELETE',{})},
        ])],
      ] as const):[];
      const menu=actions.map(([text,,onPress])=>({text,onPress,style:text==='Delete'?'destructive' as const:undefined}));
      return <View style={fileRow} key={file.id}>
        <View style={{flex:1}}>{action(file.name,()=>{
          setDownloadError('');
          void shareDownload(filePath+'/'+file.id,file.name,token).catch(()=>setDownloadError('Could not download this file.'));
        },'document-outline',edits.busy?undefined:menu)}</View>
        <Text style={{color:colors.muted}}>{formatBytes(file.size)}</Text>
        {!compact&&actions.map(([label,icon,press])=><Pressable key={label} accessibilityRole="button" accessibilityLabel={label+' '+file.name}
          disabled={edits.busy} onPress={press} style={{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'}}>
          <Ionicons accessible={false} name={icon} size={18} color={label==='Delete'?colors.danger:colors.accent}/>
        </Pressable>)}
      </View>;
    })}
    {edits.transfer.rows.map(row=><View key={row.key}>
      <Text accessibilityLiveRegion="polite" style={{color:colors.muted}}>{row.finishing?'Saving ': 'Replacing '}{row.name} · {row.size?Math.floor(row.sent/row.size*100):0}%</Text>
      {!row.finishing&&action('Cancel replacement',()=>edits.transfer.cancel(row.key),'close-outline')}
    </View>)}
    {!collection&&files?.nextCursor&&action('Load more files',()=>void moreFiles(),'ellipsis-horizontal')}
    {!loading&&!folder?.collections.length&&!folder?.records.length&&(collection||files&&!files.files.length)&&<Text style={{color:colors.muted}}>This folder is empty.</Text>}
    {loading&&<Text accessibilityRole="progressbar" style={{color:colors.muted}}>Loading folder…</Text>}
    {!!(error||failure||downloadError||edits.failure)&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{error||failure||downloadError||edits.failure}</Text>}
  </View>;
}
