// SPDX-License-Identifier: AGPL-3.0-only
import {useState} from 'react';
import {ActivityIndicator,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {accountMessage,formatAccountMessage} from './account-locale';
import NativeActionButton from './NativeActionButton';
import {openSummarySession,summaryCache} from './local-release-model';
import {useReleaseSummary} from './use-release-summary';
import type {Release} from './release-info';

type Props={
  compact?:boolean;
  previous:string|null;
  releases:Release[];
  colors:{panel:string;ink:string;muted:string;accent:string;line:string};
};

export default function ReleaseSummary({compact=false,previous,releases,colors}:Props){
  const [manual,setManual]=useState(false);
  const [expanded,setExpanded]=useState(false);
  const {result,total,retry}=useReleaseSummary(releases,compact||manual,openSummarySession,summaryCache);
  if(!total)return null;
  return <View style={{gap:10}}>
    {!compact&&<NativeActionButton colors={colors} icon={manual?'chevron-up':'sparkles-outline'}
      label={manual?accountMessage('uiHideUpdateSummary','Hide update summary'):previous?formatAccountMessage('uiSummarizeChangesSinceVersion',{version:previous}):accountMessage('uiSummarizeOnThisDevice','Summarize on this device')}
      onPress={()=>setManual(value=>!value)}/>}
    {(compact||manual)&&<View style={{gap:8,padding:14,borderRadius:14,borderWidth:1,borderColor:colors.line}}>
      <View style={{flexDirection:'row',alignItems:'center',gap:7}}>
        <Ionicons name="sparkles-outline" accessible={false} size={18} color={colors.accent}/>
        <Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700',flexShrink:1}}>{accountMessage('uiSummaryChangelog','On-device summary')}</Text>
      </View>
      <View accessibilityLiveRegion="polite" style={{gap:10}}>
        {result.status==='busy'&&<View style={{flexDirection:'row',alignItems:'center',gap:8}}>
          <ActivityIndicator size="small" color={colors.accent}/>
          <Text style={{color:colors.muted,flexShrink:1}}>{total>1?formatAccountMessage('uiLocalSummaryProgress',{done:Math.min(result.done+1,total),total}):accountMessage('uiSummarizing','Summarizing…')}</Text>
        </View>}
        {result.status==='ready'&&result.paragraphs.slice(0,compact&&!expanded?1:undefined).map((text,index)=>
          <Text key={index} selectable style={{color:colors.ink,fontSize:15,lineHeight:21}}>{text}</Text>)}
        {result.status==='unavailable'&&<Text style={{color:colors.muted}}>{accountMessage('uiLocalSummaryUnavailable','On-device AI isn’t available here. You can still read every change.')}</Text>}
        {result.status==='failed'&&<Text style={{color:colors.muted}}>{accountMessage('uiLocalSummaryFailed','Couldn’t finish the summary. Your full notes are still available.')}</Text>}
      </View>
      {result.status==='ready'&&<Text style={{color:colors.muted,fontSize:13,lineHeight:18}}>{accountMessage('uiLocalSummaryCaveat','AI summaries can miss details.')}</Text>}
      {result.status==='ready'&&compact&&result.paragraphs.length>1&&<NativeActionButton colors={colors}
        icon={expanded?'chevron-up':'chevron-down'} label={expanded?accountMessage('uiLocalSummaryLess','Show less'):accountMessage('uiLocalSummaryMore','Read the rest')}
        onPress={()=>setExpanded(value=>!value)}/>}
      {(result.status==='unavailable'||result.status==='failed')&&<NativeActionButton colors={colors} icon="refresh-outline" label={accountMessage('uiLocalSummaryRetry','Try again')} onPress={retry}/>}
    </View>}
  </View>;
}
