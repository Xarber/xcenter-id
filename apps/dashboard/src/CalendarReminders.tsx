// SPDX-License-Identifier: AGPL-3.0-only
import {DirectoryInput} from './DirectoryViewport';
import {Ionicons} from '@expo/vector-icons';
import {useMemo,useState} from 'react';
import {Pressable,Switch,Text,View} from 'react-native';
import {accountMessage as t,accountLocale} from './account-locale';
import ListPages from './ListPages';
import {useListPage} from './list-page';
import EventTime from './EventTime';
import ReminderCheck from './ReminderCheck';
import type {DirectoryPalette} from './DirectoryToolbar';
import CalendarSectionHeading from './CalendarSectionHeading';
import {calendarDate,localDay} from './calendar-month';
import {stamp} from './directory-event';
import type {Reminder} from './pending-reminders';
import type {ReminderState} from './use-reminders';

const row={flexDirection:'row',alignItems:'center',gap:8} as const;
const accent='#7651cb';
const fold=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLocaleLowerCase();
type Editor={base?:Reminder;item:Reminder};
type Props={
  model:ReminderState;colors:DirectoryPalette;
  day:Date;query:string;choose:(date:Date)=>void;editing:(open:boolean)=>void;
};
function dueLabel(item:Reminder,search:boolean){
  const at=calendarDate(item.due,item.timeZone);
  if(!at)return item.due??t('todoUndated','No date');
  const timed=item.due!.length>8;
  return !search&&!timed?'':at.toLocaleString(accountLocale(),{
    ...(search?{dateStyle:'medium'}:{}),...(timed?{timeStyle:'short'}:{})});
}
export default function CalendarReminders({model,colors,day,query,choose,editing}:Props){
  const {ink,muted,line}=colors;
  const [editor,setEditor]=useState<Editor>(),[confirm,ask]=useState(false);
  const [undated,expand]=useState(false);
  const [discard,review]=useState('');
  const key=localDay(day),search=fold(query);
  const {items,canWrite,pending,error,loading,saving}=model;
  const conflicts=pending.filter(m=>m.conflict);
  const [dated,other]=useMemo(()=>{
    const selected:Reminder[]=[],unscheduled:Reminder[]=[];
    const stamps=new Map<Reminder,number>();
    for(const entry of items){
      if(search&&!fold(entry.title+' '+(entry.notes??'')).includes(search))continue;
      const date=calendarDate(entry.due,entry.timeZone);
      if(search||date&&localDay(date)===key){
        selected.push(entry);
        stamps.set(entry,Number(date??0));
      }else if(!date)unscheduled.push(entry);
    }
    const compare=(a:Reminder,b:Reminder)=>(stamps.get(a)??0)-(stamps.get(b)??0)||
      a.title.localeCompare(b.title,accountLocale());
    return [selected.sort(compare),unscheduled.sort(compare)];
  },[items,key,search]);
  const scheduledPages=useListPage(dated.length,search||key);
  const undatedPages=useListPage(other.length);
  const title=t('todoHeading','Reminders'),cancel=t('cancel','Cancel'),remove=t('dirDelete','Delete');
  const disabled=saving||loading;
  const label=(r:Reminder)=>r.title||t('todoUntitled','Untitled reminder');
  function open(base?:Reminder){
    const item=base??{id:'',title:'',due:key,completed:false};
    setEditor({item,base});editing(true);ask(false);
  }
  function close(){model.cancel();setEditor(undefined);editing(false);ask(false);}
  function action(text:string,press:()=>void,kind:'normal'|'primary'|'danger'='normal',blocked=false){
    return <Pressable accessibilityRole="button" disabled={saving||blocked} onPress={press}
      style={({pressed})=>({...row,justifyContent:'center',minHeight:44,paddingHorizontal:13,borderRadius:12,
        opacity:pressed||blocked?0.6:1,backgroundColor:kind==='primary'?accent:'transparent',borderWidth:1,
        borderColor:kind==='primary'?accent:line})}>
      <Text style={{fontWeight:'600',color:kind==='primary'?'white':kind==='danger'?'#d64449':ink}}>{text}</Text>
    </Pressable>;
  }
  function taskRow(item:Reminder){
    const checked=item.completed,locked=!canWrite||saving||item.readOnly||item.waiting;
    const due=dueLabel(item,!!search);
    return <View key={item.id} style={{...row,gap:2,borderBottomWidth:1,borderColor:line}}>
      <ReminderCheck checked={checked} disabled={!!locked} label={label(item)} accent={accent} muted={muted}
        onPress={()=>void model.save({...item,completed:!checked},item)}/>
      <Pressable accessibilityRole="button" accessibilityLabel={label(item)} disabled={disabled}
        onPress={()=>open(item)} style={({pressed})=>({...row,opacity:pressed?0.65:1,flex:1,minWidth:0,minHeight:52,paddingVertical:8})}>
        <View style={{flex:1,minWidth:0,gap:3}}>
          <Text numberOfLines={2} style={{fontSize:16,fontWeight:'600',color:checked?muted:ink,
            textDecorationLine:checked||item.cancelled?'line-through':'none'}}>{label(item)}</Text>
          {(!!due||!!item.notes)&&<Text numberOfLines={1} style={{color:muted}}>{[due,item.notes].filter(Boolean).join(' · ')}</Text>}
        </View>
        {!!item.local&&<Ionicons name="cloud-upload-outline" size={17} color={muted} accessibilityLabel={t('todoPending','Waiting to sync')}/>}
        <Ionicons name="chevron-forward" size={17} color={muted}/>
      </Pressable>
    </View>;
  }
  function renderEditor({item,base}:Editor){
    const readOnly=base?.readOnly||base?.waiting||!canWrite&&!error;
    const patch=(fields:Partial<Reminder>)=>setEditor({base,item:{...item,...fields}});
    const at=calendarDate(item.due,item.timeZone),timed=!!at&&item.due!.length>8;
    async function commit(deleting=false){
      if(!deleting&&!item.title.trim())return;
      if(await model.save(item,base,deleting)){
        if(!deleting&&at)choose(at);
        if(!deleting&&!at)expand(true);
        close();
      }
    }
    const input={borderWidth:1,borderColor:line,color:ink,borderRadius:12,padding:12,minHeight:46};
    const due=t('todoDue','Due date');
    const withTime=t('todoTime','Time');
    const notes=t('dirNotes','Notes');
    const name=t('todoTitle','Reminder title');
    if(readOnly)return <View style={{gap:10}}>
      <Text selectable style={{color:ink,fontSize:18,fontWeight:'600'}}>{label(item)}</Text>
      <Text style={{color:muted}}>{dueLabel(item,true)}</Text>
      {!!item.notes&&<Text selectable style={{color:ink}}>{item.notes}{item.notesTruncated?'…':''}</Text>}
      {base?.readOnly&&<Text style={{color:muted}}>{t('todoComplex','Edit repeating or cancelled reminders in your calendar app.')}</Text>}
      {action(t('shBack','Back'),close)}
    </View>;
    return <View style={{gap:12}}>
      {item.titleTruncated?<Text selectable style={{color:ink}}>{item.title}…</Text>:
        <DirectoryInput accessibilityLabel={name} placeholder={name} autoFocus={!base} placeholderTextColor={muted}
          style={input} editable={!saving} maxLength={256} value={item.title} onChangeText={value=>patch({title:value})}/>}
      {item.notesTruncated?<Text selectable style={{color:ink}}>{item.notes}…</Text>:
        <DirectoryInput accessibilityLabel={notes} placeholder={notes} placeholderTextColor={muted} style={{...input,minHeight:82,textAlignVertical:'top'}}
          editable={!saving} multiline maxLength={2048} value={item.notes??''} onChangeText={value=>patch({notes:value})}/>}
      {item.scheduleLocked?<Text style={{color:muted}}>{dueLabel(item,true)}</Text>:<>
        <View style={{...row,minHeight:44}}><Ionicons name="calendar-outline" color={muted} size={19}/>
          <Text style={{flex:1,color:ink}}>{due}</Text>
          <Switch disabled={saving} value={!!at} accessibilityLabel={due} onValueChange={v=>patch({due:v?key:''})}/>
        </View>
        {!!at&&<>
          <View pointerEvents={saving?'none':'auto'}>
            <EventTime label={t('todoWhen','Due')} value={at} dateOnly={!timed} ink={ink} change={d=>patch({due:timed?stamp(d):localDay(d)})}/>
          </View>
          <View style={{...row,minHeight:44}}><Ionicons name="time-outline" color={muted} size={19}/>
            <Text style={{flex:1,color:ink}}>{withTime}</Text>
            <Switch disabled={saving} value={timed} accessibilityLabel={withTime} onValueChange={v=>{
              const date=new Date(at);date.setHours(9,0,0,0);
              patch({due:v?stamp(date):localDay(at)});
            }}/>
          </View>
        </>}
      </>}
      {confirm&&<Text accessibilityRole="alert" style={{color:ink}}>{t('todoDelete','Delete this reminder from all synced devices?')}</Text>}
      <View style={{...row,flexWrap:'wrap'}}>
        {!!base&&!confirm&&action(remove,()=>ask(true),'danger',!canWrite)}
        <View style={{flex:1}}/>
        {action(cancel,()=>confirm?ask(false):close())}
        {confirm?action(remove,()=>void commit(true),'danger',!canWrite):
          action(t('dirSave','Save'),()=>void commit(),'primary',!canWrite||!item.title.trim())}
      </View>
    </View>;
  }
  return <View style={{gap:8}}>
    <CalendarSectionHeading colors={colors} icon="list-circle-outline" title={title} busy={loading||saving}
      label={t('todoAdd','+ Reminder')} add={canWrite&&!editor?()=>open():undefined}/>
    {!!error&&<View style={{...row,flexWrap:'wrap'}}>
      <Text accessibilityRole="alert" style={{color:ink,flex:1}}>{error}</Text>
      {!disabled&&action(t('dirRetry','Try again'),model.again)}
    </View>}
    {editor?renderEditor(editor):<>
      {!dated.length&&!loading&&!error&&<Text style={{color:muted}}>{search?t('noMatches','No results'):t('todoEmpty','No reminders on this day')}</Text>}
      {scheduledPages.total>10&&<ListPages state={scheduledPages} colors={colors} label={title}/>}
      {dated.slice(scheduledPages.start,scheduledPages.end).map(taskRow)}
      {!!other.length&&<>
        <Pressable style={{...row,minHeight:44}} onPress={()=>expand(!undated)} accessibilityRole="button" accessibilityState={{expanded:undated}} {...{'aria-expanded':undated}}>
          <Ionicons name={undated?'chevron-down':'chevron-forward'} size={16} color={muted}/>
          <Text style={{color:muted,fontWeight:'600'}}>{t('todoUndated','No date')} · {other.length}</Text>
        </Pressable>
        {undated&&<>
          {undatedPages.total>10&&<ListPages state={undatedPages} colors={colors} label={t('todoUndated','No date')}/>}
          {other.slice(undatedPages.start,undatedPages.end).map(taskRow)}
        </>}
      </>}
      {pending.some(m=>!m.conflict)&&<Text accessibilityLiveRegion="polite" style={{color:muted}}>{t('todoPending','Waiting to sync')}</Text>}
      {conflicts.map(({item,mutation})=><View key={mutation.operation} style={{borderRadius:12,padding:12,gap:9,borderColor:line,borderWidth:1}}>
        <Text accessibilityRole="alert" style={{color:ink}}>{t('todoConflict','This reminder changed elsewhere. Your offline edit is saved here for review.')}</Text>
        <Text selectable style={{color:ink,fontWeight:'600'}}>{mutation.action==='delete'?remove+' · ':''}{label(item)}</Text>
        <Text style={{color:muted}}>{dueLabel(item,true)} · {item.completed?t('todoComplete','Completed'):t('todoOpen','Incomplete')}</Text>
        {!!item.notes&&<Text selectable style={{color:ink}}>{item.notes}</Text>}
        {discard===mutation.operation?<View style={{...row,flexWrap:'wrap'}}>
          {action(cancel,()=>review(''))}{action(t('todoDiscard','Discard offline edit'),()=>void model.discard(discard),'danger')}
        </View>:action(t('todoDiscard','Discard offline edit'),()=>review(mutation.operation))}
      </View>)}
    </>}
  </View>;
}
