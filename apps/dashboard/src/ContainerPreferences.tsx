import {useEffect,useState} from 'react';
import {View,Text,Switch} from 'react-native';
import {nativeRequest} from './native-account';
export default function ContainerPreferences({developer=false,token,colors}:{developer?:boolean;token:string;colors:{ink:string;muted:string}}){
 const key=developer?'developerRecords':'showAll';
 const [value,setValue]=useState<boolean|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{let live=true;setValue(null);nativeRequest('file-container-preferences',token).then(result=>{if(live)setValue(result[key]);}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[key,token]);
 return <View style={{gap:5}}><View style={{flexDirection:'row',alignItems:'center',gap:12}}><View style={{flex:1}}><Text style={{color:colors.ink,fontWeight:'600'}}>{developer?'Show my apps’ records':'Show all app containers'}</Text><Text style={{color:colors.muted}}>{developer?'Browse your own linked apps’ private records and files.':'Include empty and non-browseable app folders in Files.'}</Text></View><Switch accessibilityLabel={developer?'Show my apps’ records':'Show all app containers'} value={value??false} disabled={busy||value===null} onValueChange={enabled=>{setBusy(true);setError('');void nativeRequest('file-container-preferences',token,{[key]:enabled}).then(result=>setValue(result[key])).catch(e=>setError(e.message)).finally(()=>setBusy(false));}}/></View>{error&&<Text accessibilityRole="alert" style={{color:colors.ink}}>{error}</Text>}</View>;
}
