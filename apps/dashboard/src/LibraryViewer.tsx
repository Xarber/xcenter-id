import {useEffect,useState} from 'react';
import {Pressable,ScrollView,Share,Text,TextInput,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {useVideoPlayer} from 'expo-video';
import {useEvent} from 'expo';
import * as Clipboard from 'expo-clipboard';
import {accountHost} from './native-account';
import {durationLabel,libraryLabel,type LibraryKind} from './media-library';
import {formatBytes} from './storage-summary';
import type {DashboardTheme} from './native-surfaces';

export type NativeLibraryEntry={id:string;name:string;size:number};
type ZipEntry={name:string;size:number;compressedSize:number;method:string;encrypted:boolean;directory:boolean;modified:string|null};

export default function LibraryViewer({kind,items,token,mediaPathPrefix,apiPathPrefix,request,canEdit,onDownload,onDelete,onRename,onShare,onMove,onCreateNote,onRefresh,colors}:{
  kind:LibraryKind;items:NativeLibraryEntry[];token:string;mediaPathPrefix:string;apiPathPrefix:string;
  request:(path:string,data?:object,method?:string)=>Promise<any>;canEdit:boolean;
  onDownload:(item:NativeLibraryEntry)=>void;onDelete?:(item:NativeLibraryEntry)=>void;
  onRename?:(item:NativeLibraryEntry)=>void;onShare?:(item:NativeLibraryEntry)=>void;onMove?:(item:NativeLibraryEntry)=>void;
  onCreateNote?:(name:string,content:string)=>Promise<void>;onRefresh:()=>Promise<unknown>;colors:Pick<DashboardTheme,'ink'|'muted'|'accent'|'soft'|'danger'|'panel'|'line'>;
}){
  const [selected,setSelected]=useState('');
  const active=items.find(i=>i.id===selected)??items[0];
  useEffect(()=>{if(items.length&&!items.some(i=>i.id===selected))setSelected(items[0].id);},[items,selected]);

  const audio=kind==='music'||kind==='recordings';
  const player=useVideoPlayer(audio&&active?{uri:accountHost+mediaPathPrefix+'/'+active.id+'?media=1',headers:{Authorization:'Bearer '+token,'X-AuthNJS-Native':'account-manager'},useCaching:false}:null,p=>{p.timeUpdateEventInterval=.25;});
  const {isPlaying}=useEvent(player,'playingChange',{isPlaying:player.playing});
  const {currentTime}=useEvent(player,'timeUpdate',{currentTime:0,currentLiveTimestamp:null,currentOffsetFromLive:null,bufferedPosition:0});
  const duration=player.duration||0;
  const [trackWidth,setTrackWidth]=useState(1);

  const [text,setText]=useState('');
  const [draft,setDraft]=useState('');
  const [editing,setEditing]=useState(false);
  const [saving,setSaving]=useState(false);
  const [status,setStatus]=useState('');
  const [newNote,setNewNote]=useState(false);
  const [noteName,setNoteName]=useState('');
  const [wrapCode,setWrapCode]=useState(true);
  const [zip,setZip]=useState<{entries:ZipEntry[];total:number}|null>(null);
  const [zipError,setZipError]=useState('');

  useEffect(()=>{
    if(kind!=='zip'||!active){setZip(null);setZipError('');return;}
    setZip(null);setZipError('');
    let cancelled=false;
    void request(apiPathPrefix+'/'+active.id+'?zip=1').then((res:{entries?:ZipEntry[];total?:number;error?:string})=>{
      if(cancelled)return;
      if(res.error)setZipError(res.error);else setZip({entries:res.entries??[],total:res.total??0});
    }).catch(e=>{if(!cancelled)setZipError(e instanceof Error?e.message:'Could not read this archive.');});
    return ()=>{cancelled=true;};
  },[active?.id,kind,apiPathPrefix]);

  useEffect(()=>{
    if(!active||(kind!=='notes'&&kind!=='code'))return;
    setEditing(false);setStatus('');
    void request(apiPathPrefix+'/'+active.id+'?text=1').then(res=>{
      setText(res.content??'');setDraft(res.content??'');
    }).catch(e=>setStatus(e instanceof Error?e.message:'Could not load file.'));
  },[active?.id,kind,apiPathPrefix]);

  function stepTrack(delta:number){
    if(!items.length||!active)return;
    const idx=items.findIndex(i=>i.id===active.id);
    const next=items[(idx+delta+items.length)%items.length];
    if(next)setSelected(next.id);
  }

  async function saveNote(){
    if(!active||saving)return;
    setSaving(true);setStatus('');
    try{
      await request(apiPathPrefix+'/'+active.id,{text:draft},'PATCH');
      setText(draft);setEditing(false);await onRefresh();
    }catch(e){setStatus(e instanceof Error?e.message:'Could not save file.');}
    finally{setSaving(false);}
  }

  if(kind==='library'){
    return <View style={{padding:14,borderRadius:12,borderWidth:1,borderColor:colors.line,backgroundColor:colors.soft,gap:8}}>
      <View style={{flexDirection:'row',alignItems:'center',gap:8}}><Ionicons name="library-outline" size={20} color={colors.accent}/><Text style={{color:colors.ink,fontWeight:'700'}}>Empty library</Text></View>
      <Text style={{color:colors.muted}}>Upload any file (photo, video, music, recording, note, PDF, or code). The library sets its type automatically until emptied.</Text>
    </View>;
  }

  return <View style={{gap:12}}>
    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
      <Text style={{color:colors.ink,fontWeight:'700'}}>{libraryLabel(kind)} · {items.length}</Text>
      {canEdit&&onCreateNote&&kind==='notes'&&<Pressable accessibilityRole="button" onPress={()=>setNewNote(v=>!v)} style={{paddingHorizontal:12,paddingVertical:8,borderRadius:10,backgroundColor:colors.soft}}><Text style={{color:colors.accent,fontWeight:'600'}}>New note</Text></Pressable>}
    </View>
    {newNote&&onCreateNote&&<View style={{gap:8,padding:10,borderRadius:10,borderWidth:1,borderColor:colors.line}}>
      <TextInput placeholder="Note name (note.md)" placeholderTextColor={colors.muted} value={noteName} onChangeText={setNoteName} style={{color:colors.ink,borderWidth:1,borderColor:colors.line,borderRadius:8,padding:10}}/>
      <View style={{flexDirection:'row',gap:8}}>
        <Pressable accessibilityRole="button" onPress={()=>{const n=(noteName.trim()||'Note')+'.md';void onCreateNote(n.replace(/\.md\.md$/i,'.md'),'# '+noteName.trim()+'\n\n').then(()=>{setNewNote(false);setNoteName('');});}} style={{paddingHorizontal:14,paddingVertical:10,borderRadius:10,backgroundColor:colors.accent}}><Text style={{color:'#fff',fontWeight:'600'}}>Create</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={()=>setNewNote(false)} style={{paddingHorizontal:14,paddingVertical:10,borderRadius:10,backgroundColor:colors.soft}}><Text style={{color:colors.ink}}>Cancel</Text></Pressable>
      </View>
    </View>}

    {!items.length?<Text style={{color:colors.muted}}>No files in this {libraryLabel(kind).toLowerCase()}.</Text>:<>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>
        {items.map(item=><Pressable key={item.id} accessibilityRole="button" onPress={()=>setSelected(item.id)} style={{paddingHorizontal:12,paddingVertical:8,borderRadius:10,borderWidth:1,borderColor:active?.id===item.id?colors.accent:colors.line,backgroundColor:active?.id===item.id?colors.soft:colors.panel}}>
          <Text numberOfLines={1} style={{color:colors.ink,fontWeight:active?.id===item.id?'700':'400',maxWidth:180}}>{item.name}</Text>
        </Pressable>)}
      </ScrollView>

      {active&&<View style={{padding:12,borderRadius:12,borderWidth:1,borderColor:colors.line,backgroundColor:colors.panel,gap:10}}>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <Text numberOfLines={1} style={{flex:1,color:colors.ink,fontWeight:'700'}}>{active.name}</Text>
          {kind==='code'&&<Pressable accessibilityRole="button" accessibilityLabel={wrapCode?'Use horizontal scrolling':'Wrap long lines'} accessibilityState={{selected:wrapCode}} onPress={()=>setWrapCode(v=>!v)} style={{padding:8}}><Ionicons name="text-outline" size={18} color={colors.accent}/></Pressable>}
          {canEdit&&onRename&&<Pressable accessibilityRole="button" accessibilityLabel="Rename" onPress={()=>onRename(active)} style={{padding:8}}><Ionicons name="pencil-outline" size={18} color={colors.accent}/></Pressable>}
          {onShare&&<Pressable accessibilityRole="button" accessibilityLabel="Share" onPress={()=>onShare(active)} style={{padding:8}}><Ionicons name="share-social-outline" size={18} color={colors.accent}/></Pressable>}
          {canEdit&&onMove&&<Pressable accessibilityRole="button" accessibilityLabel="Move" onPress={()=>onMove(active)} style={{padding:8}}><Ionicons name="folder-open-outline" size={18} color={colors.accent}/></Pressable>}
          {kind==='code'&&<Pressable accessibilityRole="button" accessibilityLabel="Copy code" onPress={()=>{void Clipboard.setStringAsync(text);setStatus('Copied.');}} style={{padding:8}}><Ionicons name="copy-outline" size={18} color={colors.accent}/></Pressable>}
          <Pressable accessibilityRole="button" accessibilityLabel="Download" onPress={()=>onDownload(active)} style={{padding:8}}><Ionicons name="share-outline" size={18} color={colors.accent}/></Pressable>
          {onDelete&&<Pressable accessibilityRole="button" accessibilityLabel="Delete" onPress={()=>onDelete(active)} style={{padding:8}}><Ionicons name="trash-outline" size={18} color="#dc2626"/></Pressable>}
        </View>

        {audio&&<View style={{gap:8,padding:10,borderRadius:10,backgroundColor:colors.soft}}>
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:16}}>
            <Pressable accessibilityRole="button" accessibilityLabel="Previous" onPress={()=>stepTrack(-1)}><Ionicons name="play-skip-back" size={22} color={colors.ink}/></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={isPlaying?'Pause':'Play'} onPress={()=>isPlaying?player.pause():player.play()} style={{width:44,height:44,borderRadius:22,backgroundColor:colors.accent,alignItems:'center',justifyContent:'center'}}><Ionicons name={isPlaying?'pause':'play'} size={22} color="#fff"/></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Next" onPress={()=>stepTrack(1)}><Ionicons name="play-skip-forward" size={22} color={colors.ink}/></Pressable>
          </View>
          <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
            <Text style={{color:colors.muted,fontSize:12}}>{durationLabel(currentTime)}</Text>
            <Pressable onLayout={e=>setTrackWidth(Math.max(1,e.nativeEvent.layout.width))} onPress={e=>{player.currentTime=Math.max(0,Math.min(duration,(e.nativeEvent.locationX/trackWidth)*duration));}} style={{flex:1,height:32,justifyContent:'center'}}>
              <View style={{height:4,borderRadius:2,backgroundColor:colors.line}}><View style={{height:4,width:`${duration?Math.min(100,(currentTime/duration)*100):0}%`,backgroundColor:colors.accent}}/></View>
            </Pressable>
            <Text style={{color:colors.muted,fontSize:12}}>{durationLabel(duration)}</Text>
          </View>
        </View>}

        {kind==='pdfs'&&<View style={{gap:8,padding:12,borderRadius:10,backgroundColor:colors.soft,alignItems:'flex-start'}}>
          <Text style={{color:colors.ink}}>Open this PDF using your device viewer or share sheet.</Text>
          <View style={{flexDirection:'row',gap:8}}>
            <Pressable accessibilityRole="button" onPress={()=>onDownload(active)} style={{paddingHorizontal:14,paddingVertical:10,borderRadius:10,backgroundColor:colors.accent}}><Text style={{color:'#fff',fontWeight:'600'}}>Open PDF</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={()=>void Share.share({title:active.name,message:active.name})} style={{paddingHorizontal:12,paddingVertical:10,borderRadius:10,borderWidth:1,borderColor:colors.line}}><Text style={{color:colors.ink}}>Info</Text></Pressable>
          </View>
        </View>}

        {kind==='zip'&&<View style={{gap:8,padding:12,borderRadius:10,backgroundColor:colors.soft}}>
          {zipError?<Text style={{color:colors.danger}}>{zipError}</Text>:!zip?<Text style={{color:colors.muted}}>Reading archive…</Text>:<>
            <Text style={{color:colors.muted}}>{zip.total} {zip.total===1?'entry':'entries'} · archives are listed without being extracted.</Text>
            <ScrollView style={{maxHeight:300}}>
              {zip.entries.map((entry,index)=><View key={index} style={{flexDirection:'row',alignItems:'center',gap:8,paddingVertical:6,borderBottomWidth:1,borderBottomColor:colors.line}}>
                <Ionicons name={entry.directory?'folder-outline':'document-outline'} size={16} color={colors.accent}/>
                <View style={{flex:1}}>
                  <Text selectable numberOfLines={2} style={{color:colors.ink,fontFamily:'monospace',fontSize:12}}>{entry.name}</Text>
                  <Text style={{color:colors.muted,fontSize:11}}>{entry.directory?'Folder':formatBytes(entry.size)+' · '+formatBytes(entry.compressedSize)+' compressed · '+entry.method}{entry.encrypted?' · encrypted':''}{entry.modified?' · '+entry.modified.replace('T',' '):''}</Text>
                </View>
              </View>)}
            </ScrollView>
          </>}
        </View>}

        {(kind==='notes'||kind==='code')&&(editing?<View style={{gap:8}}>
          <TextInput multiline value={draft} onChangeText={setDraft} style={{minHeight:180,textAlignVertical:'top',color:colors.ink,borderWidth:1,borderColor:colors.line,borderRadius:8,padding:10,fontFamily:kind==='code'?'monospace':undefined}}/>
          <View style={{flexDirection:'row',gap:8}}>
            <Pressable accessibilityRole="button" disabled={saving} onPress={()=>void saveNote()} style={{paddingHorizontal:14,paddingVertical:10,borderRadius:10,backgroundColor:colors.accent}}><Text style={{color:'#fff',fontWeight:'600'}}>Save</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={saving} onPress={()=>{setDraft(text);setEditing(false);}} style={{paddingHorizontal:14,paddingVertical:10,borderRadius:10,backgroundColor:colors.soft}}><Text style={{color:colors.ink}}>Cancel</Text></Pressable>
          </View>
        </View>:<View style={{gap:8}}>
          <ScrollView horizontal={kind==='code'&&!wrapCode} style={{maxHeight:260,backgroundColor:colors.soft,borderRadius:8,padding:10}}>
            <Text selectable style={{color:colors.ink,fontFamily:kind==='code'?'monospace':undefined}}>{text||'Empty file'}</Text>
          </ScrollView>
          {canEdit&&<Pressable accessibilityRole="button" onPress={()=>{setDraft(text);setEditing(true);}} style={{alignSelf:'flex-start',paddingHorizontal:12,paddingVertical:8,borderRadius:10,backgroundColor:colors.soft}}><Text style={{color:colors.accent,fontWeight:'600'}}>Edit</Text></Pressable>}
        </View>)}

        {!!status&&<Text style={{color:colors.muted}}>{status}</Text>}
      </View>}
    </>}
  </View>;
}
