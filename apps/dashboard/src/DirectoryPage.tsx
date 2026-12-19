// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useState} from 'react';
import {ActivityIndicator,Text,TextInput,View} from 'react-native';
import {accountLocale,accountMessage} from './account-locale';

type Entry={id:string;title:string;start?:string;email?:string;phone?:string;location?:string};
function dateLabel(value:string){
  const match=/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z)?)?$/.exec(value);
  if(!match)return value;
  const [,year,month,day,hour,minute,second,utc]=match;
  const date=new Date(year+'-'+month+'-'+day+'T'+(hour??'00')+':'+(minute??'00')+':'+(second??'00')+(utc??''));
  if(!Number.isFinite(date.getTime()))return value;
  return date.toLocaleString(accountLocale(),{dateStyle:'medium',...(hour?{timeStyle:'short' as const}:{})});
}

export default function DirectoryPage({kind,colors,request,cached,offline}:{
  kind:'calendar'|'contacts';colors:{ink:string;muted:string;line:string};
  cached:(kind:string)=>Promise<any>;request:(kind:string)=>Promise<{items:Entry[]}>;offline:boolean;
}){
  const [items,setItems]=useState<Entry[]>();
  const [pending,setPending]=useState(true);
  const [query,setQuery]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    let live=true,settled=false;
    setPending(true);
    if(!offline)void cached(kind).then(data=>{
      if(live&&!settled&&Array.isArray(data?.items))setItems(data.items);
    }).catch(()=>{});
    setError('');
    request(kind).then(result=>{if(live)setItems(result.items);})
      .catch(reason=>{if(live){setError(reason.message);if(reason.status===401||reason.status===403)setItems(undefined);}})
      .finally(()=>{settled=true;if(live)setPending(false);});
    return ()=>{live=false;};
  },[kind,offline]);
  const search=accountMessage('search','Search');
  const matches=items?.filter(item=>[item.title,item.phone,item.email,item.location,item.start]
    .some(field=>field?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
  return <View style={{gap:12}}>
    <TextInput value={query} onChangeText={setQuery} accessibilityLabel={search} placeholder={search}
      placeholderTextColor={colors.muted} style={{padding:12,borderWidth:1,borderRadius:12,borderColor:colors.line,color:colors.ink}}/>
    {items&&pending&&<ActivityIndicator accessibilityLabel={accountMessage('refreshing','Refreshing…')}/>}
    {!!error&&<Text accessibilityRole="alert" style={{color:colors.muted}}>{error}</Text>}
    {!items&&!error&&<ActivityIndicator/>}
    {matches?.length===0&&<Text style={{color:colors.muted}}>{query?accountMessage('noMatches','No results'):accountMessage('directoryEmpty','Set up sync in Settings → Internet Accounts.')}</Text>}
    {matches?.map(item=><View key={item.id} style={{gap:4,borderBottomWidth:1,borderColor:colors.line,paddingVertical:10}}>
      {item.start&&<Text style={{color:colors.muted}}>{dateLabel(item.start)}</Text>}
      <Text selectable style={{color:colors.ink,fontWeight:'600',fontSize:17}}>{item.title||item.email||item.id}</Text>
      <Text selectable style={{color:colors.muted}}>{[item.location,item.email,item.phone].filter(Boolean).join(' · ')}</Text>
    </View>)}
  </View>;
}
