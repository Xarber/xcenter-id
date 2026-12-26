// SPDX-License-Identifier: AGPL-3.0-only
import {useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {accountMessage as t} from './account-locale';
import {ContactAvatar,type DirectoryColors} from './ContactCard';
import DirectoryDetails from './DirectoryDetails';
import type {DirectoryEntry,PendingDirectory} from './pending-directory';

const row={flexDirection:'row',alignItems:'center',gap:8} as const;
export default function DirectorySyncNotice({rows,colors,calendar,discard,eventLabel}:{
  rows:PendingDirectory[];colors:DirectoryColors;calendar:boolean;discard:(operation:string)=>Promise<void>;
  eventLabel:(item:DirectoryEntry)=>string;
}){
  const {ink,muted,line}=colors;
  const [expanded,show]=useState('');
  const [confirmation,confirm]=useState('');
  const pending=rows.filter(entry=>!entry.conflict);
  if(!rows.length)return null;
  const discardLabel=t('todoDiscard','Discard offline edit');
  const cancel=t('cancel','Cancel');
  return <View style={{gap:10}}>
    {!!pending.length&&<View style={row}>
      <Ionicons name="cloud-upload-outline" size={18} color={muted}/>
      <Text accessibilityLiveRegion="polite" style={{flex:1,color:muted}}>{t('todoPending','Waiting to sync')} · {pending.length}</Text>
    </View>}
    {rows.filter(entry=>entry.conflict).map(({mutation,item})=>{
      const id=mutation.operation,open=expanded===id;
      return <View key={id} style={{padding:12,borderRadius:14,borderWidth:1,borderColor:line,gap:6}}>
        <Pressable accessibilityRole="button" accessibilityState={{expanded:open}}
          onPress={()=>{show(open?'':id);confirm('');}} style={({pressed})=>({...row,opacity:pressed?0.65:1,minHeight:44})}>
          <Ionicons name="cloud-offline-outline" color={ink} size={22}/>
          <View style={{flex:1,gap:3}}>
            <Text selectable style={{color:ink,fontWeight:'600'}}>{mutation.action==='delete'?t('dirDelete','Delete')+' · ':''}{item.title}</Text>
            <Text style={{color:muted}}>{t('dirCheckDraft','Couldn’t sync. Review your saved change.')}</Text>
          </View>
          <Ionicons name={open?'chevron-up':'chevron-down'} color={muted} size={17}/>
        </Pressable>
        {open&&<>
          {!!item.photo&&<ContactAvatar name={item.title} photo={item.photo} ink={ink} size={56}/>}
          {!!item.start&&<Text selectable style={{color:ink}}>{eventLabel(item)}</Text>}
          {[item.location,item.company,item.email,item.phone,item.notes].map((value,i)=>value?
            <Text key={i} selectable style={{color:ink}}>{value}</Text>:null)}
          <DirectoryDetails calendar={calendar} colors={colors} readOnly busy value={item} onChange={()=>{}}/>
          <View style={{...row,justifyContent:'flex-end',flexWrap:'wrap'}}>
            {confirmation===id&&<Pressable accessibilityRole="button" onPress={()=>confirm('')}
              style={{minHeight:44,paddingHorizontal:8,justifyContent:'center'}}><Text style={{color:ink}}>{cancel}</Text></Pressable>}
            <Pressable accessibilityRole="button" style={{...row,minHeight:44,paddingHorizontal:8}}
              onPress={()=>confirmation===id?void discard(id):confirm(id)}>
              <Ionicons name={confirmation===id?'trash':'trash-outline'} color={ink} size={18}/>
              <Text style={{color:ink,fontWeight:confirmation===id?'700':'500'}}>{discardLabel}</Text>
            </Pressable>
          </View>
        </>}
      </View>;
    })}
  </View>;
}
