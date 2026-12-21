// SPDX-License-Identifier: AGPL-3.0-only
import EventTime from './EventTime';
import {calendarMonth,localDay,type CalendarEntry} from './calendar-month';
import {useEffect,useMemo,useState} from 'react';
import {ActivityIndicator,Pressable,Text,TextInput,View} from 'react-native';
import {accountLocale,accountMessage} from './account-locale';

type Friend={id:string;username:string};
type Entry=CalendarEntry&{tag?:string;email?:string;phone?:string};
function dateLabel(value:string){
  const match=/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z)?)?$/.exec(value);
  if(!match)return value;
  const [,year,month,day,hour,minute,second,utc]=match;
  const date=new Date(year+'-'+month+'-'+day+'T'+(hour??'00')+':'+(minute??'00')+':'+(second??'00')+(utc??''));
  if(!Number.isFinite(date.getTime()))return value;
  return date.toLocaleString(accountLocale(),{dateStyle:'medium',...(hour?{timeStyle:'short' as const}:{})});
}

export default function DirectoryPage({kind,colors,request,cached,offline}:{
  kind:'calendar'|'contacts';colors:{ink:string;muted:string;line:string};
  cached:(kind:string)=>Promise<any>;request:(path:string,data?:object,method?:string)=>Promise<any>;offline:boolean;
}){
  const [items,setItems]=useState<Entry[]>();
  const [pending,setPending]=useState(true);
  const [query,setQuery]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    let live=true,settled=false;
    setPending(true);
    if(!offline)void cached(kind).then(data=>{
      if(live&&!settled&&Array.isArray(data?.items))setItems(data.items);
    }).catch(()=>{});
    setError('');
    request(kind).then(result=>{if(live)setItems(result.items);})
      .catch(reason=>{if(live){setError(reason.message);if(reason.status===401||reason.status===403)setItems(undefined);}})
      .finally(()=>{settled=true;if(live)setPending(false);});
    return ()=>{live=false;};
  },[kind,offline]);
  const search=accountMessage('search','Search');
  const matches=items?.filter(item=>[item.title,item.phone,item.email,item.location,item.start]
    .some(field=>field?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
  const calendar=kind==='calendar';
  const [day,pick]=useState(()=>new Date());
  const [draft,setDraft]=useState<Entry>();
  const [confirm,ask]=useState(false),[busy,lock]=useState(false);
  const [links,setLinks]=useState<{book?:string;friends:Friend[];owner?:Friend;taken:Set<string>}>();
  const [choosing,setChoosing]=useState(false),[notice,setNotice]=useState('');
  const ink=colors.ink,line=colors.line,muted=colors.muted;
  const row={flexDirection:'row',alignItems:'center',gap:8} as const;
  const accent='#436bce';
  function button(label:string,onPress:()=>void,primary=false,danger=false){
    return <Pressable disabled={busy} accessibilityRole="button" onPress={onPress}
      style={{paddingHorizontal:12,minHeight:40,justifyContent:'center',borderRadius:12,borderWidth:1,borderColor:primary?accent:line,backgroundColor:primary?accent:'transparent'}}>
      <Text style={{color:danger?'#df5555':primary?'white':ink,fontWeight:'600'}}>{label}</Text>
    </Pressable>;
  }
  function edit(entry?:Entry){
    setDraft(entry);ask(false);setLinks(undefined);setChoosing(false);setNotice('');setError('');
    if(entry?.id&&!calendar&&!offline)void loadLinks(entry.id).catch(()=>{});
  }
  function parse(raw?:string){
    const value=raw?.replace(/^(....)(..)(..)T(..)(..)(..)(Z?)$/,'$1-$2-$3T$4:$5:$6$7');
    return value?new Date(value):new Date(NaN);
  }
  const stamp=(date:Date)=>date.toISOString().replace(/[-:]|\.\d{3}/g,'');
  function eventDay(entry:Entry){return entry.start?.endsWith('Z')?localDay(parse(entry.start)):entry.start?.slice(0,8);}
  function choose(date:Date){
    pick(date);
    if(calendar&&draft&&!draft.repeat&&draft.start?.endsWith('Z')&&draft.end?.endsWith('Z')){
      const start=parse(draft.start),end=parse(draft.end);
      if(!Number.isFinite(+start))return;
      const duration=+end-+start;
      start.setFullYear(date.getFullYear(),date.getMonth(),date.getDate());
      setDraft({...draft,start:stamp(start),end:stamp(new Date(+start+(duration>0?duration:3600000)))});
    }
  }
  function add(){
    const start=new Date(day);start.setHours(9,0,0,0);
    edit({id:'',title:'',...(calendar?{start:stamp(start),end:stamp(new Date(+start+3600000))}:{})});
  }
  async function run(task:()=>Promise<void>){
    lock(true);setError('');setNotice('');
    try{await task();}catch(e){setError(e instanceof Error?e.message:accountMessage('dirFailed','Request failed.'));}finally{lock(false);}
  }
  function save(remove=false){
    if(!draft||offline||busy)return;
    void run(async()=>{
      if(!remove&&!draft.title.trim())throw Error(calendar?accountMessage('dirNeedTitle','Enter an event title.'):accountMessage('dirNeedName','Enter a name.'));
      if(!remove&&calendar&&draft.start?.endsWith('Z')&&draft.end&&draft.end<=draft.start)throw Error(accountMessage('dirEndAfter','Choose an end after the start.'));
      const previous=items?.find(i=>i.id===draft.id);
      const data:Record<string,string|undefined>={action:remove?'delete':draft.id?'update':'create',id:draft.id||undefined,tag:draft.tag};
      for(const field of ['title','location','email','phone'] as const)if(draft[field]!==previous?.[field])data[field]=draft[field];
      if(calendar&&(draft.start!==previous?.start||draft.end!==previous?.end)){data.start=draft.start;data.end=draft.end;}
      const result=await request(kind,data);
      setItems(result.items);edit();
    });
  }
  const linkPath=(friend:string)=>'friends/'+encodeURIComponent(friend)+'/contact-link';
  // Reads every friendship's link so the editor agrees with Friends: who this contact belongs to,
  // and which friends already point at a different contact.
  async function loadLinks(name:string){
    const list:Friend[]=(await request('friends')).friends??[];
    const infos=await Promise.all(list.map(async friend=>({friend,info:await request(linkPath(friend.id))})));
    const book:string|undefined=infos.find(entry=>entry.info.collections?.[0])?.info.collections[0].id;
    if(!book){setLinks({friends:list,taken:new Set()});return;}
    const linked=infos.filter(entry=>entry.info.link?.collection===book);
    const uid:string|undefined=linked.length?(await request(linkPath(list[0].id)+'/'+encodeURIComponent(book)))
      .contacts.find((c:{name:string})=>c.name===name)?.uid:undefined;
    setLinks({book,friends:list,owner:linked.find(entry=>uid&&entry.info.link.uid===uid)?.friend,
      taken:new Set(linked.filter(entry=>entry.info.link.uid!==uid).map(entry=>entry.friend.id))});
  }
  function link(friend:Friend){
    if(!draft||!links)return;
    void run(async()=>{
      if(!links.book)throw Error(accountMessage('dirNoBook','No address book available.'));
      if(links.taken.has(friend.id))throw Error(accountMessage('dirFriendTaken','@{name} is linked to another contact. Unlink it there first.').replace('{name}',friend.username));
      const target=linkPath(friend.id)+'/'+encodeURIComponent(links.book);
      const contact=(await request(target)).contacts.find((c:{name:string})=>c.name===draft.id);
      if(!contact||contact.ambiguous)throw Error(accountMessage('dirNoUid','This contact has no unique identifier.'));
      try{await request(target,{name:contact.name,uid:contact.uid},'PUT');}
      catch(reason:any){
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
    if(!draft)return;
    void run(async()=>{
      await request(linkPath(friend.id),{},'DELETE');
      await loadLinks(draft.id);
      setNotice(accountMessage('dirUnlinked','Unlinked from @{name}.').replace('{name}',friend.username));
    });
  }
  function field(key:'title'|'email'|'phone'|'location',label:string){
    return <View style={{gap:4}}><Text style={{color:muted}}>{label}</Text>
      <TextInput accessibilityLabel={label} editable={!busy} value={draft?.[key]??''} maxLength={256}
        keyboardType={key==='email'?'email-address':key==='phone'?'phone-pad':'default'}
        onChangeText={value=>setDraft(old=>old&&({...old,[key]:value}))} style={{padding:11,color:ink,borderWidth:1,borderColor:line,borderRadius:10}}/>
    </View>;
  }
  function time(key:'start'|'end',label:string){
    const value=parse(draft?.[key]);
    if(!Number.isFinite(+value))return null;
    return <EventTime label={label} value={value} ink={ink} change={next=>{
      if(key==='start')pick(next);
      setDraft(old=>{
        if(!old)return old;
        const duration=+parse(old.end)-+parse(old.start);
        return {...old,[key]:stamp(next),...(key==='start'&&duration>0?{end:stamp(new Date(+next+duration))}:{})};
      });
    }}/>;
  }
  const year=day.getFullYear(),month=day.getMonth();
  const first=(new Date(year,month,1).getDay()+6)%7;
  const days=new Date(year,month+1,0).getDate();
  const view=useMemo(()=>calendarMonth(calendar&&items?items:[],year,month),[calendar,items,year,month]);
  const visible=!calendar||query.trim()?matches:items&&(view.days.get(localDay(day))??[]);
  const readOnly=offline||!!draft?.repeat?.readOnly;
  const partialMessage=accountMessage('dirRepeatPartial','Open your calendar app to see all occurrences of complex events.');
  return <View style={{gap:12}}>
    {calendar&&<View style={{gap:8}}>
      <View style={row}>{button('‹',()=>pick(new Date(year,month-1,1)))}
        <Text accessibilityRole="header" style={{flex:1,color:ink,fontWeight:'700',fontSize:18,textAlign:'center'}}>{day.toLocaleDateString(accountLocale(),{month:'long',year:'numeric'})}</Text>
        {button('›',()=>pick(new Date(year,month+1,1)))}{button(accountMessage('dirToday','Today'),()=>choose(new Date()))}</View>
      <View style={{flexDirection:'row'}}>{Array.from({length:7},(_,i)=><Text key={i} style={{flex:1,color:muted,textAlign:'center'}}>{new Date(2026,0,5+i).toLocaleDateString(accountLocale(),{weekday:'short'})}</Text>)}</View>
      {Array.from({length:Math.ceil((days+first)/7)},(_,week)=><View key={week} style={{flexDirection:'row'}}>
        {Array.from({length:7},(_,i)=>{
          const n=week*7+i-first+1,date=new Date(year,month,n),selected=n===day.getDate();
          return n<1||n>days?<View key={i} style={{flex:1}}/>:<Pressable key={i} accessibilityRole="button" accessibilityState={{selected}} {...{'aria-pressed':selected}} accessibilityLabel={date.toLocaleDateString(accountLocale(),{dateStyle:'full'})}
            onPress={()=>choose(date)} style={{flex:1,alignItems:'center',justifyContent:'center',height:40,borderRadius:13,backgroundColor:selected?accent:'transparent'}}>
            <Text style={{fontWeight:'600',color:selected?'white':ink}}>{n}</Text>
            {view.days.has(localDay(date))&&<View style={{position:'absolute',bottom:3,width:5,height:5,borderRadius:3,backgroundColor:selected?'white':accent}}/>}
          </Pressable>;
        })}
      </View>)}
    </View>}
    {!!view.partial.size&&<Text style={{color:muted}}>{partialMessage}</Text>}
    {!!error&&<Text accessibilityLiveRegion="polite" style={{color:'#df5555'}}>{error}</Text>}
    {!!notice&&<Text accessibilityLiveRegion="polite" style={{color:ink}}>{notice}</Text>}
    {draft&&readOnly?<View style={{gap:10,padding:14,borderWidth:1,borderColor:line,borderRadius:16}}>
      <Text accessibilityRole="header" selectable style={{color:ink,fontSize:18,fontWeight:'700'}}>{draft.title}</Text>
      {!!draft.start&&<Text selectable style={{color:muted}}>{dateLabel(draft.start)}{draft.end?' – '+dateLabel(draft.end):''}</Text>}
      {[draft.location,draft.email,draft.phone].map((value,index)=>value?<Text key={index} selectable style={{color:ink}}>{value}</Text>:null)}
      {!!draft.repeat?.readOnly&&<Text style={{color:muted}}>{accountMessage('dirRepeatEdit','Edit events with exceptions in your calendar app.')}</Text>}
      {button(accountMessage('back','Back'),()=>edit())}
    </View>:draft?<View style={{gap:12,padding:14,borderWidth:1,borderColor:line,borderRadius:16}}>
      {field('title',calendar?accountMessage('dirEventTitle','Event title'):accountMessage('dirFullName','Full name'))}
      {calendar?<>{field('location',accountMessage('dirLocation','Location'))}
        {draft.repeat?<Text style={{color:muted}}>{accountMessage('dirSeries','Changes apply to the entire series. Edit dates in your calendar app.')}</Text>:draft.start?.endsWith('Z')&&draft.end?.endsWith('Z')?<>{time('start',accountMessage('dirStarts','Starts'))}{time('end',accountMessage('dirEnds','Ends'))}</>:<Text style={{color:muted}}>{accountMessage('dirAllDay','Edit all-day or zoned times in your calendar client.')}</Text>}</>:
        <>{field('email',accountMessage('dirEmail','Email'))}{field('phone',accountMessage('dirPhone','Phone'))}
          {!!draft.id&&!links&&<ActivityIndicator/>}
          {!!draft.id&&links?.owner&&<View style={{...row,flexWrap:'wrap'}}>
            <Text style={{flex:1,minWidth:160,color:ink}}>{accountMessage('dirLinkedFriend','Linked to friend @{name}').replace('{name}',links.owner.username)}</Text>
            {button(accountMessage('dirUnlink','Unlink'),()=>unlink(links.owner!))}</View>}
          {!!draft.id&&links&&!links.owner&&!choosing&&<View style={{alignSelf:'flex-start'}}>{button(accountMessage('dirLinkFriend','Link to friend'),()=>setChoosing(true))}</View>}
          {choosing&&links&&<View style={{gap:8}}>
            <Text style={{color:muted}}>{links.friends.length?accountMessage('dirPickFriend','Choose the friend this contact belongs to.'):accountMessage('dirNoFriends','No friends yet')}</Text>
            <View style={{...row,flexWrap:'wrap'}}>{links.friends.map(f=><View key={f.id}>{button('@'+f.username+(links.taken.has(f.id)?' · '+accountMessage('dirTaken','linked elsewhere'):''),()=>link(f))}</View>)}
              {button(accountMessage('cancel','Cancel'),()=>setChoosing(false))}</View>
          </View>}</>}
      {confirm?<><Text style={{color:ink}}>{draft.repeat?accountMessage('dirDeleteSeries','Delete every occurrence of this event on all synced devices?'):calendar?accountMessage('dirDeleteEvent','Delete this event from all synced devices?'):accountMessage('dirDeleteContact','Delete this contact from all synced devices?')}</Text>
        <View style={row}>{button(accountMessage('cancel','Cancel'),()=>ask(false))}{button(accountMessage('dirDelete','Delete'),()=>save(true),false,true)}</View></>:
        <View style={{...row,flexWrap:'wrap'}}>{!!draft.id&&button(accountMessage('dirDelete','Delete'),()=>ask(true),false,true)}<View style={{flex:1}}/>{button(accountMessage('cancel','Cancel'),()=>edit())}{button(accountMessage('dirSave','Save'),()=>save(),true)}</View>}
    </View>:<>
      <View style={row}><TextInput value={query} onChangeText={setQuery} accessibilityLabel={search} placeholder={search}
        placeholderTextColor={muted} style={{flex:1,minWidth:0,padding:12,borderWidth:1,borderRadius:12,borderColor:line,color:ink}}/>
        {!offline&&!pending&&button(calendar?accountMessage('dirAddEvent','+ Event'):accountMessage('dirAddContact','+ Contact'),add,true)}</View>
      {pending&&<ActivityIndicator/>}
      {visible?.length===0&&<Text style={{color:muted}}>{query?accountMessage('noMatches','No results'):calendar?accountMessage('dirNoEvents','No events on this day'):accountMessage('dirNoContacts','No contacts yet')}</Text>}
      {visible?.map(item=><Pressable key={item.id+'-'+item.start} disabled={pending&&!offline} accessibilityRole="button" onPress={()=>{
        if(calendar&&query.trim()&&eventDay(item))pick(new Date(eventDay(item)!.replace(/^(....)(..)(..)$/,'$1-$2-$3T12:00:00')));
        const source=items?.find(entry=>entry.id===item.id);
        setQuery('');edit({...(!offline&&!item.repeat?.readOnly&&source?source:item)});
      }} style={{...row,paddingVertical:10,borderBottomWidth:1,borderColor:line}}>
        <View style={{width:38,height:38,backgroundColor:'#657fd629',borderRadius:19,alignItems:'center',justifyContent:'center'}}><Text style={{color:ink,fontWeight:'700'}}>{calendar?eventDay(item)?.slice(-2):item.title[0]?.toUpperCase()}</Text></View>
        <View style={{gap:4,flex:1}}>
          {item.start&&<Text style={{color:muted}}>{dateLabel(item.start)}</Text>}
          <Text selectable style={{color:ink,fontWeight:'600',fontSize:17}}>{item.title||item.email||item.id}</Text>
          <Text selectable style={{color:muted}}>{[item.location,item.email,item.phone].filter(Boolean).join(' · ')}</Text>
        </View><Text style={{color:muted,fontSize:21}}>›</Text>
      </Pressable>)}
    </>}
  </View>;
}
