import {accountMessage,formatAccountMessage,releaseText} from './account-locale';
import ReleaseSummary from './ReleaseSummary';
import NativeActionButton from './NativeActionButton';
import {Ionicons} from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import {useState} from 'react';
import {Image,Modal,Pressable,ScrollView,Text,View,useWindowDimensions} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {announcementCoverage,currentRelease,releaseByVersion,releaseHistory,releaseId,releaseOverview,releaseStatus,releasesSince} from './release-info';
import technicalNotes from './release-commits.json';

const icons={permissions:'shield-checkmark-outline',calendar:'calendar-outline',items:'location-outline',desktop:'desktop-outline',navigation:'compass-outline',mail:'mail-outline',people:'people-outline',history:'book-outline',shield:'shield-checkmark-outline',key:'key-outline',storage:'server-outline',lock:'lock-closed-outline',hidden:'eye-off-outline'} as const;
const notes=technicalNotes as Record<string,{revision:string;commits:{id:string;title:string;detail:string}[]}>;

export default function ReleaseNotes({mode,rows,previous,colors,developer,close,open,back}:{
  mode:string|null;rows:string[][];previous:string|null;colors:{panel:string;ink:string;muted:string;accent:string;line:string};
  developer:boolean;close:()=>void;back:()=>void;open:(mode:string)=>void;
}){
  const [copyStatus,setCopyStatus]=useState('');
  const [technicalVersion,setTechnicalVersion]=useState<string|null>(null);
  const latest=mode==='latest';
  const archive=mode==='history';
  const changes=mode==='changes';
  const unseen=releasesSince(previous);
  const coverage=announcementCoverage(previous,rows);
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
  const summaryPanel=<ReleaseSummary releases={unseen.length?unseen:[currentRelease]} previous={unseen.length?previous:null} colors={colors}/>;
  const title=latest?formatAccountMessage('uiWhatsNewVersion',{version:currentRelease.version}):archive?accountMessage('shVersionHistory',"Version history"):changes?(previous?formatAccountMessage('uiChangesSincePrevious',{version:previous}):formatAccountMessage('uiWhatsNewVersion',{version:currentRelease.version})):release?.version+' · '+releaseText(release?.title??'');
  const {height,fontScale}=useWindowDimensions();
  const pinActions=height>=440&&fontScale<=1.4;
  const actions=latest?<View style={{flexDirection:'row',flexWrap:'wrap',gap:10,justifyContent:'flex-end',
    ...(pinActions?{paddingHorizontal:20,paddingVertical:12,borderTopWidth:1,borderColor:colors.line}:{})}}>
    <NativeActionButton colors={colors} label={accountMessage('uiReadAllChanges',"Read all changes")} icon="book-outline" onPress={()=>open('changes')}/>
    <NativeActionButton colors={colors} label={accountMessage('naDone',"Done")} icon="checkmark" onPress={close}/>
  </View>:null;
  if(!mode||(!archive&&!changes&&!release)||(technical&&!details))return null;
  return <Modal visible onRequestClose={latest||archive?close:back} presentationStyle={latest?'pageSheet':'fullScreen'}>
    <SafeAreaView style={{flex:1,backgroundColor:colors.panel}}>
      <ScrollView key={mode} contentContainerStyle={{padding:20,gap:16}}>
        <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
          {latest&&<Image source={require('../public/assets/branding/xcenter-id-512.png')} accessible={false} style={{width:36,height:36,borderRadius:10}}/>}
          <Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'800',fontSize:23,flex:1}}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={accountMessage('uiCloseReleaseNotes',"Close release notes")} onPress={close} style={{padding:12}}>
            <Ionicons name="close" size={22} color={colors.accent}/>
          </Pressable>
        </View>
        {latest?<>
          <ReleaseSummary compact releases={unseen} previous={previous} colors={colors}/>
          <Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700'}}>{coverage.complete?accountMessage('uiFullChangelog',"Full changelog"):accountMessage('uiHighlights',"Highlights")}</Text>
          {entries(rows)}
          {!coverage.complete&&<Text style={{color:colors.muted}}>{coverage.remaining===1?accountMessage('uiOneReleaseChange',"1 more change is in the full changelog."):formatAccountMessage('uiMoreReleaseChanges',{count:coverage.remaining})}</Text>}
          {!pinActions&&actions}</>:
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
      {pinActions&&actions}
    </SafeAreaView>
  </Modal>;
}
