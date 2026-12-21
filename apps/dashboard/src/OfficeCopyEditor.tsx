// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Pressable,ScrollView,Text,TextInput,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {accountMessage as t} from './account-locale';
import {changedPage,officeCopyBytes,officeSource,readOfficeCopy,type CopyOptions,type OfficeCopy} from './office-copy';
import {columnName} from './sheet-data';
import type {DocumentPage,Workbook,Presentation} from './library-document';
import SlideDeck from './SlideDeck';

type Palette={ink:string;accent:string;muted:string;line:string;danger:string};
type EditColors={colors:Palette};
type Icon=React.ComponentProps<typeof Ionicons>['name'];
function tool(label:string,icon:Icon,action:()=>void,color:string,disabled=false){
  return <Pressable accessibilityRole="button" disabled={disabled} accessibilityLabel={label} onPress={action}
    style={({pressed})=>({flexDirection:'row',alignItems:'center',gap:6,minHeight:44,paddingHorizontal:6,
      opacity:disabled?.4:pressed?.7:1})}>
    <Ionicons name={icon} color={color} size={19}/><Text style={{color,fontWeight:'600',flexShrink:1}}>{label}</Text>
  </Pressable>;
}
const rowStyle={flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:10} as const;
const field={borderWidth:1,borderRadius:10,minHeight:44,paddingHorizontal:12,paddingVertical:9} as const;

function SheetEditor({page,update,colors}:{page:Workbook;update:(page:Workbook)=>void}&EditColors){
  const [offset,setOffset]=useState(0);
  const columns=Math.max(1,...page.rows.map(row=>row.length));
  const rows=page.rows;
  function edit(r:number,c:number,value:string){
    const changed=[...rows[r]];
    while(changed.length<=c)changed.push('');
    changed[c]=value;
    update({...page,rows:rows.map((entry,i)=>i===r?changed:entry)});
  }
  return <View style={{gap:6}}>
    <ScrollView horizontal keyboardShouldPersistTaps="handled">
      <View>
        <View style={{flexDirection:'row'}}>
          <View style={{width:36}}/>
          {Array.from({length:columns},(_,c)=><Text key={c} style={{width:106,textAlign:'center',padding:6,color:colors.muted}}>{columnName(c)}</Text>)}
        </View>
        {rows.slice(offset,offset+10).map((cells,i)=><View key={offset+i} style={{flexDirection:'row',alignItems:'center'}}>
          <Text style={{width:36,color:colors.muted}}>{offset+i+1}</Text>
          {Array.from({length:columns},(_,c)=><TextInput key={c} multiline maxLength={2000}
            accessibilityLabel={columnName(c)+String(offset+i+1)}
            style={{width:106,minHeight:44,maxHeight:110,padding:7,borderWidth:.5,borderColor:colors.line,color:colors.ink}}
            value={cells[c]??''} onChangeText={value=>edit(i+offset,c,value)}/>)}
        </View>)}
      </View>
    </ScrollView>
    <View style={rowStyle}>
      {rows.length>10&&<>
        {tool(t('officeEarlierRows','Previous rows'),'chevron-back',()=>setOffset(offset-10),colors.accent,!offset)}
        <Text style={{color:colors.muted}}>{offset+1}–{Math.min(offset+10,rows.length)} / {rows.length}</Text>
        {tool(t('officeLaterRows','Next rows'),'chevron-forward',()=>setOffset(offset+10),colors.accent,offset+10>=rows.length)}
      </>}
      {tool(t('officeAddRow','Add row'),'add-circle-outline',()=>{
        update({...page,rows:[...rows,Array(columns).fill('')]});
        setOffset(Math.floor(rows.length/10)*10);
      },colors.accent,rows.length>=200)}
      {tool(t('officeAddColumn','Add column'),'add-circle-outline',()=>edit(0,columns,''),colors.accent,columns>=40)}
    </View>
  </View>;
}

function SlideText({page,update,colors}:{page:Presentation;update:(page:Presentation)=>void}&EditColors){
  const [box,select]=useState(Math.max(0,page.rectangles.findIndex(item=>!item.preview)));
  const textBox=page.rectangles[box];
  const input={...field,borderColor:colors.line,color:colors.ink,maxHeight:180};
  return <View style={{gap:8}}>
    <ScrollView horizontal keyboardShouldPersistTaps="handled" style={{flexGrow:0}}>
      {page.rectangles.map((item,index)=>item.preview?null:<Pressable key={index} accessibilityRole="button"
        accessibilityState={{selected:box===index}} onPress={()=>select(index)}
        style={{minWidth:44,maxWidth:168,minHeight:44,padding:10,borderBottomWidth:2,borderColor:box===index?colors.accent:'transparent'}}>
        <Text numberOfLines={1} style={{color:box===index?colors.accent:colors.muted}}>{item.text||String(index+1)}</Text>
      </Pressable>)}
      {tool(t('officeText','Add text'),'text-outline',()=>{
        const rectangles=[...page.rectangles,{x:.06,y:.68,w:.88,h:.2,text:'',font:.05}];
        update({...page,rectangles});select(rectangles.length-1);
      },colors.accent,page.rectangles.length>=100)}
    </ScrollView>
    {textBox&&!textBox.preview&&<TextInput multiline style={input} accessibilityLabel={t('officeSlideText','Slide text')}
      maxLength={Math.max(2000,textBox.text?.length??0)} value={textBox.text??''}
      onChangeText={text=>update({...page,rectangles:page.rectangles.map((r,i)=>i===box?{...r,text}:r)})}/>}
    <TextInput multiline style={input} accessibilityLabel={t('ldNotes','Speaker notes')}
      placeholder={t('ldNotes','Speaker notes')} placeholderTextColor={colors.muted} value={page.speakerNotes?.join('\n')??''}
      onChangeText={value=>update({...page,speakerNotes:value.split('\n')})}/>
  </View>;
}

export default function OfficeCopyEditor({options,colors,request,initial,editing,toggle}:{
  options:CopyOptions;request:(query:string,signal:AbortSignal)=>Promise<DocumentPage>;
  initial:DocumentPage;editing:boolean;toggle:(editing:boolean)=>void;
}&EditColors){
  const [draft,setDraft]=useState<OfficeCopy>();
  const [page,go]=useState(0);
  const [name,rename]=useState('');
  const [busy,working]=useState(false);
  const [message,notice]=useState('');
  const [error,warn]=useState('');
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>{controller.current?.abort();},[]);
  const type='rows' in initial?'spreadsheets':'presentations';
  if('triangles' in initial||/\.(?:csv|tsv|slides\.md)$/i.test(options.name))return null;
  const extension=type==='spreadsheets'?'.ods':'.odp';
  async function begin(){
    if(busy||'triangles' in initial)return;
    warn('');notice('');working(true);
    const attempt=new AbortController();
    controller.current=attempt;
    try{
      const data=await readOfficeCopy(type,options.name,part=>request(part,attempt.signal));
      if(attempt.signal.aborted)return;
      const selected='rows' in initial?initial.sheet:initial.slide;
      if(!data.pages[selected])throw Error('missing');
      go(selected);
      rename(options.name.replace(/\.[^.]+$/,'').slice(0,150)+' '+t('officeCopySuffix','copy'));
      setDraft(data);toggle(true);
    }catch{
      if(!attempt.signal.aborted)warn(t('officeIncomplete','Could not prepare every page. Check the preview and try a smaller document.'));
    }finally{if(!attempt.signal.aborted)working(false);}
  }
  async function save(){
    if(!draft||busy)return;
    const filename=name.trim().replace(/\.(?:odp|ods)$/i,'')+extension;
    if(filename===extension||/[\/\\\x00-\x1f]/.test(filename)||filename.toLowerCase()===options.name.toLowerCase()){
      warn(t('officeOtherName','Choose a different file name.'));return;
    }
    working(true);warn('');
    let bytes;
    try{bytes=officeCopyBytes(draft);}
    catch{working(false);warn(t('officeTooLarge','This copy exceeds the supported document limits. Reduce the content and try again.'));return;}
    try{
      const status=await options.save(officeSource(filename,bytes));
      notice(status==='queued'?t('queueWait','Waiting for connection'):t('officeSaved','Copy saved.'));
      toggle(false);setDraft(undefined);
    }catch{warn(t('officeSaveFailed','Could not save your copy. Check the folder and available space.'));}
    finally{working(false);}
  }
  function change(updated:Workbook|Presentation){if(draft&&!busy)setDraft(changedPage(draft,page,updated));}
  return <View style={{gap:10}}>
    {!editing&&<View style={rowStyle}>
      {tool(t('officeEditCopy','Edit a copy'),'create-outline',()=>void begin(),colors.accent,busy)}
      {busy&&<ActivityIndicator color={colors.accent}/>}
      {!!message&&<Text accessibilityLiveRegion="polite" style={{color:colors.muted}}>{message}</Text>}
    </View>}
    {editing&&draft&&<>
      <Text style={{color:colors.muted}}>
        {draft.type==='spreadsheets'?t('officeSheetHint','Saves displayed values as text in a new spreadsheet. Formulas and formatting stay in the original.'):
          t('officeDeckHint','Saves visible text, supported images and notes in a new presentation. Effects and unsupported layout stay in the original.')}
      </Text>
      <View style={[rowStyle,{flexWrap:'nowrap'}]}>
        <TextInput style={[field,{flex:1,minWidth:0,color:colors.ink,borderColor:colors.line}]} accessibilityLabel={t('lvName','Name')}
          maxLength={180} value={name} onChangeText={rename} editable={!busy}/>
        <Text style={{color:colors.muted}}>{extension}</Text>
      </View>
      {draft.type==='spreadsheets'?<>
        <ScrollView horizontal style={{flexGrow:0}} keyboardShouldPersistTaps="handled">
          {draft.pages.map((item,index)=><Pressable key={index} accessibilityRole="button" accessibilityState={{selected:page===index}}
            onPress={()=>go(index)} style={{padding:12,minHeight:44,borderBottomWidth:2,borderColor:page===index?colors.accent:colors.line}}>
            <Text style={{fontWeight:page===index?'700':'400',color:page===index?colors.accent:colors.ink}}>{item.sheets[index]}</Text>
          </Pressable>)}
        </ScrollView>
        <SheetEditor key={page} page={draft.pages[page]} colors={colors} update={change}/>
      </>:<>
        <SlideDeck neighbors={draft.pages} slide={draft.pages[page]} go={go} failed={false} showFrom={()=>{}}/>
        <SlideText key={page} page={draft.pages[page]} colors={colors} update={change}/>
      </>}
      <View style={[rowStyle,{justifyContent:'flex-end'}]}>
        {busy&&<ActivityIndicator color={colors.accent}/>}
        {tool(t('cancel','Cancel'),'close-outline',()=>{warn('');toggle(false);setDraft(undefined);},colors.muted,busy)}
        {tool(t('officeSaveCopy','Save copy'),'checkmark-circle-outline',()=>void save(),colors.accent,busy||!name.trim())}
      </View>
    </>}
    {!!error&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{error}</Text>}
  </View>;
}
