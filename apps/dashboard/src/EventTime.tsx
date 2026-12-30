// SPDX-License-Identifier: AGPL-3.0-only
import {useState} from 'react';
import {Platform,Pressable,Text,View} from 'react-native';
import DatePicker from '@react-native-community/datetimepicker';
import {accountLocale} from './account-locale';
import {dashboardThemes} from './native-surfaces';

export default function EventTime({label,value,change,ink,dateOnly=false}:{dateOnly?:boolean;label:string;value:Date;change:(next:Date)=>void;ink:string}){
  const [mode,show]=useState<'date'|'time'>();
  const ios=Platform.OS==='ios';
  return <View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:8,minHeight:44}}>
    <Text style={{color:ink,flexGrow:1}}>{label}</Text>
    {(dateOnly?['date'] as const:['date','time'] as const).map(part=>{
      const text=value.toLocaleString(accountLocale(),part==='date'?{dateStyle:'medium'}:{timeStyle:'short'});
      if(ios)return <DatePicker key={part} accessibilityLabel={label} mode={part} value={value} display="compact"
        themeVariant={ink===dashboardThemes.dark.ink?'dark':'light'}
        onValueChange={(_,date)=>change(date)}/>;
      return <Pressable key={part} accessibilityRole="button" accessibilityLabel={label+', '+text}
        onPress={()=>show(part)} style={({pressed})=>({minHeight:44,paddingHorizontal:12,borderRadius:10,
          justifyContent:'center',backgroundColor:'#657fd629',opacity:pressed?0.65:1})}>
        <Text style={{color:ink}}>{text}</Text>
      </Pressable>;
    })}
    {!ios&&mode&&(!dateOnly||mode==='date')&&<DatePicker key={mode} value={value} mode={mode} display="default"
      onDismiss={()=>show(undefined)} onValueChange={(_,date)=>{show(undefined);change(date);}}/>}
  </View>;
}
