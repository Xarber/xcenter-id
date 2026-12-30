// SPDX-License-Identifier: AGPL-3.0-only
import {useState,type ReactNode} from 'react';
import {Image,Platform,Pressable,StyleSheet,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {openBrowserAsync} from 'expo-web-browser';
import {accountMessage,formatAccountMessage} from './account-locale';
import {mailContent,mailLink,mailPerson,plainMail,type MailBlock} from './mail-reader';
import type {MailDetail} from './mail-message';
import {dashboardThemes,type DashboardTheme} from './native-surfaces';

type Theme=DashboardTheme;
type Person=ReturnType<typeof mailPerson>;

export function NativeMailPortrait({person,colors,size=40}:{person:Person;colors:Theme;size?:number}){
  const source=person.service?require('../public/authnjs-192.png'):person.picture?{uri:person.picture}:null;
  return <View style={[styles.circle,{width:size,height:size,borderRadius:size/2,backgroundColor:colors.soft}]} accessible={false}>
    {source?<Image source={source} accessible={false} style={{width:size,height:size}}/>:person.initials?
      <Text numberOfLines={1} adjustsFontSizeToFit style={{color:colors.accent,fontWeight:'700',fontSize:size*.36}}>{person.initials}</Text>:
      <Ionicons accessible={false} name="person-outline" color={colors.accent} size={size*.48}/>}
  </View>;
}

export function SenderLine({person,colors,single=false}:{person:Person;colors:Theme;single?:boolean}){
  return <View style={styles.inline}>
    <Text numberOfLines={single?1:undefined} style={{flexShrink:1,fontWeight:'700',fontSize:16,color:colors.ink}}>
      {person.name||accountMessage('nfUnknownSender','Unknown sender')}
    </Text>
    {person.verified&&<Ionicons name="checkmark-circle" size={17} color={colors.accent} accessibilityLabel={accountMessage('nfVerifiedSender','Verified sender')}/>}
    {person.admin&&<Ionicons name="shield-checkmark" size={16} color={colors.accent} accessibilityLabel={accountMessage('nfAdministrator','Administrator')}/>}
  </View>;
}

function RichBlock({block,colors,open,footer,notice=false}:{block:MailBlock;colors:Theme;open:(url:string)=>void;footer:boolean;notice?:boolean}){
  const {kind,runs}=block;
  if(kind==='rule')return <View style={{borderTopWidth:StyleSheet.hairlineWidth,borderColor:colors.line}}/>;
  const target=kind==='action'&&runs.length===1&&mailLink(runs[0].href);
  if(target)return <View style={{gap:4,alignItems:'flex-start',marginTop:notice?6:0}}>
    <Pressable onPress={()=>open(target.url)} accessibilityRole="link" accessibilityLabel={runs[0].text+' · '+target.host}
      style={({pressed})=>[styles.link,{backgroundColor:colors.accent,opacity:pressed?.72:1},notice&&styles.noticeLink]}>
      <Text style={{flexShrink:1,fontWeight:'700',color:notice?'#fff':colors.panel,fontSize:notice?16:15}}>{runs[0].text}</Text>
      {(!notice||!target.local)&&<Ionicons name="open-outline" size={16} accessible={false} color={notice?'#fff':colors.panel}/>}
    </Pressable>
    {!target.local&&<Text style={{color:colors.muted,fontSize:13}}>{target.host}</Text>}
  </View>;
  return <View style={[styles.documentRow,kind==='quote'&&{borderLeftWidth:3,borderColor:colors.line,paddingLeft:12},
    kind==='pre'&&{padding:10,borderRadius:12,backgroundColor:colors.background}]}>
    {kind==='bullet'&&<Text style={{color:colors.accent,fontSize:17}}>•</Text>}
    <Text selectable accessibilityRole={kind==='heading'?'header':undefined} style={[styles.copy,
      {color:footer||kind==='quote'?colors.muted:colors.ink},
      kind==='heading'&&styles.head,kind==='pre'&&styles.code,footer&&styles.small]}>
      {runs.map((run,i)=>{
        const link=mailLink(run.href);
        return <Text key={i} accessibilityRole={link?'link':undefined} onPress={link?()=>open(link.url):undefined}
          style={[run.bold&&styles.strong,run.italic&&styles.italic,run.code&&styles.code,
            run.underline&&styles.underline,run.strike&&styles.strike,link&&styles.underline,link&&{color:colors.accent}]}>
          {run.text}{link&&!link.local?' ('+link.host+')':''}
        </Text>;
      })}
    </Text>
  </View>;
}

export default function NativeMailReader({message,colors,children}:{message:MailDetail;colors:Theme;children:ReactNode}){
  const [plain,setPlain]=useState(false);
  const [failed,fail]=useState(false);
  const person=mailPerson(message);
  const {blocks,notice}=mailContent(message,person.service);
  const isDark=colors.panel===dashboardThemes.dark.panel;
  const palette=isDark?darkNotice:lightNotice;
  const mute={color:colors.muted,fontSize:14};
  function open(url:string){
    fail(false);
    void openBrowserAsync(url).catch(()=>fail(true));
  }
  return <>
    <View style={{gap:14}}>
      <Text selectable accessibilityRole="header" style={[styles.subject,{color:colors.ink}]}>{message.subject||accountMessage('noSubject','(No subject)')}</Text>
      <View style={styles.person}>
        <NativeMailPortrait person={person} colors={colors} size={46}/>
        <View style={{flex:1,minWidth:0,gap:3}}>
          <SenderLine person={person} colors={colors}/>
          {person.name!==person.address&&!!person.address&&<Text selectable style={mute}>{person.address}</Text>}
          {!!message.to&&<Text selectable style={mute}>{formatAccountMessage('nfToAddress',{address:message.to})}</Text>}
          {message.received>0&&<Text style={mute}>{new Date(message.received).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}</Text>}
        </View>
      </View>
    </View>
    {children}
    {!plain&&notice?<View style={[styles.notice,{backgroundColor:palette.canvas}]}>
      <View style={[styles.noticeCard,{backgroundColor:palette.card,borderColor:palette.border}]}>
        <Text selectable style={[styles.noticeBrand,{color:palette.brand}]}>{notice.brand}</Text>
        <Text selectable accessibilityRole="header" style={[styles.noticeTitle,{color:palette.title}]}>{notice.title}</Text>
        {blocks.map((block,i)=><RichBlock key={i} block={block} colors={{...colors,ink:palette.body}} open={open} footer={false} notice/>)}
      </View>
      <Text selectable style={[styles.small,{color:palette.footer,textAlign:'center'}]}>{notice.footer}</Text>
    </View>:<View style={{gap:15}}>
      {!plain&&blocks.length>0?blocks.map((block,i)=><RichBlock key={i} block={block} colors={colors} open={open}
        footer={person.service&&block.runs[0]?.text==='X-Center ID · Account services'}/>):
        <Text selectable style={[styles.copy,{color:colors.ink}]}>{plainMail(message,person.service)||accountMessage('uiMessageNoBody','This message has no text body.')}</Text>}
    </View>}
    {failed&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{accountMessage('mailLinkFailed','Could not open this link.')}</Text>}
    {blocks.length>0&&<Pressable accessibilityRole="button" onPress={()=>setPlain(!plain)}
      style={({pressed})=>[styles.inline,{minHeight:44,opacity:pressed?.68:1}]}>
      <Ionicons name="reader-outline" color={colors.accent} size={17} accessible={false}/>
      <Text style={{color:colors.accent,fontSize:15,flexShrink:1}}>{plain?accountMessage('mailShowFormatted','Show formatted message'):accountMessage('mailShowText','Show plain text')}</Text>
    </Pressable>}
  </>;
}

const lightNotice={canvas:'#f4f7fc',card:'#fff',border:'#dbe3ef',brand:'#214fbe',title:'#17223a',body:'#384869',footer:'#526078'};
const darkNotice={canvas:'#202326',card:'#1e1e1f',border:'#bcc4d4',brand:'#a5baff',title:'#dce4f9',body:'#bdcae5',footer:'#b0bdd5'};
const styles=StyleSheet.create({
  notice:{alignItems:'center',gap:15,paddingVertical:21,paddingHorizontal:10,marginHorizontal:-12,borderRadius:12},
  noticeCard:{alignSelf:'center',width:'100%',maxWidth:520,gap:16,borderWidth:1,borderRadius:16,paddingVertical:22,paddingHorizontal:20},
  noticeBrand:{fontSize:15,lineHeight:19,fontWeight:'700',marginBottom:-4},
  noticeTitle:{fontSize:24,lineHeight:29,fontWeight:'800',letterSpacing:-.35},
  noticeLink:{backgroundColor:'#214fbe',borderRadius:10,paddingHorizontal:18,maxWidth:'100%'},
  inline:{flexDirection:'row',alignItems:'center',gap:5,flexShrink:1,minWidth:0},
  circle:{alignItems:'center',justifyContent:'center',overflow:'hidden'},
  subject:{fontSize:24,lineHeight:30,fontWeight:'700',letterSpacing:-.35},
  person:{flexDirection:'row',alignItems:'flex-start',gap:12},
  documentRow:{flexDirection:'row',alignItems:'flex-start',gap:8},
  copy:{flexShrink:1,fontSize:16,lineHeight:24},
  head:{fontSize:19,lineHeight:25,fontWeight:'700'},
  small:{fontSize:13,lineHeight:19},
  link:{flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:16,paddingVertical:12,borderRadius:14,minHeight:44},
  strong:{fontWeight:'700'},italic:{fontStyle:'italic'},code:{fontFamily:Platform.OS==='ios'?'Menlo':'monospace',fontSize:14},
  underline:{textDecorationLine:'underline'},strike:{textDecorationLine:'line-through'},
});
