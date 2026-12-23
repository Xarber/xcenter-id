// SPDX-License-Identifier: AGPL-3.0-only
import {useDialog,useConfirmDialog} from './dialog-model';
import {accountLocale,accountMessage} from './account-locale';

import {useEffect,useRef,useState} from 'react';
import {Image,Switch,useWindowDimensions,View,Text,Pressable,TextInput,Linking,Platform,PermissionsAndroid} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import ItemMap,{type Pin} from './ItemMap';
import AppIcon from './AppIcon';
import {pickItemPhoto} from './item-photo';
import {requireOptionalNativeModule} from 'expo-modules-core';

// "2 hours ago" in the account language, or a date where Intl lacks relative times.
function updatedAgo(time:number,now=Date.now()){
  const seconds=Math.round((time-now)/1000);
  if(typeof Intl.RelativeTimeFormat!=='function'||Math.abs(seconds)>=7*86400)
    return new Date(time).toLocaleDateString(accountLocale());
  const format=new Intl.RelativeTimeFormat(accountLocale(),{numeric:'auto'});
  const [value,unit]:[number,Intl.RelativeTimeFormatUnit]=Math.abs(seconds)<60?[0,'second']:Math.abs(seconds)<3600?[Math.round(seconds/60),'minute']:
    Math.abs(seconds)<86400?[Math.round(seconds/3600),'hour']:[Math.round(seconds/86400),'day'];
  return format.format(value,unit);
}
type Field={label:string;value:string|boolean|number;icon:string};
type Data={name:string;icon:string;battery?:number|null;location?:{latitude:number;longitude:number}|null;fields:Field[]};
type Item={id:string;client:string;revision:number;updated:number;actor:string;from?:string;photo?:string;data:Data;sharedWith?:string[];
  alerts?:{mode:string;low:number;until_ms:number;left_count:number;seen:number}};
type App={client:string;name:string;icon?:string};
type Listing={events:{kind:string;pending:number}[];pushKey:string;items:Item[];apps:App[];friends:{id:string;name:string}[];grants:{reader:string;target:string;mode:string}[]};
type Props={settings?:boolean;compact?:boolean;openItems?:()=>void;offline:boolean;accountHost?:string;request:(path:string,data?:object)=>Promise<any>;colors:{ink:string;muted:string;line:string;accent:string;danger?:string}};
const icons=['cube','bicycle','car','headset','key','bag','phone-portrait','watch','location','speedometer','thermometer','battery-half','information-circle'] as const;
const glyph=(name:string)=>icons.find(x=>x===name)??'cube';

const native=Platform.OS!=='web'?requireOptionalNativeModule('XIDFileDrop'):null;
async function enableAlerts(){
  if(Platform.OS==='web')return 'Notification' in window&&await Notification.requestPermission()==='granted';
  if(Platform.OS==='android')return !!native?.postItemAlert&&(Number(Platform.Version)<33||
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)==='granted');
  return !!await native?.enableItemAlerts?.();
}
async function alertUser(message:string){
  if(Platform.OS==='web'){
    if(!('Notification' in window)||Notification.permission!=='granted')return false;
    const sw=await navigator.serviceWorker?.getRegistration();
    if(sw)await sw.showNotification('X-Center ID',{body:message});
    else new Notification('X-Center ID',{body:message});
    return true;
  }
  return !!await native?.postItemAlert?.(message);
}
async function locate(){
  if(Platform.OS==='web')return new Promise<number[]>((resolve,reject)=>{
    navigator.geolocation.getCurrentPosition(p=>resolve([p.coords.latitude,p.coords.longitude]),reject,
      {maximumAge:0,enableHighAccuracy:true,timeout:20000});
  });
  if(Platform.OS==='android'){
    const {ACCESS_FINE_LOCATION:fine,ACCESS_COARSE_LOCATION:coarse}=PermissionsAndroid.PERMISSIONS;
    const permissions=await PermissionsAndroid.requestMultiple([coarse,fine]);
    if(permissions[coarse]!=='granted'&&permissions[fine]!=='granted')throw Error('Permission required');
  }
  const module=requireOptionalNativeModule('XIDItemMap');
  if(!module?.locate)throw Error('Location unavailable');
  return await module.locate() as number[];
}
export default function TrackedItems({settings,compact,openItems,offline,accountHost,request,colors:c}:Props){
  const [list,setList]=useState<Listing>(),[selected,select]=useState(''),[edit,setEdit]=useState<Item>(),
    [history,setHistory]=useState<Item[]>([]),[reader,setReader]=useState(''),[error,report]=useState(''),
    [busy,setBusy]=useState(false),[lat,setLat]=useState(''),[lon,setLon]=useState('');
  const ask=useDialog(),confirm=useConfirmDialog();
  const [mark,setMark]=useState('');
  const [showFriends,setShowFriends]=useState(false),[showGrants,setShowGrants]=useState(false);
  const [showHistoryList,setShowHistoryList]=useState(false);
  const [photo,setPhoto]=useState<string|null>();
  const [contentWidth,measure]=useState(0);
  const {height}=useWindowDimensions();
  const wide=contentWidth>765;
  const mapHeight=wide?Math.max(400,Math.min(620,height*.65)):Math.max(225,Math.min(376,height*.38));
  const formEpoch=useRef(0);
  const [confirmHere,setConfirmHere]=useState(false);
  const positionRequest=useRef(0);
  useEffect(()=>()=>{positionRequest.current++;},[offline,edit?.id]);
  function focus(id:string){
    ++historyEpoch.current;
    ++positionRequest.current;
    select(id);setMark('');setHistory([]);report('');
    setShowFriends(false);setShowHistoryList(false);
  }
  async function choosePhoto(){
    const attempt=++formEpoch.current;
    try{
      const changed=await pickItemPhoto();
      if(changed&&attempt===formEpoch.current){setPhoto(changed);report('');}
    }catch{if(attempt===formEpoch.current)report(accountMessage('itemPictureFailed','Choose a different picture and try again.'));}
  }
  async function markHere(target?:Item){
    const attempt=++positionRequest.current;
    setConfirmHere(false);setBusy(true);report('');
    try{
      const [latitude,longitude]=await locate();
      if(attempt!==positionRequest.current)return;
      if(!Number.isFinite(latitude)||!Number.isFinite(longitude))throw Error();
      if(target){setMark('');await change({action:'save',id:target.id,revision:target.revision,data:{location:{latitude,longitude}}});return;}
      setLat(String(latitude));setLon(String(longitude));
    }catch{if(positionRequest.current===attempt)report(accountMessage('locationFailed','Could not get your location. Check location access and try again.'));}
    finally{setBusy(false);}
  }
  const modes=[['off',accountMessage('modeOff','Off')],['once',accountMessage('modeOnce','Once')],['three',accountMessage('modeThree','Next 3')],['hour',accountMessage('modeHour','1 hour')],['hours3',accountMessage('modeHours','3 hours')],['day',accountMessage('modeDay','1 day')],['always',accountMessage('modeAlways','Always')]];
  const endpoint='tracked-items';
  const historyEpoch=useRef(0);
  const epoch=useRef(0);
  const notified=useRef(new Set<string>());
  async function refresh(){
    const version=++epoch.current;
    const result:Listing=await request(endpoint);
    if(version!==epoch.current)return;
    setList(result);
    // Drop a selection if access is withdrawn while this screen is open.
    select(previous=>previous&&result.items.some(item=>item.id===previous)?previous:'');
    if(offline||settings)return;
    for(const event of result.events){
      if(!event.pending||version!==epoch.current)continue;
      if(await alertUser(event.kind==='friends'?accountMessage('alertFriend','New friend request.'):accountMessage('alertApps','Connected app access changed.')).catch(()=>false))
        await request(endpoint,{action:'account-alert',...event});
    }
    for(const item of result.items){
      const a=item.alerts,key=item.id+'/'+item.revision;
      if(!a||item.revision<=a.seen||notified.current.has(key))continue;
      const low=a.low&&item.data.battery!=null&&item.data.battery<=20;
      const updates=a.mode!=='off';
      if(!low&&!updates)continue;
      if(version!==epoch.current)return;
      if(await alertUser(low?accountMessage('alertLowBattery','A tracked item has low battery.'):accountMessage('alertUpdated','A tracked item was updated.')).catch(()=>false)){
        notified.current.add(key);
        await request(endpoint,{action:'ack',id:item.id,revision:item.revision});
      }
    }
  }
  useEffect(()=>{
    const run=()=>void refresh().catch(()=>report(accountMessage('itemsRefreshFailed','Could not refresh tracked items.')));
    setList(undefined);report('');
    run();const timer=offline?undefined:setInterval(run,60000);
    return ()=>{++epoch.current;++historyEpoch.current;clearInterval(timer);};
  },[offline]);
  async function showHistory(id:string){
    const sequence=++historyEpoch.current;
    try{
      const before=history.at(-1)?.revision??Number.MAX_SAFE_INTEGER;
      const result=await request(endpoint+'?id='+encodeURIComponent(id)+'&before='+before);
      if(sequence!==historyEpoch.current)return;
      if(!result.history.length)report(accountMessage('noEarlier','No earlier updates.'));
      else setHistory([...history,...result.history]);
    }catch{if(sequence===historyEpoch.current)report(accountMessage('noHistory','History unavailable.'));}
  }
  async function change(input:object){
    setBusy(true);report('');
    try{
      const response=await request(endpoint,input);
      if(response.removed){
        ++historyEpoch.current;
        ++positionRequest.current;
        select('');setHistory([]);setMark('');setEdit(undefined);
        setList(old=>old&&{...old,items:old.items.filter(item=>item.id!==response.removed)});
      }
      if(response.id){focus(response.id);setEdit(undefined);}
      await refresh();
    }catch(e){report(e instanceof Error?e.message:accountMessage('itemSaveFailed','Could not save changes.'));}
    finally{setBusy(false);}
  }
  async function configureAlerts(enabled:boolean,payload:object){
    if(enabled&&!await enableAlerts().catch(()=>false))return report(accountMessage('alertsUnavailable','Notifications are unavailable or disabled on this device.'));
    let pushError=false;
    if(Platform.OS==='web'&&enabled){
      try{
        const reg=await navigator.serviceWorker?.getRegistration();
        if(reg?.pushManager){
          const sub=await reg.pushManager.getSubscription()??await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:list!.pushKey});
          await request(endpoint,{action:'subscribe',endpoint:sub.endpoint});
        }else pushError=true;
      }catch{pushError=true;}
    }
    if(native?.scheduleItemAlerts&&enabled){
      try{
        if(!accountHost)throw new Error('No account host');
        const {ticket}=await request(endpoint,{action:'poll-ticket'});
        await native.scheduleItemAlerts(accountHost+'/account/tracked-items',ticket);
      }catch{pushError=true;}
    }
    await change(payload);
    if(pushError)report(accountMessage('backgroundAlerts','Background alerts unavailable. Keep the dashboard open.'));
  }
  function start(item?:Item){
    setConfirmHere(false);
    ++formEpoch.current;setPhoto(undefined);setMark('');
    setEdit(item??{id:'',client:'',revision:0,updated:0,actor:'',data:{name:'',icon:'cube',fields:[]}});
    setLat(String(item?.data.location?.latitude??''));setLon(String(item?.data.location?.longitude??''));report('');
  }
  const row={flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8} as const;
  const title={fontSize:17,fontWeight:'600',color:c.ink} as const;
  const heading={fontSize:15,fontWeight:'700',color:c.ink} as const;
  const text={color:c.muted,fontSize:14};
  const danger=c.danger??'#d64545';
  // Match the dashboard's tinted icon tiles and separate rounded cards.
  const tint=(color:string)=>/^#[0-9a-f]{6}$/i.test(color)?color+'26':'rgba(65,103,196,0.16)';
  const card={gap:12,padding:16,borderRadius:18,borderWidth:1,borderColor:c.line} as const;
  const tile=(icon:string,size=40)=><View style={{width:size,height:size,borderRadius:Math.round(size*0.3),alignItems:'center',justifyContent:'center',backgroundColor:tint(c.accent)}}>
    <Ionicons name={glyph(icon)} size={Math.round(size*0.55)} color={c.accent}/></View>;
  const section=(label:string,body:React.ReactNode,action?:React.ReactNode|false)=><View style={card}>
    <View style={{...row,justifyContent:'space-between',minHeight:action?44:undefined}}><Text accessibilityRole="header" style={heading}>{label}</Text>{action}</View>
    {body}</View>;
  const batteryBadge=(value:number)=>{
    const low=value<=20,color='#e4ab26';
    return <View accessible accessibilityLabel={accountMessage('batteryValue','Battery · {value}%').replace('{value}',String(value))}
      style={{flexDirection:'row',alignItems:'center',gap:4,paddingHorizontal:8,paddingVertical:4,borderRadius:999,backgroundColor:tint(color)}}>
      <Ionicons name={low?'battery-dead':value<=60?'battery-half':'battery-full'} size={15} color={color}/>
      <Text style={{color:low?danger:c.ink,fontSize:13,fontWeight:'600'}}>{value}%</Text>
    </View>;
  };
  const button=(label:string,press:()=>void,on=false,icon?:Pin['icon'])=><Pressable key={label} disabled={busy} accessibilityRole="button" accessibilityState={{selected:on}} onPress={press}
    style={({pressed})=>({...row,justifyContent:'center',flexWrap:'nowrap',minHeight:44,paddingHorizontal:14,borderRadius:12,opacity:pressed||busy?0.65:1,backgroundColor:on?'#345bc0':'transparent',borderWidth:1,borderColor:c.line})}>
    {icon&&<Ionicons name={icon} size={18} color={on?'white':c.accent}/>}<Text style={{color:on?'white':c.ink,fontWeight:'600',textAlign:'center',flexShrink:1}}>{label}</Text></Pressable>;
  const field=(label:string,value:string,set:(next:string)=>void)=><TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor={c.muted} value={value} onChangeText={set}
    style={{minHeight:44,minWidth:100,flexGrow:1,borderWidth:1,borderColor:c.line,color:c.ink,borderRadius:12,paddingHorizontal:10}}/>;
  const name=(id:string)=>id==='@dashboard'?'X-Center ID':list?.apps.find(a=>a.client===id)?.name??id;
  function details(item:Item){
    const {location,fields}=item.data;
    const coords=location&&[location.latitude,location.longitude].join(',');
    return <View style={{gap:8}}>
      <View style={{...row,flexWrap:'nowrap'}}>
        <Ionicons name="time-outline" size={17} color={c.muted}/>
        <Text style={{...text,flex:1,fontSize:13}}>{new Date(item.updated).toLocaleString(accountLocale())}{!item.from&&item.actor!==item.client?' · '+name(item.actor):''}</Text>
      </View>
      {!location&&<Text style={text}>{accountMessage('itemNoLocation','No location reported')}</Text>}
      {fields.map((f,i)=><View key={i} style={row}><Ionicons name={glyph(f.icon)} size={18} color={c.accent}/><Text style={text}>{f.label} · {String(f.value)}</Text></View>)}
      {offline&&coords&&<Text selectable style={text}>{coords}</Text>}
      {!offline&&coords&&<Pressable style={{alignSelf:'flex-end',padding:6}} accessibilityRole="link" onPress={()=>void Linking.openURL(Platform.OS==='ios'?'https://maps.apple.com/?ll='+coords+'&q='+encodeURIComponent(item.data.name):
        'https://www.openstreetmap.org/?mlat='+location.latitude+'&mlon='+location.longitude)}><Text style={{color:c.accent,fontSize:13}}>{accountMessage('openMaps','Open in Maps')} ↗</Text></Pressable>}
    </View>;
  }
  const data=edit?.data;
  const draftPhoto=photo===undefined?edit?.photo:photo;
  const portrait=(item:Item,size=42,image=item.photo)=>image?
    <Image source={{uri:'data:image/jpeg;base64,'+image}} style={{width:size,height:size,borderRadius:size/2}}/>:
    tile(item.data.icon,size);
  const iconButton=(icon:Pin['icon'],label:string,press:()=>void)=><Pressable accessibilityRole="button"
    accessibilityLabel={label} disabled={busy} onPress={press}
    style={({pressed})=>({width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center',backgroundColor:tint(c.accent),opacity:pressed||busy?.55:1})}>
    <Ionicons name={icon} size={22} color={c.accent}/></Pressable>;
  const source=(item:Item)=>item.from?accountMessage('sharedBy','Shared by @{name}').replace('{name}',item.from):name(item.client);
  const appBadge=(item:Item)=>{
    const app=!item.from&&item.client!=='@dashboard'&&list?.apps.find(a=>a.client===item.client);
    if(!app)return null;
    return <View style={{position:'absolute',right:-4,bottom:-3,padding:2,borderRadius:7,backgroundColor:'#edf2ff'}}>
      <AppIcon icon={app.icon} compact color="#2952b3"/>
    </View>;
  };
  const patch=(changes:Partial<Data>)=>edit&&setEdit({...edit,data:{...edit.data,...changes}});
  const picker=(value:string,set:(v:string)=>void)=><View style={row}>{icons.map(icon=><Pressable accessibilityRole="button" accessibilityLabel={icon} accessibilityState={{selected:value===icon}} key={icon} onPress={()=>set(icon)} style={{width:44,height:44,alignItems:"center",justifyContent:"center",borderRadius:12,borderWidth:1,borderColor:value===icon?c.accent:c.line,backgroundColor:value===icon?tint(c.accent):'transparent'}}>
    <Ionicons name={icon} size={22} color={value===icon?c.accent:c.muted}/></Pressable>)}</View>;
  if(settings)return <View style={{gap:8}}>
    {error&&<Text accessibilityRole="alert" style={{color:danger}}>{error}</Text>}
    {list&&section(accountMessage('accountAlerts','Account notifications'),<View>
      {([['friends','people-outline',accountMessage('friendRequestsLabel','Friend requests')],['apps','apps-outline',accountMessage('appChanges','Connected app changes')]] as const).map(([kind,icon,label])=>{
        const enabled=list.events.some(e=>e.kind===kind);
        return <View key={kind} style={{...row,minHeight:52,borderTopWidth:1,borderColor:c.line}}>
          <Ionicons name={icon} color={c.accent} size={20}/><Text style={{flex:1,color:c.ink}}>{label}</Text>
          <Switch accessibilityLabel={label} disabled={busy||offline} value={enabled} onValueChange={value=>void configureAlerts(value,{action:'account-alert',kind,enabled:value})}/>
        </View>;
      })}
    </View>)}
  </View>;
  if(compact)return <Pressable accessibilityRole="button" onPress={openItems}
    style={{flexDirection:'row',gap:12,alignItems:'center',padding:16,borderWidth:1,borderColor:c.line,borderRadius:18}}>
    {tile('location')}
    <View style={{flex:1,gap:4}}><Text style={title}>{accountMessage('trackedItems','Tracked items')}</Text>
      {!!list?.items.length&&<Text numberOfLines={1} style={text}>{list.items.map(item=>item.data.name).join(' · ')}</Text>}</View>
    <Ionicons name="chevron-forward" color={c.muted} size={18}/>
  </Pressable>;
  async function removeItem(item:Item){
    if(offline||busy||item.from)return;
    const label=accountMessage('itemRemove','Remove item');
    const title=accountMessage('itemRemoveTitle','Remove “{name}”?').replace('{name}',item.data.name);
    if(await confirm(title,label,accountMessage('itemRemoveDetail','This permanently deletes its history and stops sharing and notifications for this item.'))){
      await change({action:'remove',id:item.id,revision:item.revision});
    }
  }
  function notificationSettings(item:Item){
    const prefs=item.alerts;
    const mode=prefs?.left_count===0||(prefs?.until_ms&&prefs.until_ms<=Date.now())?'off':prefs?.mode??'off';
    const low=!!prefs?.low,enabled=low||mode!=='off';
    const label=accountMessage('itemNotifications','Notifications');
    const battery=accountMessage('lowBattery','Low battery (20%)');
    const updates=accountMessage('itemUpdates','Item updates');
    const save=(value:string,batteryEnabled:boolean,lowOnly=false)=>void configureAlerts(
      (batteryEnabled&&!low)||(value!=='off'&&value!==mode),{action:'alerts',id:item.id,mode:value,low:batteryEnabled,lowOnly});
    return <View style={{borderTopWidth:1,borderColor:c.line,paddingTop:6}}>
      <View style={{...row,minHeight:48,flexWrap:'nowrap'}}>
        <Ionicons name="notifications-outline" color={c.accent} size={20}/>
        <Text style={{...heading,flex:1}}>{label}</Text>
        <Switch accessibilityLabel={label} disabled={busy} value={enabled} onValueChange={on=>save(on?'once':'off',false)}/>
      </View>
      {enabled&&<>
        <View style={{...row,minHeight:48,flexWrap:'nowrap'}}>
          <Text style={{...text,flex:1}}>{battery}</Text>
          <Switch accessibilityLabel={battery} disabled={busy} value={low} onValueChange={on=>save(mode,on,true)}/>
        </View>
        <Pressable accessibilityRole="button" disabled={busy} style={{...row,minHeight:48}}
          onPress={()=>ask(updates,undefined,[
            ...modes.map(([key,text])=>({text:(key===mode?'✓  ':'')+text,onPress:()=>{if(key!==mode)save(key,low);}})),
            {text:accountMessage('cancel','Cancel'),style:'cancel'},
          ])}>
          <Text style={{...text,flex:1}}>{updates}</Text>
          <Text style={{color:c.accent}}>{modes.find(([key])=>key===mode)?.[1]}</Text>
          <Ionicons name="chevron-expand" size={17} color={c.muted}/>
        </Pressable>
      </>}
    </View>;
  }
  function itemRow(item:Item,index:number){
    return <Pressable key={item.id} accessibilityRole="button" disabled={busy} onPress={()=>focus(item.id)}
        style={({pressed})=>({...row,flexWrap:'nowrap',gap:12,minHeight:70,borderTopWidth:index?1:0,borderColor:c.line,opacity:pressed?.65:1})}>
        <View>{portrait(item)}{appBadge(item)}</View>
        <View style={{flex:1,minWidth:0,gap:3}}><Text numberOfLines={1} style={heading}>{item.data.name}</Text>
          <Text numberOfLines={2} style={{...text,fontSize:12}}>{source(item)} · {updatedAgo(item.updated)}</Text></View>
        {item.data.battery!=null&&batteryBadge(item.data.battery)}
        <Ionicons name="chevron-forward" size={16} color={c.muted}/>
      </Pressable>;
  }
  function more(item:Item){
    ask(item.data.name,undefined,[
      {text:accountMessage('editItem','Edit item'),onPress:()=>start(item)},
      {text:accountMessage('itemRemove','Remove item'),style:'destructive',onPress:()=>void removeItem(item)},
      {text:accountMessage('cancel','Cancel'),style:'cancel'}
    ]);
  }
  const disclose=(icon:Pin['icon'],label:string,open:boolean,press:()=>void,count?:number)=>
    <Pressable accessibilityRole="button" accessibilityState={{expanded:open}} onPress={press}
      style={({pressed})=>({...row,minHeight:54,borderTopWidth:1,borderColor:c.line,flexWrap:'nowrap',opacity:pressed?.6:1})}>
      <Ionicons name={icon} size={20} color={c.accent}/>
      <Text style={{...heading,flex:1}}>{label}</Text>
      {!!count&&<Text style={text}>{count}</Text>}
      <Ionicons name={open?'chevron-up':'chevron-down'} size={17} color={c.muted}/>
    </Pressable>;
  function panel(item:Item){
    const readonly=offline||!!item.from;
    return <View testID="item-details" style={card}>
      <View style={{...row,justifyContent:'space-between'}}>
        {iconButton('chevron-back',accountMessage('itemBack','All items'),()=>focus(''))}
        {!readonly&&iconButton('ellipsis-horizontal',accountMessage('itemOptions','Item options'),()=>more(item))}
      </View>
      <View style={{...row,flexWrap:'nowrap',gap:12}}>
        <View>{portrait(item,54)}{appBadge(item)}</View>
        <View style={{flex:1,gap:3,minWidth:0}}>
          <Text accessibilityRole="header" style={{...title,fontSize:20}}>{item.data.name}</Text>
          <Text style={text}>{source(item)}</Text>
        </View>
        {item.data.battery!=null&&batteryBadge(item.data.battery)}
      </View>
      {details(item)}
      {!readonly&&<>
        {mark===item.id&&<View style={{gap:8}}>
          <Text style={title}>{accountMessage('useLocationTitle','Use your current location?')}</Text>
          <Text style={text}>{accountMessage('useLocationDetail','Saving adds this location to item history. Friends and apps with access can see your update.')}</Text>
          <View style={row}>{button(accountMessage('cancel','Cancel'),()=>setMark(''))}{button(accountMessage('useLocation','Use current location'),()=>void markHere(item),true)}</View>
        </View>}
        {!mark&&button(accountMessage('markHere','Mark as here'),()=>setMark(item.id),true,'location')}
        <View>
          {notificationSettings(item)}
          {disclose('people-outline',accountMessage('itemShareSection','Sharing'),showFriends,()=>setShowFriends(!showFriends),item.sharedWith?.length)}
          {showFriends&&<View style={{gap:6,paddingBottom:12}}>
            <Text style={text}>{accountMessage('itemSharing','Share latest details with friends')}</Text>
            {list?.friends.length?list.friends.map(p=><View key={p.id} style={{...row,minHeight:48,flexWrap:'nowrap'}}>
              <Ionicons name="person-circle-outline" size={24} color={c.muted}/>
              <Text style={{...text,flex:1}} numberOfLines={1}>@{p.name}</Text>
              <Switch disabled={busy} accessibilityLabel={'@'+p.name} value={!!item.sharedWith?.includes(p.id)}
                onValueChange={enabled=>void change({action:'share',id:item.id,friend:p.id,enabled})}/>
            </View>):<Text style={text}>{accountMessage('itemAddFriend','Add a friend to share this item.')}</Text>}
          </View>}
          {disclose('time-outline',accountMessage('itemHistory','History'),showHistoryList,()=>{
            setShowHistoryList(!showHistoryList);
            if(!showHistoryList&&!history.length)void showHistory(item.id);
          })}
          {showHistoryList&&<>
        {history.filter(h=>h.revision!==item.revision).map(h=><View key={h.revision} style={{...row,paddingVertical:6,borderTopWidth:1,borderColor:c.line}}>
          <Ionicons name="time-outline" color={c.muted} size={16}/>
          <View style={{flex:1}}><Text style={{color:c.ink,fontSize:13}}>{new Date(h.updated).toLocaleString()} · {name(h.actor)}</Text>
            <Text style={text}>{[h.data.name,h.data.battery!=null?h.data.battery+'%':'',h.data.location&&[h.data.location.latitude,h.data.location.longitude].join(', '),...h.data.fields.map(f=>f.label+' '+f.value)].filter(Boolean).join(' · ')}</Text>
          </View>
        </View>)}
            {history.length===1&&history[0].revision===item.revision&&<Text style={text}>{accountMessage('noEarlier','No earlier updates.')}</Text>}
            {history.length>0&&history.at(-1)!.revision>1&&button(accountMessage('earlierUpdates','Earlier updates'),()=>void showHistory(item.id))}
          </>}
        </View>
      </>}
    </View>;
  }
  const own=list?.items.filter(item=>!item.from)??[];
  const shared=list?.items.filter(item=>item.from)??[];
  const active=list?.items.find(i=>i.id===selected);
  const pins:Pin[]=(list?.items??[]).flatMap(i=>i.data.location?[{...i.data.location,id:i.id,name:i.data.name,icon:glyph(i.data.icon),photo:i.photo}]:[]);
  return <View style={{gap:16}} onLayout={e=>measure(e.nativeEvent.layout.width)}>
    {error&&<Text accessibilityRole="alert" style={{...text,color:danger}}>{error}</Text>}
    {!offline&&edit&&data?section(edit.id?accountMessage('editItem','Edit item'):accountMessage('newItem','New item'),<View style={{gap:10}}>
      <View style={{...row,flexWrap:'nowrap',gap:12}}>
        <Pressable accessibilityRole="button" accessibilityLabel={accountMessage('itemPhoto','Choose item photo')} onPress={()=>void choosePhoto()}>
          {portrait(edit,64,draftPhoto??'')}
          <View style={{position:'absolute',right:0,bottom:0,padding:5,borderRadius:14,backgroundColor:'#345bc0'}}>
            <Ionicons name="camera" size={15} color="white"/>
          </View>
        </Pressable>
        <View style={{flex:1,gap:5}}>
          {field(accountMessage('itemName','Item name'),data.name,name=>patch({name}))}
          {draftPhoto&&<Pressable accessibilityRole="button" style={{paddingVertical:8}} onPress={()=>setPhoto(null)}>
            <Text style={{color:c.accent}}>{accountMessage('itemClearPhoto','Use icon instead')}</Text></Pressable>}
        </View>
      </View>
      {!draftPhoto&&picker(data.icon,icon=>patch({icon}))}
      {!!lat&&!!lon&&<ItemMap height={230} selected="draft" choose={()=>{}} pins={[{id:'draft',name:data.name,icon:glyph(data.icon),photo:draftPhoto??undefined,latitude:Number(lat),longitude:Number(lon)}]}/>}
      {confirmHere?<View style={{gap:10,padding:14,borderRadius:12,borderWidth:1,borderColor:c.line}}>
        <Text style={title}>{accountMessage('useLocationTitle','Use your current location?')}</Text>
        <Text style={text}>{accountMessage('useLocationDetail','Saving adds this location to item history. Friends and apps with access can see your update.')}</Text>
        <View style={row}>{button(accountMessage('cancel','Cancel'),()=>setConfirmHere(false))}{button(accountMessage('useLocation','Use current location'),()=>void markHere(),true,'location')}</View>
      </View>:<View style={row}>{button(accountMessage('markHere','Mark as here'),()=>setConfirmHere(true),false,'location')}
        {!!lat&&button(accountMessage('clearLocation','Clear location'),()=>{setLat('');setLon('');})}</View>}
      {data.fields.map((f,i)=>{
        const update=(changes:Partial<Field>)=>patch({fields:data.fields.map((v,j)=>j===i?{...v,...changes}:v)});
        return <View key={i} style={{gap:8}}>{field(accountMessage('fieldLabel','Label'),f.label,label=>update({label}))}{field(accountMessage('fieldValue','Value'),String(f.value),value=>update({value}))}
          {picker(f.icon,icon=>update({icon}))}{button(accountMessage('removeField','Remove field'),()=>patch({fields:data.fields.filter((_,j)=>i!==j)}))}</View>;
      })}
      <View style={row}>{button(accountMessage('addField','Add field'),()=>patch({fields:[...data.fields,{label:'',value:'',icon:'information-circle'}]}))}
      {button(accountMessage('cancel','Cancel'),()=>setEdit(undefined))}{button(accountMessage('itemSave','Save'),()=>{
        if(!!lat.trim()!==!!lon.trim()||![lat,lon].every(v=>Number.isFinite(Number(v))))return report(accountMessage('invalidItem','Enter valid coordinates and battery level.'));
        if(!data.name.trim())return report(accountMessage('itemNeedName','Enter an item name.'));
        void change({action:'save',id:edit.id||undefined,revision:edit.revision,photo,data:{...data,location:lat.trim()?{latitude:Number(lat),longitude:Number(lon)}:null}});
      },true)}</View>
    </View>):list&&<>
      <View style={{flexDirection:wide?'row-reverse':'column',alignItems:wide?'flex-start':'stretch',gap:14}}>
        {!offline&&pins.length>0&&<View style={wide?{flex:1,minWidth:0}:undefined}>
          <ItemMap height={mapHeight} pins={pins} selected={active?.id??''} choose={id=>{if(!busy)focus(id);}}/>
        </View>}
        <View style={{gap:14,...wide&&!offline&&pins.length?{width:Math.min(354,contentWidth*.43)}:{flexGrow:1}}}>
          {active?panel(active):<>
            {section(accountMessage('yourItems','Your items'),own.length?<View>{own.map(itemRow)}</View>:
              <Text style={text}>{accountMessage('itemEmpty','Add an item or connect an app to see its latest location and battery.')}</Text>,
              !offline&&iconButton('add',accountMessage('addItem','Add item'),()=>start()))}
            {shared.length>0&&section(accountMessage('sharedWithYou','Shared with you'),<View>{shared.map(itemRow)}</View>)}
          </>}
        </View>
      </View>
      {!offline&&!active&&!!list.apps.length&&<View>
        {disclose('apps-outline',accountMessage('crossAccess','Access across apps'),showGrants,()=>setShowGrants(!showGrants))}
        {showGrants&&<View>
        <Text style={{...text,marginBottom:10}}>{accountMessage('accessChoice','Choose the app receiving access. Its sign-in permissions also apply.')}</Text>
        {list.apps.map(app=><View key={app.client} style={{borderTopWidth:1,borderColor:c.line}}>
          <Pressable accessibilityRole="button" accessibilityState={{expanded:app.client===reader}} onPress={()=>setReader(reader===app.client?'':app.client)} style={{...row,minHeight:54}}>
            <AppIcon icon={app.icon} compact color={c.accent}/><Text style={{...title,flex:1}}>{app.name}</Text>
            <Ionicons name={reader===app.client?'chevron-up':'chevron-down'} size={17} color={c.muted}/>
          </Pressable>
          {reader===app.client&&[{client:'@dashboard',name:'X-Center ID'},...list.apps].filter(a=>a.client!==reader).map(a=>{
            const mode=list.grants.find(g=>g.reader===reader&&g.target===a.client)?.mode??'off';
            return <View key={a.client} style={{gap:6,padding:10,marginBottom:8,backgroundColor:tint(c.accent),borderRadius:12}}>
              <Text style={title}>{a.name}</Text>
              {['read','write'].map((m,i)=>{
                const label=i?accountMessage('readUpdate','Read and update'):accountMessage('readOnlyLabel','Read');
                return <View key={m} style={{...row,minHeight:42}}><Text style={{...text,flex:1}}>{label}</Text>
                  <Switch accessibilityLabel={app.name+' · '+a.name+' · '+label} disabled={busy} value={mode===m||mode==='write'}
                    onValueChange={enabled=>void change({action:'grant',reader,target:a.client,mode:enabled?m:i?'read':'off'})}/>
                </View>;
              })}
            </View>;
          })}
        </View>)}
        </View>}
      </View>}
    </>}
  </View>;
}
