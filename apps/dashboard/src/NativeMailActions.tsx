// SPDX-License-Identifier: AGPL-3.0-only
import {useLayoutEffect,useRef,useState} from 'react';
import {Pressable,StyleSheet,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {accountMessage} from './account-locale';
import {useDialog} from './dialog-model';
import {mailCommands,type MailChange,type MailCommand,type MailFolder,type mailSelection} from './mail-message';
import type {DashboardTheme} from './native-surfaces';

const symbols={
  read:'mail-open-outline',unread:'mail-unread-outline',readState:'mail-outline',flag:'star-outline',unflag:'star',
  flagState:'star-half-outline',inbox:'file-tray-outline',archive:'archive-outline',move:'folder-open-outline',trash:'trash-outline',
} as const;

export default function NativeMailActions({selection,folders,folder,single=false,disabled,perform,colors,quote,offline=false}:{
  selection:ReturnType<typeof mailSelection>;folders:MailFolder[];folder:string;single?:boolean;
  quote?:(forward:boolean)=>void;offline?:boolean;disabled:boolean;perform:(action:MailChange|'delete')=>void;colors:DashboardTheme;
}){
  const show=useDialog();
  const scope=JSON.stringify([folder,selection.ids,disabled,offline]);
  const live=useRef<string|null>(null);
  useLayoutEffect(()=>{live.current=scope;return ()=>{live.current=null;};},[scope]);
  const [slots,setSlots]=useState(7);
  const commands=offline?[]:mailCommands(selection,folders,folder,single);
  const available=Math.max(1,slots-(quote?2:0));
  const visible=commands.length>available?commands.slice(0,available-1):commands;
  const more=commands.slice(visible.length);
  const menuLabel=accountMessage('mailMore','Mailbox options');
  function openMore(){
    show(menuLabel,undefined,[...more.map(item=>({
      text:item.label,style:item.id==='trash'?'destructive' as const:'default' as const,
      onPress:()=>{if(live.current===scope)press(item);},
    })),{style:'cancel',text:accountMessage('cancel','Cancel')}]);
  }
  const usesMenu=(item:MailCommand)=>item.choices.length>1||item.id==='move';
  function press(item:MailCommand){
    if(!usesMenu(item))return perform(item.choices[0].change);
    show(item.label,undefined,[...item.choices.map(({change,label})=>({
      text:label,onPress:()=>{if(live.current===scope)perform(change);},
    })),{style:'cancel',text:accountMessage('cancel','Cancel')}]);
  }
  if(!commands.length&&!quote)return null;
  return <View style={[styles.actions,{backgroundColor:colors.soft}]} onLayout={e=>setSlots(Math.floor(e.nativeEvent.layout.width/44))}>
    {quote&&[false,true].map(forward=><Pressable key={String(forward)} accessibilityRole="button"
      accessibilityLabel={forward?accountMessage('nfForward','Forward'):accountMessage('nfReply','Reply')} disabled={disabled}
      style={({pressed})=>[styles.action,{opacity:disabled?.5:pressed?.68:1}]} onPress={()=>quote(forward)}>
      <Ionicons name={forward?'arrow-redo-outline':'arrow-undo-outline'} size={21} color={colors.accent} accessible={false}/>
    </Pressable>)}
    {visible.map(item=><Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.label}
      accessibilityState={{disabled}} disabled={disabled} onPress={()=>press(item)}
      style={({pressed})=>[styles.action,{opacity:disabled?.5:pressed?.68:1}]}>
      <Ionicons name={symbols[item.id]} size={21} color={item.id==='trash'?colors.danger:colors.accent} accessible={false}/>
      {usesMenu(item)&&<Ionicons name="chevron-down" size={11} color={colors.accent} accessible={false} style={styles.picker}/>}
    </Pressable>)}
    {more.length>0&&<Pressable accessibilityRole="button" accessibilityLabel={menuLabel} disabled={disabled}
      style={({pressed})=>[styles.action,{opacity:disabled?.5:pressed?.68:1}]} onPress={openMore}>
      <Ionicons name="ellipsis-horizontal" size={21} color={colors.accent} accessible={false}/>
    </Pressable>}
  </View>;
}

const styles=StyleSheet.create({
  actions:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',borderRadius:14,alignSelf:'center',width:'100%',maxWidth:350},
  action:{justifyContent:'center',alignItems:'center',minWidth:44,minHeight:44,flexGrow:1},
  picker:{position:'absolute',right:2,bottom:7},
});
