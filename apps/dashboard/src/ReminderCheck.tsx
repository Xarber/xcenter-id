// SPDX-License-Identifier: AGPL-3.0-only
import {Ionicons} from '@expo/vector-icons';
import {Pressable,View} from 'react-native';

export type ReminderCheckProps={
  checked:boolean;disabled:boolean;label:string;onPress:()=>void;accent:string;muted:string;
};
export default function ReminderCheck({checked,disabled,label,onPress,accent,muted}:ReminderCheckProps){
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} disabled={disabled}
    accessibilityState={{checked,disabled}} onPress={onPress}
    style={({pressed})=>({width:44,minHeight:48,justifyContent:'center',alignItems:'center',opacity:pressed?0.65:1})}>
    <View style={{width:23,height:23,borderRadius:12,borderWidth:2,borderColor:checked?accent:muted,
      backgroundColor:checked?accent:'transparent',alignItems:'center',justifyContent:'center'}}>
      {checked&&<Ionicons name="checkmark" size={16} color="white"/>}
    </View>
  </Pressable>;
}
