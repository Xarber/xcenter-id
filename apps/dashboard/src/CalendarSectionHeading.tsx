// SPDX-License-Identifier: AGPL-3.0-only
import {Ionicons} from '@expo/vector-icons';
import {useState} from 'react';
import {ActivityIndicator,Pressable,Text,useWindowDimensions,View} from 'react-native';

type Props={
  colors:{ink:string;muted:string;line:string};
  title:string;icon:'calendar-outline'|'list-circle-outline';busy?:boolean;
  label:string;add?:(()=>void);
};
export default function CalendarSectionHeading({colors,title,icon,busy,label,add}:Props){
  const [width,measure]=useState(0);
  const {fontScale}=useWindowDimensions();
  const compact=width<300*fontScale;
  return <View style={{flexDirection:'row',alignItems:'center',gap:8,minHeight:44}}
    onLayout={e=>measure(e.nativeEvent.layout.width)}>
    <Ionicons name={icon} color={colors.ink} size={20}/>
    <Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700',fontSize:17,flex:1,minWidth:0}}>{title}</Text>
    {busy&&<ActivityIndicator color={colors.muted}/>}
    {add&&<Pressable accessibilityRole="button" accessibilityLabel={label} onPress={add} disabled={busy}
      style={({pressed})=>({justifyContent:'center',alignItems:'center',minWidth:44,minHeight:44,
        paddingHorizontal:compact?8:12,borderRadius:12,borderWidth:1,borderColor:colors.line,opacity:pressed||busy?0.65:1})}>
      {compact?<Ionicons name="add" size={22} color={colors.ink}/>:<Text style={{color:colors.ink,fontWeight:'600'}}>{label}</Text>}
    </Pressable>}
  </View>;
}
