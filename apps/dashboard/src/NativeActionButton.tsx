import {Pressable,Text,type ViewStyle} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import type {ComponentProps} from 'react';
import {nativeActionIcon} from './native-action-icons';
import type {DashboardTheme} from './native-surfaces';
type Colors=Pick<DashboardTheme,'ink'|'accent'>&Partial<Pick<DashboardTheme,'panel'|'soft'|'line'|'danger'>>;
export default function NativeActionButton({label,onPress,colors,disabled=false,icon,iconOnly=false,style}:{label:string;onPress:()=>void;colors:Colors;disabled?:boolean;icon?:ComponentProps<typeof Ionicons>['name'];iconOnly?:boolean;style?:ViewStyle}){
  const destructive=/^(Delete|Remove|Revoke|Unlink|Confirm permanent)/.test(label);
  const secondary=/^(Cancel|Close|Previous|Back|Your files)/.test(label);
  const color=destructive?colors.danger??'#c43c49':colors.accent;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
    style={({pressed})=>[{minHeight:44,minWidth:44,alignSelf:'flex-start',maxWidth:'100%',flexDirection:'row',alignItems:'center',justifyContent:'center',gap:7,borderRadius:10,borderWidth:1,borderColor:colors.line??'transparent',backgroundColor:iconOnly?'transparent':secondary?colors.panel??'transparent':colors.soft??'transparent',paddingHorizontal:iconOnly?8:12,paddingVertical:8,opacity:pressed||disabled?.58:1},style]}>
    <Ionicons name={icon??nativeActionIcon(label)} color={color} size={18} accessible={false}/>
    {!iconOnly&&<Text style={{fontSize:14,fontWeight:'600',color:destructive?color:colors.ink,flexShrink:1}}>{label}</Text>}
  </Pressable>;
}
