import {accountMessage,formatAccountMessage,localizedProblem} from './account-locale';
import {useEffect,useRef,useState,type ComponentRef} from 'react';
import {AccessibilityInfo,Alert,Pressable,ScrollView,Text,View} from 'react-native';
import type {DashboardTheme} from './native-surfaces';
import {pickDocumentAsync} from './native-files';
import {lyricFormat,lyricSegments,supplementalActive,useLyrics} from './lyrics-player';

export default function LyricsPanel({path,time,onSeek,request,colors,offline=false}:{
  path:string;time:number;onSeek:(seconds:number)=>void;request:Parameters<typeof useLyrics>[2];
  offline?:boolean;
  colors:Pick<DashboardTheme,'ink'|'muted'|'accent'|'danger'>;
}){
  const player=useLyrics(path,time,request);
  const scroll=useRef<ComponentRef<typeof ScrollView>>(null);
  const locations=useRef(new Map<number,number>());
  const [reduce,setReduce]=useState(false);
  useEffect(()=>{
    let active=true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(active)setReduce(value);});
    const listener=AccessibilityInfo.addEventListener('reduceMotionChanged',setReduce);
    return ()=>{active=false;listener.remove();};
  },[]);
  useEffect(()=>{
    const y=locations.current.get(player.active);
    if(y!==undefined&&player.following)scroll.current?.scrollTo({y:Math.max(0,y-70),animated:!reduce});
  },[player.active,player.following,reduce]);
  function action(label:string,onPress:()=>void){
    return <Pressable accessibilityRole="button" disabled={player.loading} onPress={onPress}>
      <Text style={{padding:8,color:colors.accent}}>{label}</Text>
    </Pressable>;
  }
  const {catalog}=player;
  return <View style={{gap:6,width:'100%'}} accessibilityLabel={accountMessage('uiLyrics',"Lyrics")}>
    <View style={{flexDirection:'row',flexWrap:'wrap'}}>
      {!offline&&action(accountMessage('uiImportLyrics',"Import lyrics"),()=>void pickDocumentAsync(128*1024).then(file=>{
        if(file)return player.importLyrics({format:lyricFormat(file.name),base64:file.content});
      }).catch(error=>player.setError(error instanceof Error?localizedProblem(error.message):accountMessage('uiCouldNotReadTheLyricsFile',"Could not read the lyrics file."))))}
      {!offline&&player.document?.source==='imported'&&action(accountMessage('uiRemoveImportedLyrics',"Remove imported lyrics"),()=>void player.removeImport())}
      {!offline&&catalog&&action(accountMessage('uiSearchLyricsCatalog',"Search lyrics catalog"),()=>Alert.alert(accountMessage('uiTrackMetadataTitle','Share track metadata?'),
        formatAccountMessage('uiTrackMetadataQuestion',{catalog}),[
          {text:accountMessage('cancel','Cancel'),style:'cancel'},{text:accountMessage('search','Search'),onPress:()=>void player.searchCatalog()}
        ]))}
      {!player.following&&action(accountMessage('uiFollowPlayback',"Follow playback"),()=>player.setFollowing(true))}
    </View>
    {!player.loading&&!player.document&&<Text style={{color:colors.muted}}>{accountMessage('uiNoEmbeddedOrImportedLyricsAreAvailable',"No embedded or imported lyrics are available.")}</Text>}
    {!!player.error&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{player.error}</Text>}
    {player.document&&<>
      {player.document.provider&&<Text style={{color:colors.muted}}>{accountMessage('uiLyricsFrom',"Lyrics from")} {player.document.provider}</Text>}
      {player.document.timing!=='plain'&&<View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap'}}>
        {action(accountMessage('uiLyricsLater',"Lyrics later"),()=>player.changeOffset(-.1))}
        <Text style={{color:colors.ink}}>{player.offset.toFixed(1)} s</Text>
        {action(accountMessage('uiLyricsEarlier',"Lyrics earlier"),()=>player.changeOffset(.1))}
      </View>}
      <ScrollView ref={scroll} style={{maxHeight:290}} onScrollBeginDrag={()=>player.setFollowing(false)}>
        {player.document.lines.map((line,index)=>{
          const active=player.active===index;
          const text=<Text style={{color:colors.ink,fontSize:23,fontWeight:active?'800':'600',paddingVertical:8,
            opacity:player.document?.timing==='plain'||active?1:.64}}>
            {lyricSegments(line,player.clock).map((part,key)=><Text key={key} style={{
              color:active&&!part.highlight?colors.muted:colors.ink
            }}>{part.text}</Text>)}
          </Text>;
          return <View key={index} onLayout={event=>locations.current.set(index,event.nativeEvent.layout.y)}>
            {line.start===null?text:<Pressable accessibilityRole="button" accessibilityState={{selected:active}}
              onPress={()=>{onSeek(Math.max(0,line.start!-player.offset));player.setFollowing(true);}}>{text}</Pressable>}
            {line.supplemental?.map((item,key)=><Text key={key} accessibilityLanguage={item.language}
              style={{color:supplementalActive(item,active,player.clock)?colors.ink:colors.muted,
                writingDirection:'auto',fontStyle:item.kind==='background'?'italic':'normal',paddingBottom:4}}>{item.text}</Text>)}
          </View>;
        })}
      </ScrollView>
    </>}
  </View>;
}
