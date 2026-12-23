// SPDX-License-Identifier: AGPL-3.0-only
import {useState} from 'react';
import {Pressable,Text,TextInput,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {accountMessage as t} from './account-locale';
import {useDialog} from './dialog-model';
import {addressKeys,localBirthday,type ContactAttribute,type Details} from './directory-fields';
import {attributeLabels,displayAttribute,displayDate,type DirectoryColors} from './ContactCard';
import EventTime from './EventTime';

type Props={calendar:boolean;value:Details;colors:DirectoryColors;busy:boolean;readOnly?:boolean;onChange:(next:Details)=>void};
type Icon=React.ComponentProps<typeof Ionicons>['name'];
const day=(date:Date)=>[date.getFullYear().toString().padStart(4,'0'),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');

export default function DirectoryDetails({calendar,value,colors,busy,onChange,readOnly}:Props){
  const [more,setMore]=useState(false);
  const ask=useDialog();
  const {ink,line,muted}=colors;
  const row={flexDirection:'row',alignItems:'center',gap:10,minHeight:44} as const;
  const fieldLabels=attributeLabels();
  const fields=value.attributes??[];
  const custom=t('dxCustom','Custom field'),cancel=t('cancel','Cancel'),remove=t('dxRemove','Remove field');
  const moreLabel=t('dxMore','More details');
  const fallback=t('dxDefault','Default');
  const numbers=(n:number)=>n===0?t('dxAtStart','At start'):n===1440?t('dxDayBefore','1 day before'):t('dxBefore','{n} min before').replace('{n}',String(n));
  const addressLabels={box:t('dxBox','PO box'),extension:t('dxExt','Apartment or unit'),street:t('dxStreet','Street'),
    city:t('dxCity','City'),region:t('dxState','State or region'),postalCode:t('dxPost','Postal code'),country:t('dxCountry','Country')};
  function info(label:string,content?:string){
    return content?<View style={{gap:3}}><Text style={{color:muted}}>{label}</Text><Text selectable style={{color:ink,fontSize:16}}>{content}</Text></View>:null;
  }
  function button(icon:Icon,label:string,action:()=>void,iconOnly=false){
    return <Pressable accessibilityRole="button" disabled={busy} onPress={action} accessibilityLabel={label}
      style={({pressed})=>({...row,opacity:pressed?0.65:1,minWidth:44,justifyContent:iconOnly?'center':'flex-start'})}>
      <Ionicons name={icon} size={20} color={ink}/>{!iconOnly&&<Text style={{color:ink,fontWeight:'600',flexShrink:1}}>{label}</Text>}
    </Pressable>;
  }
  function field(label:string,current:string|undefined,change:(text:string)=>void,type:'email'|'phone'|'url'|'text'|'label'='text'){
    if(readOnly)return info(label,current);
    return <View style={{gap:4}}>
      <Text style={{color:muted}}>{label}</Text>
      <TextInput value={current??''} onChangeText={change} maxLength={type==='label'?64:256}
        keyboardType={type==='phone'?'phone-pad':type==='email'?'email-address':type==='url'?'url':'default'}
        autoComplete="off" autoCorrect={false} autoCapitalize={type==='text'?'words':'none'} editable={!busy} accessibilityLabel={label}
        style={{color:ink,minHeight:44,padding:11,borderWidth:1,borderRadius:10,borderColor:line}}/>
    </View>;
  }
  function date(label:string,current:string|undefined,change:(next:string)=>void,canRemove=true){
    if(readOnly)return info(label,current?displayDate(current):'');
    const when=localBirthday(current);
    if(!current)return button('calendar-outline','+ '+label,()=>change(day(new Date())));
    if(!when)return info(label,current);
    return <View style={row}>
      <View style={{flex:1,minWidth:0}}>
        <EventTime label={label} value={when} change={d=>change(day(d))} dateOnly ink={ink}/>
      </View>
      {canRemove&&button('remove-circle-outline',remove+' · '+label,()=>change(''),true)}
    </View>;
  }
  function select(key:'status'|'availability'|'privacy'|'priority'|'reminderMinutes',icon:Icon,label:string,options:[string,string][]){
    const current=String(value[key]??'');
    const title=options.find(([id])=>current===id)?.[1]??(key==='reminderMinutes'?numbers(Number(current)):current);
    if(readOnly)return current?info(label,title):null;
    return <Pressable style={{...row,borderTopWidth:1,borderColor:line,paddingVertical:6}} accessibilityRole="button" disabled={busy}
      accessibilityLabel={label} accessibilityValue={{text:title}} onPress={()=>ask(label,undefined,[
        ...options.map(([id,text])=>({text:(id===current?'✓  ':'')+text,onPress:()=>onChange(
          key==='reminderMinutes'?{reminderMinutes:id===''?null:Number(id)}:{[key]:id})})),
        {text:cancel,style:'cancel'}])}>
      <Ionicons name={icon} size={20} color={muted}/>
      <Text style={{color:ink,flex:1}}>{label}</Text><Text style={{color:ink,flexShrink:1,textAlign:'right',fontWeight:'600'}}>{title}</Text>
      <Ionicons name="chevron-expand" size={17} color={muted}/>
    </Pressable>;
  }
  function add(kind:ContactAttribute['kind']){
    onChange({attributes:[...fields,{kind,value:kind==='date'?day(new Date()):'',label:''}]});
  }
  const addLabel=t('dxAdd','Add field');
  const nameFields=[
    ['namePrefix',t('dxPrefix','Prefix')],['firstName',t('dxFirst','First name')],['middleName',t('dxMiddle','Middle name')],
    ['lastName',t('dxFamily','Last name')],['nameSuffix',t('dxSuffix','Suffix')],['nickname',t('dxNickname','Nickname')],
    ['jobTitle',t('dxJob','Job title')],['department',t('dxDepartment','Department')],
  ] as const;
  return <View style={{gap:10}}>
    {calendar?<>
      {select('reminderMinutes','notifications-outline',t('dxReminder','Alert'),[['',t('dxNone','None')],...[0,5,10,15,30,60,1440].map(n=>[String(n),numbers(n)] as [string,string])])}
      {select('availability','time-outline',t('dxAvailability','Show as'),[['',fallback],['OPAQUE',t('dxBusy','Busy')],['TRANSPARENT',t('dxFree','Free')]])}
    </>:<>
      {!!(value.emailLabel||more)&&field(t('dxEmailLabel','Email label'),value.emailLabel,emailLabel=>onChange({emailLabel}),'label')}
      {!!(value.phoneLabel||more)&&field(t('dxPhoneLabel','Phone label'),value.phoneLabel,phoneLabel=>onChange({phoneLabel}),'label')}
    </>}
    {!readOnly&&<Pressable disabled={busy} style={row} accessibilityRole="button" accessibilityLabel={moreLabel} accessibilityState={{expanded:more}} onPress={()=>setMore(!more)}>
      <Ionicons name={calendar?'options-outline':'person-outline'} size={19} color={muted}/>
      <Text style={{color:ink,flex:1,fontWeight:'600'}}>{moreLabel}</Text>
      <Ionicons name={more?'chevron-up':'chevron-down'} size={18} color={muted}/>
    </Pressable>}
    {(more||readOnly)&&(calendar?<>
      {field(fieldLabels.url,value.url,url=>onChange({url}),'url')}
      {field(t('dxCategory','Tags, separated by commas'),value.categories,categories=>onChange({categories}))}
      {select('status','checkmark-circle-outline',t('dxStatus','Status'),[['',fallback],['CONFIRMED',t('dxConfirmed','Confirmed')],['TENTATIVE',t('dxTentative','Tentative')]])}
      {select('priority','flag-outline',t('dxPriority','Priority'),[['',fallback],['1',t('dxHigh','High')],['5',t('dxNormal','Normal')],['9',t('dxLow','Low')]])}
      {select('privacy','lock-closed-outline',t('dxPrivacy','Event classification'),[['',fallback],['PUBLIC',t('dxPublic','Public')],['PRIVATE',t('dxPrivate','Private')],['CONFIDENTIAL',t('dxConfidential','Confidential')]])}
    </>:<>
      {date(t('dxBirthday','Birthday'),value.birthday,birthday=>onChange({birthday}))}
      {nameFields.map(([key,label])=><View key={key}>{field(label,value[key],next=>onChange({[key]:next}))}</View>)}
    </>)}
    {fields.map((attr,index)=>{
      const change=(patch:Partial<ContactAttribute>)=>onChange({attributes:fields.map((item,i)=>i===index?{...item,...patch}:item)});
      const title=fieldLabels[attr.kind],key=attr.id??'new'+index;
      if(readOnly)return <View key={key}>{info(attr.label||title,displayAttribute(attr))}</View>;
      return <View key={key} style={{borderTopWidth:1,borderColor:line,gap:9}}>
        <View style={row}><Text style={{color:ink,fontWeight:'600',flex:1}}>{title}</Text>
          {button('remove-circle-outline',remove+' · '+title,()=>onChange({attributes:fields.filter((_,i)=>i!==index)}),true)}
        </View>
        {field(t('dxLabel','Label'),attr.label,label=>change({label}),'label')}
        {attr.kind==='address'?addressKeys.map(k=><View key={k}>{field(addressLabels[k],attr[k],v=>change({[k]:v}))}</View>):
          attr.kind==='date'?date(title,attr.value,v=>change({value:v}),false):
          field(attr.kind==='custom'?t('dxValue','Value'):title,attr.value,v=>change({value:v}),
            attr.kind==='url'||attr.kind==='email'||attr.kind==='phone'?attr.kind:'text')}
      </View>;
    })}
    {!!value.moreAttributes&&<Text style={{color:muted}}>{t('dxHidden','Some details can only be edited in a synced app.')}</Text>}
    {!readOnly&&fields.length<32&&button('add-circle-outline',calendar?custom:addLabel,()=>{
      if(calendar){add('custom');return;}
      ask(addLabel,undefined,[...Object.entries(fieldLabels).map(([kind,text])=>({text,onPress:()=>add(kind as ContactAttribute['kind'])})),
        {text:cancel,style:'cancel'}]);
    })}
  </View>;
}
