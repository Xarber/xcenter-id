// SPDX-License-Identifier: AGPL-3.0-only
import {Image,Linking,Platform,Pressable,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {accountLocale,accountMessage as t} from './account-locale';
import {addressKeys,contactAction,localBirthday,type ContactAttribute,type DirectoryContact} from './directory-fields';
import CopyButton from './CopyButton';

export type DirectoryColors={ink:string;muted:string;line:string};
export function ContactAvatar({photo,name,size,ink}:{photo?:string;name:string;size:number;ink:string}){
  const shape={width:size,height:size,borderRadius:size/2};
  if(photo)return <Image accessible={false} style={shape} source={{uri:'data:image/jpeg;base64,'+photo}}/>;
  const words=name.trim().split(/\s+/);
  const initials=[words[0],...(size>50&&words.length>1?[words[words.length-1]]:[])]
    .map(word=>Array.from(word)[0]).join('').toLocaleUpperCase();
  return <View style={{...shape,alignItems:'center',justifyContent:'center',backgroundColor:'#657fd629'}}>
    {initials?<Text adjustsFontSizeToFit numberOfLines={1} style={{color:ink,fontSize:size*0.36,fontWeight:'700'}}>{initials}</Text>:
      <Ionicons name="person" size={size*0.44} color={ink}/>}
  </View>;
}
export const attributeLabels=()=>({
  phone:t('dirPhone','Phone'),email:t('dirEmail','Email'),address:t('dxAddress','Address'),
  url:t('dxUrl','Website'),related:t('dxRelation','Related person'),date:t('dxDate','Important date'),custom:t('dxCustom','Custom field'),
});
const icons={phone:'call-outline',email:'mail-outline',address:'location-outline',url:'globe-outline',
  related:'people-outline',date:'calendar-outline',custom:'pricetag-outline'} as const;
export function displayDate(value:string){
  const partial=/^--(\d\d)-?(\d\d)$/.exec(value);
  if(partial)return localBirthday('2000-'+partial[1]+'-'+partial[2])?.toLocaleDateString(accountLocale(),{month:'long',day:'numeric'})??value;
  return localBirthday(value)?.toLocaleDateString(accountLocale(),{dateStyle:'long'})??value;
}
export function displayAttribute(row:ContactAttribute){
  return row.kind==='address'?addressKeys.map(key=>row[key]).filter(Boolean).join('\n'):
    row.kind==='date'?displayDate(row.value):row.value;
}

export default function ContactCard({entry,photo,colors,back,edit,failed}:{
  entry:DirectoryContact;photo?:string;colors:DirectoryColors;back:()=>void;edit?:()=>void;failed:()=>void;
}){
  const {ink,muted,line}=colors;
  const labels=attributeLabels();
  const heading=entry.title||entry.email||entry.company||entry.phone;
  const row={flexDirection:'row',alignItems:'center',gap:10} as const;
  const attrs=entry.attributes??[];
  const contactExtras=attrs.filter(item=>item.kind==='phone'||item.kind==='email');
  function action(label:string,icon:'pencil-outline'|'chevron-back',onPress:()=>void){
    return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({pressed})=>({...row,minHeight:44,gap:5,paddingHorizontal:12,borderRadius:22,backgroundColor:'#657fd620',opacity:pressed?0.65:1})}>
      <Ionicons name={icon} color={ink} size={18}/><Text style={{color:ink,fontWeight:'600'}}>{label}</Text>
    </Pressable>;
  }
  function detail(label:string,value:string|undefined,kind:ContactAttribute['kind']='custom',id?:number){
    if(!value)return null;
    const url=contactAction(kind,value,Platform.OS==='web');
    const content=<>
      <Ionicons name={icons[kind]} size={20} color={muted}/>
      <View style={{flex:1,minWidth:0,gap:4}}>
        <Text style={{color:muted}}>{label}</Text>
        <Text selectable={!url} style={{fontSize:16,color:ink,lineHeight:22}}>{value}</Text>
      </View>
    </>;
    return <View key={id??kind+label} style={{...row,borderTopWidth:1,borderColor:line,paddingVertical:12}}>
      {url?<Pressable accessibilityRole="link" accessibilityLabel={label+' '+value} style={{...row,minHeight:44,flex:1}}
        onPress={()=>void Linking.openURL(url).catch(failed)}>{content}</Pressable>:content}
      {['phone','email','address','url'].includes(kind)&&<CopyButton value={value} label={t('lvCopy','Copy')+' '+label} color={ink}/>}
    </View>;
  }
  function attribute(item:ContactAttribute){
    return detail(item.label||labels[item.kind],displayAttribute(item),item.kind,item.id);
  }
  const fullName=[entry.namePrefix,entry.firstName,entry.middleName,entry.lastName,entry.nameSuffix].filter(Boolean).join(' ');
  return <View nativeID={Platform.OS==='web'?'xc-contact-card':undefined} style={{width:'100%',maxWidth:720,alignSelf:'center'}}>
    <View style={{...row,justifyContent:'space-between',flexWrap:'wrap'}}>
      {Platform.OS==='web'?action(t('shBack','Back'),'chevron-back',back):<View/>}
      {edit&&action(t('dxEdit','Edit'),'pencil-outline',edit)}
    </View>
    <View style={{gap:6,alignItems:'center',paddingTop:8,paddingBottom:24}}>
      <ContactAvatar name={heading??''} photo={photo} ink={ink} size={104}/>
      <Text accessibilityRole="header" selectable style={{color:ink,fontWeight:'700',textAlign:'center',fontSize:26,marginTop:8}}>{heading}</Text>
      {!!entry.nickname&&<Text selectable style={{color:muted,fontSize:17}}>{entry.nickname}</Text>}
      {!!(entry.jobTitle||entry.company||entry.department)&&<Text selectable style={{color:muted,fontSize:16,textAlign:'center'}}>
        {[entry.jobTitle,entry.department,entry.company].filter(Boolean).join(' · ')}</Text>}
    </View>
    {detail(entry.phoneLabel||labels.phone,entry.phone,'phone')}
    {detail(entry.emailLabel||labels.email,entry.email,'email')}
    {contactExtras.map(attribute)}
    {fullName!==heading&&detail(t('dirFullName','Full name'),fullName)}
    {entry.birthday&&detail(t('dxBirthday','Birthday'),displayDate(entry.birthday),'date')}
    {attrs.filter(item=>!contactExtras.includes(item)).map(attribute)}
    {detail(t('dirNotes','Notes'),entry.notes)}
    {!!(entry.notesTruncated||entry.moreAttributes)&&<Text style={{color:muted}}>{t('dxHidden','Some details can only be edited in a synced app.')}</Text>}
  </View>;
}
