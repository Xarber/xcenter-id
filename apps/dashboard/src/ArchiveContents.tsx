// SPDX-License-Identifier: AGPL-3.0-only
import {useState} from 'react';
import {Pressable,ScrollView,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {buildZipTree,type ZipEntry} from './media-library';
import {formatBytes} from './storage-summary';
import {accountMessage,formatAccountMessage} from './account-locale';
import type {DashboardTheme} from './native-surfaces';

export default function ArchiveContents({zip,colors,fullscreen=true}:{
  zip:{entries:ZipEntry[];total:number;documentText?:string};
  colors:Pick<DashboardTheme,'ink'|'muted'|'accent'|'line'>;
  fullscreen?:boolean;
}){
  const [expandedZip,setExpandedZip]=useState<Set<string>>(()=>new Set());
  if(zip.documentText)return <ScrollView style={fullscreen?{flex:1}:{maxHeight:300}} contentContainerStyle={{padding:16}}>
    <Text selectable style={{color:colors.ink,fontSize:17,lineHeight:26}}>{zip.documentText}</Text>
  </ScrollView>;
  return <>
            <Text style={{color:colors.muted}}>{(zip.total===1?accountMessage('lvEntriesOne','{count} entry · archives are listed without being extracted.'):accountMessage('lvEntriesOther','{count} entries · archives are listed without being extracted.')).replace('{count}',String(zip.total))}</Text>
            <ScrollView
              style={fullscreen
                ?{flex:1,minHeight:0,minWidth:0}
                :{maxHeight:300}}
              contentContainerStyle={{paddingBottom:8}}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
            >
              {buildZipTree(zip.entries,expandedZip).map(row=>row.directory?<Pressable key={row.key} accessibilityRole="button" accessibilityState={{expanded:row.expanded}} onPress={()=>setExpandedZip(prev=>{const next=new Set(prev);if(next.has(row.path))next.delete(row.path);else next.add(row.path);return next;})} style={{flexDirection:'row',alignItems:'center',gap:6,paddingVertical:6,paddingLeft:row.depth*16,borderBottomWidth:1,borderBottomColor:colors.line}}>
                <Ionicons name={row.hasChildren?(row.expanded?'chevron-down':'chevron-forward'):'remove-outline'} size={14} color={colors.muted}/>
                <Ionicons name="folder-outline" size={16} color={colors.accent}/>
                <View style={{flex:1}}>
                  <Text numberOfLines={1} style={{color:colors.ink,fontFamily:'monospace',fontSize:12,fontWeight:'700'}}>{row.name}</Text>
                  {row.modified&&<Text style={{color:colors.muted,fontSize:11}}>{row.modified.replace('T',' ')}</Text>}
                </View>
              </Pressable>:<View key={row.key} style={{flexDirection:'row',alignItems:'center',gap:6,paddingVertical:6,paddingLeft:row.depth*16+20,borderBottomWidth:1,borderBottomColor:colors.line}}>
                <Ionicons name="document-outline" size={16} color={colors.accent}/>
                <View style={{flex:1}}>
                  <Text selectable numberOfLines={2} style={{color:colors.ink,fontFamily:'monospace',fontSize:12}}>{row.name}</Text>
                  <Text style={{color:colors.muted,fontSize:11}}>{formatBytes(row.size)+' · '+formatAccountMessage('uiCompressedSize',{size:formatBytes(row.compressedSize)})+' · '+row.method}{row.encrypted?' · '+accountMessage('lvEncrypted',"encrypted"):''}{row.modified?' · '+row.modified.replace('T',' '):''}</Text>
                </View>
              </View>)}
            </ScrollView>
          </>;
}
