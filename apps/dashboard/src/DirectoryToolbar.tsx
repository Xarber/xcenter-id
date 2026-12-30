// SPDX-License-Identifier: AGPL-3.0-only
import {Ionicons} from '@expo/vector-icons';
import {useRef,useState,type ComponentRef} from 'react';
import {ActivityIndicator,Pressable,Text,TextInput,View,useWindowDimensions} from 'react-native';
import type {DashboardTheme} from './native-surfaces';
import {accountMessage as t} from './account-locale';

export type DirectoryPalette=Pick<DashboardTheme,'ink'|'muted'|'line'|'soft'|'panel'|'accent'|'lavender'|'lavenderInk'>;
export const webDirectoryColors:DirectoryPalette={
  ink:'var(--ink)',muted:'var(--muted)',line:'var(--line)',soft:'var(--soft)',panel:'var(--surface)',
  accent:'var(--blue)',lavender:'var(--lavender)',lavenderInk:'var(--directory-purple)',
};

export function DirectorySearch({query,change,colors,pending,add}:{
  query:string;change:(text:string)=>void;colors:DirectoryPalette;pending:boolean;add?:()=>void;
}){
  const [focused,focus]=useState(false);
  const input=useRef<ComponentRef<typeof TextInput>>(null);
  const {muted,ink,accent}=colors;
  const label=t('search','Search');
  return <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
    <View style={{flexDirection:'row',alignItems:'center',flex:1,minWidth:0,gap:8,paddingLeft:12,
      borderRadius:14,backgroundColor:'#657fd615',borderWidth:1,borderColor:focused?accent:'transparent'}}>
      <Ionicons name="search" color={focused?accent:muted} size={18} accessible={false}/>
      <TextInput nativeID="xc-directory-query" ref={input} value={query} onChangeText={change} accessibilityLabel={label} placeholder={label}
        returnKeyType="search" onFocus={()=>focus(true)} onBlur={()=>focus(false)} autoCapitalize="none" autoCorrect={false}
        placeholderTextColor={muted} style={{flex:1,minWidth:0,paddingVertical:8,paddingHorizontal:0,
          minHeight:44,color:ink,fontSize:16}}/>
      {query?<Pressable accessibilityLabel={t('uiClearSearch','Clear search')} accessibilityRole="button"
        onPress={()=>{change('');input.current?.focus();}} style={({pressed})=>({width:44,minHeight:44,alignItems:'center',justifyContent:'center',opacity:pressed?0.65:1})}>
        <Ionicons name="close-circle" size={19} color={muted}/>
      </Pressable>:pending?<ActivityIndicator color={muted} style={{width:44}}/>:<View style={{width:4}}/>}
    </View>
    {add&&<DirectoryAdd label={t('dirAddContact','+ Contact')} icon="person-add-outline" colors={colors} onPress={add}/>}
  </View>;
}

export function DirectoryAdd({label,icon,colors,onPress,busy=false,compact=true,lavender=false}:{
  label:string;icon:'person-add-outline'|'add';colors:DirectoryPalette;onPress:()=>void;
  busy?:boolean;compact?:boolean;lavender?:boolean;
}){
  const color=lavender?colors.lavenderInk:colors.accent;
  const {fontScale}=useWindowDimensions();
  const small=compact||fontScale>1.3;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy} onPress={onPress}
    style={({pressed})=>({flexDirection:'row',alignItems:'center',justifyContent:'center',gap:4,
      minWidth:44,minHeight:44,borderRadius:24,paddingHorizontal:small?8:14,
      backgroundColor:lavender?colors.lavender:colors.soft,opacity:pressed||busy?0.68:1})}>
    <Ionicons name={icon} size={small?22:18} color={color} accessible={false}/>
    {!small&&<Text style={{color,fontSize:14,fontWeight:'600'}}>{label.replace(/^\+\s*/,'')}</Text>}
  </Pressable>;
}
