import {accountMessage,formatAccountMessage,releaseText,accountLanguage,accountLocale} from './account-locale';
import {requireOptionalNativeModule} from 'expo-modules-core';
import {useEffect} from 'react';
import {oneLine,releaseHighlight,summaryInput} from './release-summary';
import NativeActionButton from './NativeActionButton';
import {Ionicons} from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import {useState} from 'react';
import {Modal,Pressable,ScrollView,Text,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {announcementCoverage,currentRelease,releaseByVersion,releaseHistory,releaseId,releaseOverview,releaseStatus,releasesSince} from './release-info';
import technicalNotes from './release-commits.json';

const icons={permissions:'shield-checkmark-outline',calendar:'calendar-outline',items:'location-outline',desktop:'desktop-outline',navigation:'compass-outline',mail:'mail-outline',people:'people-outline',history:'book-outline',shield:'shield-checkmark-outline',key:'key-outline',storage:'server-outline',lock:'lock-closed-outline',hidden:'eye-off-outline'} as const;
const notes=technicalNotes as Record<string,{revision:string;commits:{id:string;title:string;detail:string}[]}>;

export default function ReleaseNotes({mode,rows,previous,colors,developer,close,open,back}:{
  mode:string|null;rows:string[][];previous:string|null;colors:{panel:string;ink:string;muted:string;accent:string;line:string};
  developer:boolean;close:()=>void;back:()=>void;open:(mode:string)=>void;
}){
  const [showSummary,setShowSummary]=useState(false);
  const [copyStatus,setCopyStatus]=useState('');
  const [technicalVersion,setTechnicalVersion]=useState<string|null>(null);
  const latest=mode==='latest';
  const archive=mode==='history';
  const changes=mode==='changes';
  const unseen=releasesSince(previous);
  const input=unseen.length?'Write the summary in '+accountLanguage(accountLocale())+'.\n'+summaryInput(unseen):'';
  const [generated,setGenerated]=useState({input:'',line:''});
  const summary=generated.input===input&&generated.line||releaseHighlight(unseen);
  const coverage=announcementCoverage(previous,rows);
  useEffect(()=>{
    if(!input||(!latest&&!showSummary))return;
    let live=true;
    const engine=requireOptionalNativeModule('XIDFileDrop');
    void engine?.releaseHeadline?.(input).then((value:string)=>{
      if(live&&value)setGenerated({input,line:oneLine(value)});
    }).catch(()=>{});
    return ()=>{live=false;};
  },[input,showSummary,latest]);
  const version=mode;
  const technical=developer&&mode===technicalVersion&&!archive&&!latest;
  const release=latest?currentRelease:releaseByVersion(version??'');
  const details=technical&&developer&&version?notes[version]:null;
  function button(label:string,press:()=>void){return <NativeActionButton label={label} onPress={press} colors={colors}/>;}
  function entries(items:string[][]){
    return items.map(([category,title,description])=><View key={title+description} style={{flexDirection:'row',gap:10}}>
      <Ionicons name={icons[category as keyof typeof icons]??'book-outline'} size={20} color={colors.accent}/>
      <View style={{flex:1,gap:3}}><Text style={{color:colors.ink,fontWeight:'700'}}>{releaseText(title)}</Text>
        <Text style={{color:colors.muted}}>{releaseText(description)}</Text></View>
    </View>);
  }
  function copyId(id:string){
    return <View style={{flexDirection:'row',alignItems:'center',gap:6}}>
      <Text selectable style={{color:colors.muted,flex:1}}>{id}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={accountMessage('uiCopyCommitID',"Copy commit ID")} onPress={()=>{
        void Clipboard.setStringAsync(id).then(copied=>setCopyStatus(copied?accountMessage('uiCopiedCommitId','Copied commit ID'):accountMessage('uiCopyCommitError','Could not copy commit ID'))).catch(()=>setCopyStatus(accountMessage('uiCopyCommitError','Could not copy commit ID')));
      }} style={{padding:12}}><Ionicons name="copy-outline" size={20} color={colors.accent}/></Pressable>
    </View>;
  }
  const summaryPanel=summary.length>0&&<View style={{gap:10}}>
    {button(showSummary?accountMessage('uiHideUpdateSummary',"Hide update summary"):previous?formatAccountMessage('uiSummarizeChangesSinceVersion',{version:previous}):accountMessage('uiShowUpdateSummary',"Show update summary"),()=>setShowSummary(value=>!value))}
    {showSummary&&<Text style={{color:colors.ink}}>{summary}</Text>}
  </View>;
  const title=latest?formatAccountMessage('uiWhatsNewVersion',{version:currentRelease.version}):archive?accountMessage('shVersionHistory',"Version history"):changes?(previous?formatAccountMessage('uiChangesSincePrevious',{version:previous}):formatAccountMessage('uiWhatsNewVersion',{version:currentRelease.version})):release?.version+' · '+releaseText(release?.title??'');
  if(!mode||(!archive&&!changes&&!release)||(technical&&!details))return null;
  return <Modal visible onRequestClose={latest||archive?close:back} presentationStyle={latest?'pageSheet':'fullScreen'}>
    <SafeAreaView style={{flex:1,backgroundColor:colors.panel}}>
      <ScrollView contentContainerStyle={{padding:22,gap:16}}>
        <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
          <Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'800',fontSize:23,flex:1}}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={accountMessage('uiCloseReleaseNotes',"Close release notes")} onPress={close} style={{padding:12}}>
            <Ionicons name="close" size={22} color={colors.accent}/>
          </Pressable>
        </View>
        {latest?<>
          <Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700'}}>{coverage.complete?accountMessage('uiFullChangelog',"Full changelog"):accountMessage('uiHighlights',"Highlights")}</Text>
          {entries(rows)}
          {!coverage.complete&&<Text style={{color:colors.muted}}>{coverage.remaining===1?accountMessage('uiOneReleaseChange',"1 more change is in the full changelog."):formatAccountMessage('uiMoreReleaseChanges',{count:coverage.remaining})}</Text>}
          {!!summary.length&&<View style={{gap:6,padding:12,borderRadius:12,borderWidth:1,borderColor:colors.line}}>
          <View style={{flexDirection:'row',alignItems:'center',gap:6}}><Ionicons name="sparkles-outline" size={17} color={colors.accent}/>
            <Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700'}}>{accountMessage('uiSummaryChangelog',"Summary changelog")}</Text></View>
          <Text style={{color:colors.muted}}>{summary}</Text>
        </View>}{button(accountMessage('uiReadAllChanges',"Read all changes"),()=>open('changes'))}{button(accountMessage('naDone',"Done"),close)}</>:
          changes?<>{button(accountMessage('shBack',"Back"),back)}{summaryPanel}{unseen.map(item=><View key={releaseId(item)} style={{gap:10}}>
            <Text accessibilityRole="header" style={{color:colors.ink,fontSize:18,fontWeight:'700'}}>{item.version} · {releaseText(item.title)}</Text>
            {entries(item.features)}
            {item.fixes.map(fix=><Text key={fix} style={{color:colors.muted}}>{releaseText(fix)}</Text>)}
          </View>)}</>:
          archive?<>{button(accountMessage('shBack',"Back"),back)}{summaryPanel}{previous&&unseen.length>0&&button(formatAccountMessage('uiChangesSincePrevious',{version:previous}),()=>open('changes'))}{releaseHistory.map(item=><View key={releaseId(item)} style={{gap:10,paddingTop:16,borderTopWidth:1,borderColor:colors.line}}>
            <Text accessibilityRole="header" style={{color:colors.ink,fontSize:18,fontWeight:'700'}}>{item.version} · {releaseText(item.title)}</Text>
            <Text style={{color:colors.muted}}>{releaseText(releaseStatus(item))} · {item.date}</Text>
            {entries(releaseOverview(item))}
            {button(formatAccountMessage('uiFullChangesVersion',{version:item.version}),()=>open(releaseId(item)))}
          </View>)}</>:
          release&&<>{button(accountMessage('shBack',"Back"),back)}
            <Text style={{color:colors.muted}}>{releaseText(releaseStatus(release))} · {release.date}</Text>
            {entries(release.features)}
            {release.fixes.length>0&&<><Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700'}}>{accountMessage('uiFixesImprovements',"Fixes & Improvements")}</Text>
              {release.fixes.map(fix=><Text key={fix} style={{color:colors.muted}}>{releaseText(fix)}</Text>)}</>}
            {developer&&button(accountMessage('uiDeveloperNotes',"Developer notes"),()=>setTechnicalVersion(technical?null:releaseId(release)))}
            {details&&<>
              <Text style={{color:colors.muted}}>{accountMessage('uiDeveloperHistoryHint',"Source commits, summaries and identifiers for this version.")}</Text>
              {copyId(details.revision)}
              <Text accessibilityLiveRegion="polite" style={{color:colors.muted}}>{copyStatus}</Text>
              {details.commits.map(commit=><View key={commit.id} style={{gap:6,paddingTop:12,borderTopWidth:1,borderColor:colors.line}}>
                <Text style={{color:colors.ink,fontWeight:'700'}}>{commit.title}</Text>
                <Text style={{color:colors.muted}}>{commit.detail}</Text>{copyId(commit.id)}
              </View>)}
            </>}
          </>}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}
