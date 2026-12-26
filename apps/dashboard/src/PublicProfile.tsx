import {accountMessage,localizedProblem} from './account-locale';
import {useEffect,useState} from 'react';
import {Pressable,Switch,Text,View} from 'react-native';
import {nativeRequest} from './native-account';

const options=[['username','Public username'],['givenName','Given name'],['surname','Surname'],['picture','Profile picture']] as const;

export default function PublicProfile({token,colors,close}:{
  token:string;
  colors:{ink:string;muted:string;accent:string;soft:string};
  close:()=>void;
}){
  const [fields,setFields]=useState<string[]|null>(null);
  const [status,setStatus]=useState('');
  const [saving,setSaving]=useState(false);
  useEffect(()=>{
    const request=new AbortController();
    void nativeRequest('profile/visibility',token,undefined,'GET',request.signal)
      .then(result=>{if(!request.signal.aborted)setFields(result.fields);})
      .catch(error=>{if(!request.signal.aborted)setStatus(localizedProblem(error.message));});
    return ()=>request.abort();
  },[token]);
  async function save(){
    if(!fields||saving)return;
    setSaving(true);
    setStatus('');
    try{
      await nativeRequest('profile/visibility',token,{fields});
      close();
    }catch(error){setStatus(error instanceof Error?localizedProblem(error.message):accountMessage('uiCouldNotSaveVisibility',"Could not save visibility."));}
    finally{setSaving(false);}
  }
  return <View style={{gap:12}}>
    <Text style={{color:colors.muted}}>{accountMessage('uiPublicPrivacySummary',"These fields can be read by anyone. Email and birthday remain private.")}</Text>
    {fields&&options.map(([field,label])=><View key={field} style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
      <Text style={{color:colors.ink}}>{label}</Text>
      <Switch accessibilityLabel={label} disabled={saving} value={fields.includes(field)} onValueChange={checked=>{
        setFields(previous=>{
          const current=previous??[];
          if(field==='username')return checked?['username']:[];
          return checked?[...new Set(['username',...current,field])]:current.filter(item=>item!==field);
        });
      }}/>
    </View>)}
    <Pressable accessibilityRole="button" disabled={!fields||saving} onPress={()=>void save()}
      style={{minHeight:44,padding:12,backgroundColor:colors.soft,borderRadius:10}}>
      <Text style={{color:colors.accent}}>{saving?accountMessage('lvSaving',"Saving…"):accountMessage('uiSaveVisibility',"Save visibility")}</Text>
    </Pressable>
    {status&&<Text accessibilityRole="alert" style={{color:colors.ink}}>{status}</Text>}
  </View>;
}
