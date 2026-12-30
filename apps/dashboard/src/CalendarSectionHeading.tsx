// SPDX-License-Identifier: AGPL-3.0-only
import {Ionicons} from '@expo/vector-icons';
import {useState} from 'react';
import {ActivityIndicator,Text,useWindowDimensions,View} from 'react-native';
import {DirectoryAdd,type DirectoryPalette} from './DirectoryToolbar';

type Props={
  colors:DirectoryPalette;
  title:string;icon:'calendar-outline'|'list-circle-outline';busy?:boolean;
  label:string;add?:(()=>void);
};
export default function CalendarSectionHeading({colors,title,icon,busy,label,add}:Props){
  const [width,measure]=useState(0);
  const {fontScale}=useWindowDimensions();
  const reminders=icon==='list-circle-outline';
  return <View style={{flexDirection:'row',alignItems:'center',gap:8,minHeight:44}}
    onLayout={e=>measure(e.nativeEvent.layout.width)}>
    <Ionicons name={icon} color={reminders?colors.lavenderInk:colors.accent} size={22} accessible={false}/>
    <Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700',fontSize:17,flex:1,minWidth:0}}>{title}</Text>
    {busy&&<ActivityIndicator color={colors.muted}/>}
    {add&&<DirectoryAdd colors={colors} label={label} icon="add" onPress={add} busy={busy} lavender={reminders}
      compact={width<364*fontScale}/>}
  </View>;
}
