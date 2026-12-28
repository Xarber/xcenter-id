// SPDX-License-Identifier: AGPL-3.0-only
import {useLayoutEffect,useRef} from 'react';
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

export default function NativeMailActions({selection,folders,folder,single=false,disabled,perform,colors}:{
  selection:ReturnType<typeof mailSelection>;folders:MailFolder[];folder:string;single?:boolean;
  disabled:boolean;perform:(action:MailChange|'delete')=>void;colors:DashboardTheme;
}){
  const show=useDialog();
  const scope=JSON.stringify([folder,selection.ids,disabled]);
  const live=useRef<string|null>(null);
  useLayoutEffect(()=>{live.current=scope;return ()=>{live.current=null;};},[scope]);
  const commands=mailCommands(selection,folders,folder,single);
  const usesMenu=(item:MailCommand)=>item.choices.length>1||item.id==='move';
  function press(item:MailCommand){
    if(!usesMenu(item))return perform(item.choices[0].change);
    show(item.label,undefined,[...item.choices.map(({change,label})=>({
      text:label,onPress:()=>{if(live.current===scope)perform(change);},
    })),{style:'cancel',text:accountMessage('cancel','Cancel')}]);
  }
  if(!commands.length)return null;
  return <View style={[styles.actions,{backgroundColor:colors.soft}]}>
    {commands.map(item=><Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.label}
      accessibilityState={{disabled}} disabled={disabled} onPress={()=>press(item)}
      style={({pressed})=>[styles.action,{opacity:disabled?.5:pressed?.68:1}]}>
      <Ionicons name={symbols[item.id]} size={21} color={item.id==='trash'?colors.danger:colors.accent} accessible={false}/>
      {usesMenu(item)&&<Ionicons name="chevron-down" size={11} color={colors.accent} accessible={false} style={styles.picker}/>}
    </Pressable>)}
  </View>;
}

const styles=StyleSheet.create({
  actions:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',borderRadius:14,alignSelf:'center',width:'100%',maxWidth:350},
  action:{justifyContent:'center',alignItems:'center',minWidth:44,minHeight:44,flexGrow:1},
  picker:{position:'absolute',right:2,bottom:7},
});
