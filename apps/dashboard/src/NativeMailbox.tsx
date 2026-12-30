// SPDX-License-Identifier: AGPL-3.0-only
import {Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {accountMessage} from './account-locale';
import {mailPerson} from './mail-reader';
import type {MailSummary} from './mail-message';
import {NativeMailPortrait,SenderLine} from './NativeMailReader';
import type {DashboardTheme} from './native-surfaces';

type Trigger=()=>void;
type Option={label:string;clear:Trigger};

export function NativeMailboxHeader({colors,folder,changeFolder,more,compose,search,setSearch,submit,filter,filtered,sorted,disabled}:{
  colors:DashboardTheme;folder:string;changeFolder:Trigger;more:Trigger;compose?:Trigger;
  search:string;setSearch:(query:string)=>void;submit:(query:string)=>void;filter:Trigger;filtered?:Option;sorted?:Option;disabled:boolean;
}) {
  const hint=accountMessage('nfSearchMail','Search mail');
  function icon(name:keyof typeof Ionicons.glyphMap,label:string,onPress:Trigger,emphasized=false){
    return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled}
      style={({pressed})=>[styles.circle,{opacity:disabled?.5:pressed?.65:1,backgroundColor:emphasized?colors.accent:colors.panel}]}>
      <Ionicons name={name} size={22} color={emphasized?colors.background:colors.accent} accessible={false}/>
    </Pressable>;
  }
  return <View style={{gap:12}}>
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityLabel={accountMessage('nfMailFolders','Mail folders')+', '+folder} onPress={changeFolder} disabled={disabled}
        style={({pressed})=>[styles.row,styles.expand,{minHeight:44,opacity:pressed?.65:1}]}>
        <Text numberOfLines={1} style={{color:colors.ink,fontSize:29,fontWeight:'800',letterSpacing:-.8,flexShrink:1}}>{folder}</Text>
        <Ionicons name="chevron-down" size={18} color={colors.muted} accessible={false}/>
      </Pressable>
      {icon('ellipsis-horizontal',accountMessage('mailMore','Mailbox options'),more)}
      {compose&&icon('create-outline',accountMessage('newEmail','New email'),compose,true)}
    </View>
    <View style={styles.row}>
      <View style={[styles.row,styles.expand,{gap:6,paddingLeft:12,borderRadius:14,backgroundColor:colors.panel}]}>
        <Ionicons name="search" color={colors.muted} size={19} accessible={false}/>
        <TextInput value={search} style={[styles.expand,{color:colors.ink,fontSize:16,minHeight:44,paddingVertical:8}]}
          placeholder={hint} placeholderTextColor={colors.muted} accessibilityLabel={hint}
          autoCapitalize="none" autoCorrect={false} returnKeyType="search" maxLength={200}
          onChangeText={value=>{setSearch(value);if(!value)submit('');}} onSubmitEditing={e=>submit(e.nativeEvent.text.trim())}/>
        {!!search&&<Pressable accessibilityRole="button" accessibilityLabel={accountMessage('mailClear','Clear search')} style={styles.circle}
          onPress={()=>{setSearch('');submit('');}}><Ionicons name="close-circle" size={18} color={colors.muted} accessible={false}/></Pressable>}
      </View>
      {icon('options-outline',accountMessage('nfFilterMail','Filter mail'),filter,!!filtered)}
    </View>
    {(filtered||sorted)&&<View style={[styles.row,{flexWrap:'wrap'}]}>{[filtered,sorted].map((item,i)=>item?
      <Pressable key={i} accessibilityRole="button" accessibilityLabel={item.label+', '+accountMessage('mailReset','Reset')} onPress={item.clear}
        style={({pressed})=>[styles.row,{minHeight:44,paddingHorizontal:12,borderRadius:16,backgroundColor:colors.soft,opacity:pressed?.65:1}]}>
        <Text style={{color:colors.accent,fontWeight:'600',flexShrink:1}}>{item.label}</Text>
        <Ionicons name="close" size={15} color={colors.accent} accessible={false}/>
      </Pressable>:null)}</View>}
  </View>;
}

const time=new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'});
const day=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric'});
const year=new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',day:'numeric'});
function shortDate(received:number){
  const date=new Date(received),now=new Date();
  if(!Number.isFinite(date.getTime())||!received)return '';
  return (date.toDateString()===now.toDateString()?time:date.getFullYear()===now.getFullYear()?day:year).format(date);
}

export function NativeMailRow({item,colors,selecting,checked,disabled,onPress,onSelect}:{
  item:MailSummary;colors:DashboardTheme;selecting:boolean;checked:boolean;disabled:boolean;onPress:Trigger;onSelect?:Trigger;
}){
  const outgoing=item.folder==='Sent'||item.folder==='Drafts';
  const person=mailPerson(outgoing?{from:item.to}:item);
  const unread=!item.flags.includes('\\Seen');
  return <Pressable accessibilityRole={selecting?'checkbox':'button'} accessibilityState={selecting?{checked}:undefined}
    disabled={disabled} onPress={onPress} onLongPress={selecting?undefined:onSelect}
    style={({pressed})=>[styles.row,styles.item,{borderColor:colors.line,opacity:pressed?.64:1}]}>
    <View style={{paddingTop:2}}>
      {selecting?<View style={styles.tick}><Ionicons name={checked?'checkbox':'square-outline'} color={colors.accent} size={24} accessible={false}/></View>:
        <NativeMailPortrait person={person} colors={colors}/>}
      {unread&&!selecting&&<View accessibilityLabel={accountMessage('nfUnread','Unread')} style={[styles.dot,{backgroundColor:colors.accent,borderColor:colors.background}]}/>}
    </View>
    <View style={[styles.expand,{gap:3}]}>
      <View style={[styles.row,{justifyContent:'space-between'}]}>
        <View style={styles.expand}><SenderLine person={person} colors={colors} single/></View>
        <Text style={{color:colors.muted,fontSize:12,flexShrink:1}} numberOfLines={1}>{shortDate(item.received)}</Text>
      </View>
      <View style={[styles.row,{gap:5}]}>
        <Text numberOfLines={1} style={[styles.expand,{fontSize:15,color:colors.ink,fontWeight:unread?'700':'500'}]}>{item.subject||accountMessage('noSubject','(No subject)')}</Text>
        {item.flags.includes('\\Flagged')&&<Ionicons name="star" color={colors.accent} size={15} accessibilityLabel={accountMessage('nfFlagged','Flagged')}/>}
        {!!item.hasAttachments&&<Ionicons name="attach" color={colors.muted} size={15} accessibilityLabel={accountMessage('nfAttachments','Attachments')}/>}
      </View>
      {!!item.preview&&<Text numberOfLines={2} style={{fontSize:14,lineHeight:19,color:colors.muted}}>{item.preview}</Text>}
    </View>
  </Pressable>;
}

const styles=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:10},
  expand:{flex:1,minWidth:0},
  item:{alignItems:'flex-start',paddingVertical:14,borderBottomWidth:StyleSheet.hairlineWidth,gap:12},
  circle:{alignItems:'center',justifyContent:'center',width:44,height:44,borderRadius:22},
  dot:{width:13,height:13,borderWidth:2,borderRadius:7,position:'absolute',top:1,right:0},
  tick:{width:40,height:40,justifyContent:'center',alignItems:'center'},
});
