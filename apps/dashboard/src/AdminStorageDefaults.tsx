import {accountMessage,formatAccountMessage,localizedProblem} from './account-locale';
import {useEffect,useState} from 'react';
import {Pressable,Text,TextInput,View} from 'react-native';
import {Surface,SurfaceTitle,type DashboardTheme} from './native-surfaces';
import {useDialog} from './dialog-model';
import {nativeRequest} from './native-account';
import {formatBytes} from './storage-summary';
const limits=()=>[['admin/storage-defaults',accountMessage('fiAccountStorage',"Account storage")],['admin/service-storage-defaults',accountMessage('uiAppServiceStorageLabel',"App service storage")]] as const;
function DefaultEditor({token,colors,route,label}:{token:string;colors:DashboardTheme;route:string;label:string}){
  const dialog=useDialog();
  const [current,setCurrent]=useState<number|null>(null);
  const [amount,setAmount]=useState('');
  const [unit,setUnit]=useState(2);
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{void nativeRequest(route,token).then(value=>{setCurrent(value.capacity);setAmount(String(value.capacity/1024**2));}).catch(error=>setStatus(localizedProblem(error.message)));},[route,token]);
  function save(scope:'new'|'inherited'){
    setBusy(true);
    void nativeRequest(route,token,{capacity:Math.round(Number(amount.replace(',','.'))*1024**unit),scope})
      .then(value=>{setCurrent(value.capacity);setStatus(accountMessage('uiDefaultSaved',"Default saved."));}).catch(error=>setStatus(localizedProblem(error.message))).finally(()=>setBusy(false));
  }
  return <View style={{gap:8}}>
    <Text style={{color:colors.ink,fontWeight:'700'}}>{label}</Text>
    {current!==null&&<>
      <Text style={{color:colors.muted}}>{accountMessage('uiCurrentDefault',"Current default:")} {formatBytes(current)}</Text>
      <TextInput style={{color:colors.ink,minHeight:44,borderColor:colors.line,borderWidth:1,borderRadius:8,padding:8}}
        accessibilityLabel={formatAccountMessage('uiNewDefaultStorage',{name:label})} keyboardType="decimal-pad" value={amount} onChangeText={setAmount}/>
      <View style={{flexDirection:'row',gap:12}}>{['MB','GB','TB'].map((value,index)=>
        <Pressable key={value} accessibilityRole="radio" accessibilityState={{checked:unit===index+2}} onPress={()=>setUnit(index+2)} style={{minHeight:44,justifyContent:'center',paddingHorizontal:8}}>
          <Text style={{color:colors.accent,fontWeight:unit===index+2?'800':'400'}}>{value}</Text></Pressable>)}</View>
      <Pressable accessibilityRole="button" disabled={busy} style={{minHeight:44,justifyContent:'center'}} onPress={()=>dialog(accountMessage('uiApplyDefault','Apply the new default'),accountMessage('uiCustomLimitsHint','Custom limits stay in effect.'),[
        {text:accountMessage('uiNewOnly','New only'),onPress:()=>save('new')},{text:accountMessage('uiNewAndExistingWithoutACustomLimit','New and existing without a custom limit'),onPress:()=>save('inherited')},{text:accountMessage('cancel','Cancel'),style:'cancel'},
      ])}><Text style={{color:colors.accent,fontWeight:'700'}}>{accountMessage('uiSaveDefault',"Save default")}</Text></Pressable>
    </>}
    {!!status&&<Text accessibilityLiveRegion="polite" style={{color:colors.ink}}>{status}</Text>}
  </View>;
}
export default function AdminStorageDefaults({token,colors}:{token:string;colors:DashboardTheme}){
  return <Surface colors={colors}><SurfaceTitle colors={colors} title={accountMessage('uiStorageDefaults',"Storage defaults")} icon="server-outline" tint="lavender"/>
    {limits().map(([route,label])=><DefaultEditor key={route} token={token} colors={colors} route={route} label={label}/>)}
  </Surface>;
}
