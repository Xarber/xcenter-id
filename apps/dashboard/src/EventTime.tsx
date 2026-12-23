// SPDX-License-Identifier: AGPL-3.0-only
import {useState} from 'react';
import {Platform,Pressable,Text,View} from 'react-native';
import DatePicker from '@react-native-community/datetimepicker';
import {accountLocale} from './account-locale';

export default function EventTime({label,value,change,ink,dateOnly=false}:{dateOnly?:boolean;label:string;value:Date;change:(next:Date)=>void;ink:string}){
  const [mode,show]=useState<'date'|'time'>();
  return <View style={{gap:4}}>
    <View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:12}}>
      <Text style={{color:ink,flexGrow:1}}>{label}</Text>
      {(dateOnly?['date'] as const:['date','time'] as const).map(part=><Pressable key={part} accessibilityRole="button"
        accessibilityLabel={label+' '+part} onPress={()=>show(part===mode?undefined:part)}
        style={{padding:10,borderRadius:10,backgroundColor:'#657fd629'}}>
        <Text style={{color:ink}}>{value.toLocaleString(accountLocale(),part==='date'?{dateStyle:'medium'}:{timeStyle:'short'})}</Text>
      </Pressable>)}
    </View>
    {mode&&(!dateOnly||mode==='date')&&<DatePicker key={mode} value={value} mode={mode} display={Platform.OS==='ios'?'spinner':'default'}
      onDismiss={()=>show(undefined)} onValueChange={(_,date)=>{if(Platform.OS==='android')show(undefined);change(date);}}/>}
  </View>;
}
