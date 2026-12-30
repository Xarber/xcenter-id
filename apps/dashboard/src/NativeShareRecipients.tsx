// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useMemo,useState} from 'react';
import {ActivityIndicator,Image,Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {accountMessage} from './account-locale';
import {type Friend} from './friends-model';
import {friendBatch,shareCandidates} from './file-toolbar';
import {accountHost,nativeRequest} from './native-account';
import {type DashboardTheme} from './native-surfaces';

type Palette=Pick<DashboardTheme,'ink'|'muted'|'accent'|'line'|'soft'>;
const viewerColors:Palette={ink:'#edf3ff',muted:'#b1c1dc',accent:'#a8c7ff',line:'#39465d',soft:'#20334c'};

// Live recipients are only fetched while the picker is presented. A late reply
// from a dismissed picker must never populate the next account's list.
export default function NativeShareRecipients({token,colors=viewerColors,busy,onChoose}:{
  token:string;colors?:Palette;busy:boolean;onChoose:(id:string)=>void;
}){
  const [query,setQuery]=useState('');
  const [limit,setLimit]=useState(friendBatch);
  const [generation,reload]=useState(0);
  const [result,setResult]=useState<{account:string;friends:Friend[]|null}>();
  useEffect(()=>{
    const request=new AbortController();
    setResult(undefined);
    setQuery('');
    setLimit(friendBatch);
    void nativeRequest('friends',token,undefined,'GET',request.signal,true).then(data=>{
      if(!request.signal.aborted)setResult({account:token,friends:Array.isArray(data?.friends)?data.friends:null});
    }).catch(()=>{
      if(!request.signal.aborted)setResult({account:token,friends:null});
    });
    return ()=>request.abort();
  },[generation,token]);
  const people=result?.account===token?result.friends:undefined;
  const {matches,more}=useMemo(()=>shareCandidates(people??[],query,limit),[people,query,limit]);
  function action(label:string,press:()=>void){
    return <Pressable accessibilityRole="button" disabled={busy} onPress={press}
      style={({pressed})=>[s.action,{backgroundColor:pressed?colors.soft:undefined}]}>
      <Text style={{color:colors.accent,fontWeight:'600'}}>{label}</Text>
    </Pressable>;
  }
  if(people===undefined)return <View style={s.row} accessible accessibilityRole="progressbar">
    <ActivityIndicator color={colors.accent}/>
    <Text style={{color:colors.muted}}>{accountMessage('frLoading','Loading friends')}</Text>
  </View>;
  if(people===null)return <>
    <Text accessibilityRole="alert" style={{color:colors.muted}}>{accountMessage('fiShareFailed','Couldn’t load your friends.')}</Text>
    {action(accountMessage('dirRetry','Try again'),()=>reload(n=>n+1))}
  </>;
  if(!people.length)return <Text style={{color:colors.muted}}>{accountMessage('fiInviteHint','Find or invite a friend from Friends.')}</Text>;
  const prompt=accountMessage('fiSearchFriends','Search friends');
  return <View style={{gap:3}}>
    {people.length>6&&<View style={[s.row,{backgroundColor:colors.soft,borderRadius:12}]}>
      <Ionicons accessible={false} name="search" color={colors.muted} size={19}/>
      <TextInput value={query} onChangeText={value=>{setQuery(value);setLimit(friendBatch);}}
        accessibilityLabel={prompt} placeholder={prompt} placeholderTextColor={colors.muted}
        editable={!busy} autoCapitalize="none" autoCorrect={false} clearButtonMode="while-editing"
        style={{color:colors.ink,flex:1,minHeight:44,fontSize:16}}/>
    </View>}
    {!matches.length&&<Text accessibilityLiveRegion="polite" style={{color:colors.muted,paddingVertical:12}}>
      {accountMessage('fiNoMatchingFriends','No matching friends.')}
    </Text>}
    {matches.map(person=><Pressable key={person.id} disabled={busy} accessibilityRole="button"
      accessibilityLabel={accountMessage('fiShareWith','Share with @{name}').replace('{name}',person.username)}
      onPress={()=>onChoose(person.id)}
      style={({pressed})=>[s.row,{backgroundColor:pressed?colors.soft:undefined,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:colors.line}]}>
      {person.avatar?<Image accessible={false} source={{uri:accountHost+person.avatar}} style={s.avatar}/>:
        <Ionicons accessible={false} name="person-circle-outline" size={34} color={colors.muted}/>}
      <Text style={{color:colors.ink,fontWeight:'600',flex:1}}>@{person.username}</Text>
      <Ionicons accessible={false} name="chevron-forward" size={16} color={colors.muted}/>
    </Pressable>)}
    {more&&action(accountMessage('uiLoadMore','Load more'),()=>setLimit(n=>n+friendBatch))}
  </View>;
}

const s=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:9,minHeight:52},
  action:{alignSelf:'center',justifyContent:'center',minHeight:44,paddingHorizontal:12,borderRadius:11},
  avatar:{height:34,width:34,borderRadius:17},
});
