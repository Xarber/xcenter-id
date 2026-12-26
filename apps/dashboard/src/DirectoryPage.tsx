// SPDX-License-Identifier: AGPL-3.0-only
import CalendarReminders from './CalendarReminders';
import CalendarSectionHeading from './CalendarSectionHeading';
import {useReminders,type DirectorySession} from './use-reminders';
import EventSchedule from './EventSchedule';
import DirectorySyncNotice from './DirectorySyncNotice';
import {useDirectoryChanges} from './use-directory-changes';
import type {DirectoryEntry as Entry} from './pending-directory';
import {parseDate,canSchedule,eventDates,stamp,lastDay} from './directory-event';
import {Ionicons} from '@expo/vector-icons';
import DirectoryDetails from './DirectoryDetails';
import ContactCard,{ContactAvatar} from './ContactCard';
import {useContactNavigation,type ContactStack} from './use-contact-navigation';
import {additionalMethods,completeFields,contactAction,searchDetails} from './directory-fields';
import {useContactPortraits} from './use-contact-portraits';
import {pickPortrait} from './item-photo';
import CopyButton from './CopyButton';
import {calendarMonth,localDay} from './calendar-month';
import {useEffect,useMemo,useRef,useState} from 'react';
import {ActivityIndicator,Linking,Platform,Pressable,Text,TextInput,View} from 'react-native';
import {accountLocale,accountMessage,localizedProblem} from './account-locale';

type Friend={id:string;username:string};
function folded(value:string){
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLocaleLowerCase();
}
function contactName(item:Entry){return item.title||item.company||item.email||item.id;}
const letter=(item:Entry)=>Array.from(contactName(item).trim())[0]?.toLocaleUpperCase()||'#';
function eventLabel(item:Entry){
  if(!item.start)return '';
  const label=dateLabel(item.start);
  if(item.start.length===8){
    const through=localDay(lastDay(item));
    return label+(through>item.start?' – '+dateLabel(through):'')+' · '+accountMessage('dirDayLong','All day');
  }
  if(!item.end||item.start===item.end)return label;
  const start=parseDate(item.start),end=parseDate(item.end);
  return label+' – '+(localDay(start)===localDay(end)?end.toLocaleTimeString(accountLocale(),{timeStyle:'short'}):dateLabel(item.end));
}
function dateLabel(value:string){
  const match=/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z)?)?$/.exec(value);
  if(!match)return value;
  const [,year,month,day,hour,minute,second,utc]=match;
  const date=new Date(year+'-'+month+'-'+day+'T'+(hour??'00')+':'+(minute??'00')+':'+(second??'00')+(utc??''));
  if(!Number.isFinite(date.getTime()))return value;
  return date.toLocaleString(accountLocale(),{dateStyle:'medium',...(hour?{timeStyle:'short' as const}:{})});
}

export default function DirectoryPage({kind,colors,request,cached,offline,navigation,owner,outbox}:DirectorySession&{
  navigation?:ContactStack;
  kind:'calendar'|'contacts';colors:{ink:string;muted:string;line:string};
}){
  const [reload,retry]=useState(0);
  const calendar=kind==='calendar';
  const contacts=useContactNavigation(!calendar,navigation);
  const reminders=useReminders(calendar&&contacts.active,{owner,outbox,cached,request,offline});
  const [editingTask,editTask]=useState(false);
  const contact=contacts.current;
  const changes=useDirectoryChanges(kind,contacts.active,{owner,offline,outbox,request,cached},reload,()=>retry(value=>value+1));
  const {items,setItems}=changes;
  const cachedPortrait=useContactPortraits(contacts.active&&!calendar?items:undefined,offline,cached,request,contact?.id);
  const portrait=(item:Entry)=>item.photo===undefined?cachedPortrait(item):item.photo??undefined;
  const [fetching,setPending]=useState(true);
  const pending=fetching||!changes.ready;
  const [query,setQuery]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    if(!contacts.active)return;
    let live=true,settled=false;
    setPending(true);
    if(!offline)void cached(kind).then(data=>{
      if(live&&!settled&&Array.isArray(data?.items))setItems(data.items);
    }).catch(()=>{});
    if(!stale)setError('');
    request(kind).then(result=>{if(live)setItems(result.items);})
      .catch(reason=>{if(live){setError(localizedProblem(reason.message));if(reason.status===401||reason.status===403)changes.clear();}})
      .finally(()=>{settled=true;if(live)setPending(false);});
    return ()=>{live=false;};
  },[kind,offline,reload,contacts.active]);
  const search=accountMessage('search','Search');
  const matches=useMemo(()=>{
    const key=folded(query);
    const list=items?.filter(item=>!key||[item.title,item.phone,item.email,item.company,item.location,item.start,item.notes,...searchDetails(item)]
      .some(field=>!!field&&folded(field).includes(key)));
    return calendar?list?.sort((a,b)=>(a.start??'').localeCompare(b.start??'')):
      list?.sort((a,b)=>contactName(a).localeCompare(contactName(b),accountLocale(),{sensitivity:'base'}));
  },[items,query,calendar]);
  const [day,pick]=useState(()=>new Date());
  const [width,measure]=useState(0);
  const split=calendar&&width>=760;
  const [draft,setDraft]=useState<Entry>();
  const baseline=useRef<Entry|undefined>(undefined);
  const [viewing,setViewing]=useState(false),[stale,setStale]=useState(false);
  const [confirm,ask]=useState(false),[busy,lock]=useState(false);
  const [links,setLinks]=useState<{book?:string;friends:Friend[];owner?:Friend;taken:Set<string>}>();
  const linkRequest=useRef(0);
  const [linkError,setLinkError]=useState(false);
  const [choosing,setChoosing]=useState(false),[notice,setNotice]=useState('');
  const ink=colors.ink,line=colors.line,muted=colors.muted;
  const row={flexDirection:'row',alignItems:'center',gap:8} as const;
  const accent='#436bce';
  function button(label:string,onPress:()=>void,primary=false,danger=false,description=label){
    return <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel={description} onPress={onPress}
      style={({pressed})=>({paddingHorizontal:12,minHeight:44,minWidth:44,alignItems:'center',justifyContent:'center',borderRadius:12,
        opacity:pressed?0.68:1,borderWidth:1,borderColor:primary?accent:line,backgroundColor:primary?accent:'transparent'})}>
      <Text style={{color:danger?'#df5555':primary?'white':ink,fontWeight:'600'}}>{label==='‹'||label==='›'?<Ionicons name={label==='‹'?'chevron-back':'chevron-forward'} size={19} color={ink}/>:label}</Text>
    </Pressable>;
  }
  function edit(entry?:Entry,preview=false){
    changes.cancel();
    setViewing(preview);setStale(false);
    baseline.current=entry;setDraft(entry);ask(false);setLinks(undefined);setChoosing(false);setNotice('');setError('');
    setLinkError(false);
  }
  useEffect(()=>{
    if(draft?.id&&!draft.local&&!calendar&&!offline&&!viewing&&contact?.kind==='contact-edit'&&contacts.active)void loadLinks(draft.id);
    return ()=>{linkRequest.current++;};
  },[draft?.id,calendar,offline,viewing,contact?.kind,contacts.active]);
  const selected=contact&&items?.find(i=>i.id===contact.id);
  useEffect(()=>{
    if(calendar)return;
    if(contact?.kind!=='contact-edit'){if(draft)edit();return;}
    if(draft?.id===contact.id)return;
    if(!contact.id)edit({id:'',title:''});
    else if(selected&&!pending)edit({...selected});
  },[calendar,contact?.id,contact?.kind,selected,pending,draft?.id]);
  function closeEditor(remove=false){
    if(calendar){edit();return;}
    if(contact)contacts.back(remove&&contact.id?2:1);
  }
  function eventDay(entry:Entry){return entry.start?.endsWith('Z')?localDay(parseDate(entry.start)):entry.start?.slice(0,8);}
  function choose(date:Date){
    if(busy)return;
    pick(date);
    if(calendar&&draft&&!readOnly&&canSchedule(draft)){
      const start=parseDate(draft.start);
      start.setFullYear(date.getFullYear(),date.getMonth(),date.getDate());
      setDraft({...draft,...eventDates(draft,'start',start)});
    }
  }
  function add(){
    setQuery('');
    if(!calendar){contacts.push({kind:'contact-edit',id:''});return;}
    const start=new Date(day);start.setHours(9,0,0,0);
    edit({id:'',title:'',...(calendar?{start:stamp(start),end:stamp(new Date(+start+3600000))}:{})});
  }
  async function run(task:()=>Promise<void>){
    lock(true);setError('');setNotice('');
    try{await task();}catch(e){setError(e instanceof Error?localizedProblem(e.message):accountMessage('dirFailed','Request failed.'));}finally{lock(false);}
  }
  function save(remove=false){
    if(!draft||readOnly||busy||stale)return;
    void run(async()=>{
      if(!remove&&!draft.title.trim())throw Error(calendar?accountMessage('dirNeedTitle','Enter an event title.'):accountMessage('dirNeedName','Enter a name.'));
      if(!remove&&calendar&&draft.start&&draft.end&&draft.end<=draft.start&&canSchedule(draft))throw Error(accountMessage('dirEndAfter','Choose an end after the start.'));
      if(!remove&&!completeFields(draft,baseline.current))throw Error(accountMessage('dxInvalid','Complete each field, give custom fields a label and use full web addresses.'));
      const previous=baseline.current?.id?baseline.current:undefined;
      await changes.save(draft,previous,remove).catch(reason=>{
        if(reason?.status===412){setStale(true);ask(false);}
        throw reason;
      });
      closeEditor(remove);
    });
  }
  const linkPath=(friend:string)=>'friends/'+encodeURIComponent(friend)+'/contact-link';
  async function loadLinks(name:string){
    const ticket=++linkRequest.current;
    setLinkError(false);
    try{
      const [directory,index]=await Promise.all([request('friends'),request('friends/contact-links')]);
      if(ticket!==linkRequest.current)return;
      const list:Friend[]=directory.friends??[];
      const book:string|undefined=index.collection;
      const linked:{id:string;uid:string}[]=index.links??[];
      const uid:string|undefined=book&&linked.length&&list.length?
        (await request(linkPath(list[0].id)+'/'+encodeURIComponent(book)))
          .contacts.find((c:{name:string})=>c.name===name)?.uid:undefined;
      if(ticket!==linkRequest.current)return;
      const relation=linked.find(entry=>uid&&entry.uid===uid)?.id;
      setLinks({book,friends:list,owner:list.find(entry=>entry.id===relation),
        taken:new Set(linked.filter(entry=>entry.uid!==uid).map(entry=>entry.id))});
    }catch{
      if(ticket===linkRequest.current){setLinks(undefined);setLinkError(true);}
    }
  }
  function link(friend:Friend){
    if(!draft||!links||offline||busy)return;
    void run(async()=>{
      if(!links.book)throw Error(accountMessage('dirNoBook','No address book available.'));
      if(links.taken.has(friend.id))throw Error(accountMessage('dirFriendTaken','@{name} is linked to another contact. Unlink it there first.').replace('{name}',friend.username));
      const target=linkPath(friend.id)+'/'+encodeURIComponent(links.book);
      const contact=(await request(target)).contacts.find((c:{name:string})=>c.name===draft.id);
      if(!contact||contact.ambiguous)throw Error(accountMessage('dirNoUid','This contact has no unique identifier.'));
      try{await request(target,{name:contact.name,uid:contact.uid,onlyIfAvailable:true},'PUT');}
      catch(reason:any){
        if(reason?.status===409&&reason?.body?.taken)throw Error(accountMessage('dirFriendTaken','@{name} is linked to another contact. Unlink it there first.').replace('{name}',friend.username));
        const holder=links.friends.find(f=>f.id===reason?.body?.friend);
        if(reason?.status===409&&holder)throw Error(accountMessage('dirLinkedTo','Already linked to @{name}.').replace('{name}',holder.username));
        throw reason;
      }
      setChoosing(false);
      await loadLinks(draft.id);
      setNotice(accountMessage('dirNowLinked','Linked to @{name}.').replace('{name}',friend.username));
    });
  }
  function unlink(friend:Friend){
    if(!draft||offline||busy)return;
    void run(async()=>{
      await request(linkPath(friend.id),{},'DELETE');
      await loadLinks(draft.id);
      setNotice(accountMessage('dirUnlinked','Unlinked from @{name}.').replace('{name}',friend.username));
    });
  }
  function field(key:'title'|'email'|'phone'|'location'|'company'|'notes',label:string){
    const value=draft?.[key]??'';
    const long=key==='notes';
    const href=contactAction(key,value,Platform.OS==='web');
    return <View style={{gap:4}}>
      <Text style={{color:muted}}>{label}</Text>
      <View style={{...row,gap:4}}>
        <TextInput accessibilityLabel={label} editable={!busy} value={value} maxLength={long?2048:256}
          multiline={long} autoCapitalize={key==='email'?'none':key==='title'||key==='company'?'words':'sentences'}
          autoCorrect={key!=='email'&&key!=='phone'} keyboardType={key==='email'?'email-address':key==='phone'?'phone-pad':'default'}
          onChangeText={value=>setDraft(old=>old&&({...old,[key]:value}))}
          style={{flex:1,minWidth:0,padding:11,minHeight:long?92:44,textAlignVertical:long?'top':'center',color:ink,borderWidth:1,borderColor:line,borderRadius:10}}/>
        {!!href&&<Pressable accessibilityRole="link" accessibilityLabel={key==='email'?accountMessage('dirWriteEmail','Send email'):accountMessage('dirCall','Call')}
          style={{alignItems:'center',justifyContent:'center',width:44,height:44}} onPress={()=>void Linking.openURL(href).catch(()=>setError(accountMessage('dirAppError','No app is available to open this link.')))}>
          <Ionicons name={key==='email'?'mail-outline':'call-outline'} size={20} color={ink}/>
        </Pressable>}
        {(key==='email'||key==='phone')&&!!value&&<CopyButton value={value} label={accountMessage('lvCopy','Copy')+' '+label} color={ink}/>}
      </View>
    </View>;
  }
  const year=day.getFullYear(),month=day.getMonth();
  const first=(new Date(year,month,1).getDay()+6)%7;
  const days=new Date(year,month+1,0).getDate();
  const view=useMemo(()=>calendarMonth(calendar&&items?items:[],year,month),[calendar,items,year,month]);
  const visible=!calendar||query.trim()?matches:items&&(view.days.get(localDay(day))??[]);
  const readOnly=viewing||changes.blocked(draft);
  const partialMessage=accountMessage('dirRepeatPartial','Open your calendar app to see all occurrences of complex events.');
  if(contact&&(contact.kind==='contact'||contact.id&&(!draft||draft.id!==contact.id))){
    if(contact.kind==='contact'&&selected)return <View style={{gap:10}}>
      {!!error&&<Text accessibilityRole="alert" style={{color:'#df5555'}}>{error}</Text>}
      <ContactCard entry={selected} colors={colors} photo={portrait(selected)} back={()=>contacts.back(1)}
        edit={changes.blocked(selected)||pending?undefined:()=>contacts.push({kind:'contact-edit',id:contact.id})}
        failed={()=>setError(accountMessage('dirAppError','No app is available to open this link.'))}/>
    </View>;
    if(pending||selected)return <ActivityIndicator/>;
    return <View style={{gap:12}}><Text style={{color:ink}}>{error||accountMessage('dxNotFound','This contact is no longer available.')}</Text>
      {button(accountMessage('shBack','Back'),()=>contacts.back(contact.kind==='contact'?1:2))}</View>;
  }
  if(!calendar&&!!contact!==!!draft)return <ActivityIndicator/>;
  return <View onLayout={e=>measure(e.nativeEvent.layout.width)}
    style={{flexDirection:split?'row':'column',alignItems:split?'flex-start':'stretch',gap:split?24:12}}>
    {calendar&&<View style={{gap:8,...split?{flex:1,minWidth:0}:{}}}>
      <View style={row}>{button('‹',()=>pick(new Date(year,month-1,1)),false,false,accountMessage('dirPrevMonth','Previous month'))}
        <Text accessibilityRole="header" style={{flex:1,color:ink,fontWeight:'700',fontSize:18,textAlign:'center'}}>{day.toLocaleDateString(accountLocale(),{month:'long',year:'numeric'})}</Text>
        {button('›',()=>pick(new Date(year,month+1,1)),false,false,accountMessage('dirNextMonth','Next month'))}{button(accountMessage('dirToday','Today'),()=>choose(new Date()))}</View>
      <View style={{flexDirection:'row'}}>{Array.from({length:7},(_,i)=><Text key={i} style={{flex:1,color:muted,textAlign:'center'}}>{new Date(2026,0,5+i).toLocaleDateString(accountLocale(),{weekday:'short'})}</Text>)}</View>
      {Array.from({length:Math.ceil((days+first)/7)},(_,week)=><View key={week} style={{flexDirection:'row'}}>
        {Array.from({length:7},(_,i)=>{
          const n=week*7+i-first+1,date=new Date(year,month,n),selected=n===day.getDate();
          return n<1||n>days?<View key={i} style={{flex:1}}/>:<Pressable key={i} accessibilityRole="button" accessibilityState={{selected}} {...{'aria-pressed':selected}} accessibilityLabel={date.toLocaleDateString(accountLocale(),{dateStyle:'full'})}
            onPress={()=>choose(date)} style={{flex:1,alignItems:'center',justifyContent:'center',height:42}}>
            <View style={{alignItems:'center',justifyContent:'center',width:40,maxWidth:'100%',height:40,borderRadius:20,backgroundColor:selected?accent:'transparent'}}>
            <Text style={{fontWeight:'600',color:selected?'white':ink}}>{n}</Text>
            <View style={{position:'absolute',bottom:3,flexDirection:'row',gap:2}}>
              {view.days.has(localDay(date))&&<View style={{width:5,height:5,borderRadius:3,backgroundColor:selected?'white':accent}}/>}
              {reminders.dates.has(localDay(date))&&<View style={{width:5,height:5,borderRadius:3,backgroundColor:selected?'#edceff':'#a375e4'}}/>}
            </View>
            </View>
          </Pressable>;
        })}
      </View>)}
      {!!view.partial.size&&<Text style={{color:muted}}>{partialMessage}</Text>}
    </View>}
    <View style={{gap:12,...split?{flex:1,minWidth:0,paddingLeft:22,borderLeftWidth:1,borderColor:line}:{}}}>
    {!!error&&<View style={{...row,flexWrap:'wrap'}}><Text accessibilityLiveRegion="polite" style={{flexGrow:1,flexShrink:1,color:'#df5555'}}>{error}</Text>
      {draft&&stale&&!offline&&button(accountMessage('dirReload','Discard changes and reload'),()=>{edit();retry(value=>value+1);})}
      {!offline&&!busy&&!pending&&!draft&&button(accountMessage('dirRetry','Try again'),()=>retry(value=>value+1))}
    </View>}
    {!!notice&&<Text accessibilityLiveRegion="polite" style={{color:ink}}>{notice}</Text>}
    {changes.storageFailed&&<View style={{...row,flexWrap:'wrap'}}>
      <Text accessibilityRole="alert" style={{color:ink,flex:1}}>{accountMessage('todoStorage','Cannot open saved changes on this device.')}</Text>
      {button(accountMessage('dirRetry','Try again'),()=>retry(value=>value+1))}
    </View>}
    {draft&&readOnly?<View style={{gap:10,padding:14,borderWidth:1,borderColor:line,borderRadius:16}}>
      <Text accessibilityRole="header" selectable style={{color:ink,fontSize:18,fontWeight:'700'}}>{draft.title}</Text>
      {!!draft.start&&<Text selectable style={{color:muted}}>{eventLabel(draft)}</Text>}
      {[draft.location,draft.company,draft.email,draft.phone,draft.notes].map((value,index)=>value?<Text key={index} selectable style={{color:ink}}>{value}</Text>:null)}
      {!!draft.notesTruncated&&<Text style={{color:muted}}>{accountMessage('dirLongNotes','Open the full notes in your calendar or contacts app to edit them.')}</Text>}
      {!!draft.repeat?.readOnly&&<Text style={{color:muted}}>{accountMessage('dirRepeatEdit','Edit events with exceptions in your calendar app.')}</Text>}
      <DirectoryDetails calendar={calendar} colors={colors} readOnly busy value={draft} onChange={()=>{}}/>
      {button(accountMessage('shBack','Back'),()=>closeEditor())}
    </View>:draft?<View style={{gap:12}}>
      {!calendar&&<View style={{alignItems:'center',gap:10}}>
        <ContactAvatar name={draft.title} photo={draft.photo===undefined?portrait(draft):draft.photo??undefined} size={86} ink={ink}/>
        <View style={{...row,justifyContent:'center',flexWrap:'wrap'}}>
          {button(accountMessage('dxChoosePhoto','Choose photo'),()=>void run(async()=>{
            const photo=await pickPortrait(256);
            if(photo)setDraft(old=>old&&({...old,photo}));
          }))}
          {!!(draft.photo||draft.photo===undefined&&draft.hasPhoto)&&button(accountMessage('dxRemovePhoto','Remove photo'),()=>setDraft(old=>old&&({...old,photo:null})),false,true)}
        </View>
      </View>}
      {field('title',calendar?accountMessage('dirEventTitle','Event title'):accountMessage('dirFullName','Full name'))}
      {calendar?<>{field('location',accountMessage('dirLocation','Location'))}
        <EventSchedule entry={draft} colors={colors} busy={busy} onChange={patch=>{
          if(patch.start)pick(parseDate(patch.start));
          setDraft(old=>old&&({...old,...patch}));
        }}/>
      </>:<>
          {field('company',accountMessage('dirCompany','Company'))}
          {field('email',accountMessage('dirEmail','Email'))}{field('phone',accountMessage('dirPhone','Phone'))}
          {!!draft.id&&!offline&&!draft.local&&!links&&(linkError?<View style={{...row,flexWrap:'wrap'}}>
            <Text style={{color:muted,flexGrow:1,flexShrink:1}}>{accountMessage('dirLinkError','Could not load friend links.')}</Text>
            {button(accountMessage('dirRetry','Try again'),()=>void loadLinks(draft.id))}
          </View>:<ActivityIndicator/>)}
          {!!draft.id&&!offline&&!draft.local&&links?.owner&&<View style={{...row,flexWrap:'wrap'}}>
            <Text style={{flex:1,minWidth:160,color:ink}}>{accountMessage('dirLinkedFriend','Linked to friend @{name}').replace('{name}',links.owner.username)}</Text>
            {button(accountMessage('dirUnlink','Unlink'),()=>unlink(links.owner!))}</View>}
          {!!draft.id&&!offline&&!draft.local&&links&&!links.owner&&!choosing&&<View style={{alignSelf:'flex-start'}}>{button(accountMessage('dirLinkFriend','Link to friend'),()=>setChoosing(true))}</View>}
          {choosing&&!offline&&!draft.local&&links&&<View style={{gap:8}}>
            <Text style={{color:muted}}>{links.friends.length?accountMessage('dirPickFriend','Choose the friend this contact belongs to.'):accountMessage('dirNoFriends','No friends yet')}</Text>
            <View style={{...row,flexWrap:'wrap'}}>{links.friends.map(f=><View key={f.id}>{button('@'+f.username+(links.taken.has(f.id)?' · '+accountMessage('dirTaken','linked elsewhere'):''),()=>link(f))}</View>)}
              {button(accountMessage('cancel','Cancel'),()=>setChoosing(false))}</View>
          </View>}</>}
      <DirectoryDetails calendar={calendar} value={draft} colors={colors} busy={busy} onChange={patch=>setDraft(old=>old&&({...old,...patch}))}/>
      {draft.notesTruncated?<View style={{gap:6}}>
        <Text selectable style={{color:ink}}>{draft.notes}…</Text>
        <Text style={{color:muted}}>{accountMessage('dirLongNotes','Open the full notes in your calendar or contacts app to edit them.')}</Text>
      </View>:field('notes',accountMessage('dirNotes','Notes'))}
      {confirm?<><Text style={{color:ink}}>{draft.repeat?accountMessage('dirDeleteSeries','Delete every occurrence of this event on all synced devices?'):calendar?accountMessage('dirDeleteEvent','Delete this event from all synced devices?'):accountMessage('dirDeleteContact','Delete this contact from all synced devices?')}</Text>
        <View style={{...row,flexWrap:'wrap'}}>{button(accountMessage('cancel','Cancel'),()=>ask(false))}{button(accountMessage('dirDelete','Delete'),()=>save(true),false,true)}</View></>:
        <View style={{...row,flexWrap:'wrap'}}>{!!draft.id&&button(accountMessage('dirDelete','Delete'),()=>ask(true),false,true)}<View style={{flex:1}}/>{button(accountMessage('cancel','Cancel'),()=>closeEditor())}{button(accountMessage('dirSave','Save'),()=>save(),true)}</View>}
    </View>:<>
      {!editingTask&&<>
      <View style={row}><TextInput value={query} onChangeText={setQuery} accessibilityLabel={search} placeholder={search}
        placeholderTextColor={muted} style={{flex:1,minWidth:0,padding:12,borderWidth:1,borderRadius:12,borderColor:line,color:ink}}/>
        {!calendar&&changes.writable&&!pending&&button(accountMessage('dirAddContact','+ Contact'),add,true)}</View>
      {pending&&<ActivityIndicator/>}
      {calendar&&!query.trim()&&<Text accessibilityRole="header" style={{color:ink,fontWeight:'700',fontSize:17}}>
        {day.toLocaleDateString(accountLocale(),{weekday:'long',day:'numeric',month:'long'})}
      </Text>}
      </>}
      {calendar&&<CalendarReminders model={reminders} colors={colors} day={day} query={query}
        editing={editTask} choose={date=>{setQuery('');choose(date);}}/>}
      {!editingTask&&<>
      {calendar&&<View style={{borderTopWidth:1,borderColor:line,paddingTop:8}}>
        <CalendarSectionHeading colors={colors} icon="calendar-outline" title={accountMessage('todoEvents','Events')}
          label={accountMessage('dirAddEvent','+ Event')} add={changes.writable&&!pending?add:undefined}/>
      </View>}
      <DirectorySyncNotice rows={changes.queued} colors={colors} calendar={calendar} discard={changes.discard} eventLabel={eventLabel}/>
      {visible?.length===0&&<Text style={{color:muted}}>{query?accountMessage('noMatches','No results'):calendar?accountMessage('dirNoEvents','No events on this day'):accountMessage('dirNoContacts','No contacts yet')}</Text>}
      {visible?.map((item,i)=><View key={item.id+'-'+item.start}>
        {!calendar&&(!i||letter(visible[i-1])!==letter(item))&&
          <Text style={{fontWeight:'700',color:muted}} accessibilityRole="header">{letter(item)}</Text>}
        <Pressable disabled={pending&&!offline} accessibilityRole="button" onPress={()=>{
        if(!calendar){contacts.push({kind:'contact',id:item.id});return;}
        if(calendar&&query.trim()&&eventDay(item))pick(parseDate(eventDay(item)));
        const source=items?.find(entry=>entry.id===item.id);
        const read=changes.blocked(source??item);
        setQuery('');edit({...(!read&&source?source:item)},read);
      }} style={({pressed})=>({...row,opacity:pressed?0.68:1,paddingVertical:10,borderBottomWidth:1,borderColor:line})}>
        {calendar?<View style={{width:38,height:38,backgroundColor:'#657fd629',borderRadius:19,alignItems:'center',justifyContent:'center'}}>
          <Ionicons name={item.repeat?'repeat-outline':'calendar-outline'} color={ink} size={20}/></View>:
          <ContactAvatar ink={ink} name={contactName(item)} photo={portrait(item)} size={42}/>}
        <View style={{gap:3,flex:1,minWidth:0}}>
          {item.start&&<Text style={{color:muted}}>{eventLabel(item)}</Text>}
          <Text numberOfLines={1} style={{color:ink,fontWeight:'600',fontSize:17}}>{item.title||item.company||item.email||item.id}</Text>
          {calendar?!!item.location&&<Text numberOfLines={2} style={{color:muted}}>{item.location}</Text>:<>
            {!!item.phone&&<Text numberOfLines={1} style={{color:muted}}>{item.phone}</Text>}
            {!!item.email&&<Text numberOfLines={1} style={{color:muted}}>{item.email}</Text>}
          </>}
        </View>
        {!!item.local&&<Ionicons name="cloud-upload-outline" color={muted} size={19} accessibilityLabel={accountMessage('todoPending','Waiting to sync')}/>}
        {!calendar&&additionalMethods(item)>0&&<Text accessibilityLabel={accountMessage('dxAdditional','{n} more phone numbers or emails').replace('{n}',String(additionalMethods(item)))}
          style={{paddingHorizontal:9,paddingVertical:4,backgroundColor:'#657fd626',color:ink,fontWeight:'600',borderRadius:16}}>+{additionalMethods(item)}</Text>}
        <Ionicons name="chevron-forward" color={muted} size={18}/>
      </Pressable></View>)}
      </>}
    </>}
    </View>
  </View>;
}
