// SPDX-License-Identifier: AGPL-3.0-only
import {Ionicons} from '@expo/vector-icons';
import {useEffect,useState,type ComponentProps} from 'react';
import {Modal,Pressable,ScrollView,StyleSheet,Text,View,useWindowDimensions} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {accountMessage as t} from './account-locale';
import {languages,type Preferences} from './preferences';
import type {DashboardTheme} from './native-surfaces';

type Icon=ComponentProps<typeof Ionicons>['name'];
type Option={
  label:string;
  icon:Icon;
  press:()=>void;
  value?:string;
  indicator?:'external'|'none';
  danger?:boolean;
};
type ListProps={colors:DashboardTheme;disabled:boolean;options:Option[]};

export function SettingsList({colors,disabled,options}:ListProps){
  const {width,fontScale}=useWindowDimensions();
  const stack=width/Math.max(1,fontScale)<365;
  return <View style={[styles.group,{borderColor:colors.line,backgroundColor:colors.panel}]}>
    {options.map(({icon,label,press,value,indicator,danger},index)=>
      <Pressable key={icon} accessibilityRole={indicator==='external'?'link':'button'} accessibilityLabel={label}
        accessibilityValue={value?{text:value}:undefined} accessibilityState={{disabled}}
        disabled={disabled} onPress={press}
        style={({pressed})=>[styles.row,{backgroundColor:pressed?colors.soft:colors.panel,opacity:disabled?.6:1}]}>
        <Ionicons accessible={false} name={icon} color={danger?colors.danger:colors.accent} size={21}/>
        <View style={[styles.rowBody,index>0&&styles.divider,{borderColor:colors.line}]}>
          <View style={[styles.labels,stack&&styles.stack]}>
            <Text style={{flexShrink:1,fontSize:16,color:danger?colors.danger:colors.ink}}>{label}</Text>
            {value&&<Text style={{flexShrink:1,fontSize:15,color:colors.muted,textAlign:stack?'left':'right'}}>{value}</Text>}
          </View>
          {indicator!=='none'&&<Ionicons accessible={false} name={indicator==='external'?'open-outline':'chevron-forward'} size={17} color={colors.muted}/>}
        </View>
      </Pressable>)}
  </View>;
}

type DisplayProps=Omit<ListProps,'options'>&{
  active:boolean;
  reducedMotion:boolean;
  preferences:Preferences;
  change:(preferences:Preferences)=>void;
};
export function DisplayPreferences({colors,disabled,active,reducedMotion,preferences,change}:DisplayProps){
  const [picker,show]=useState<keyof Preferences>();
  const close=()=>show(undefined);
  useEffect(()=>{if(!active)show(undefined);},[active]);
  const theme=t('naTheme','Theme'),language=t('naLanguage','Language');
  const themes=[
    ['system',t('naSystemTheme','System theme')],['light',t('naLight','Light')],['dark',t('naDark','Dark')]
  ] as const;
  const system=t('naSystemLanguage','System language');
  const names=languages.map(([id,label])=>[id,id==='system'?system:label] as const);
  const choices=picker==='theme'?themes:names;
  return <>
    <SettingsList colors={colors} disabled={disabled} options={[
      {label:theme,icon:'contrast-outline',value:themes.find(([id])=>id===preferences.theme)?.[1],press:()=>show('theme')},
      {label:language,icon:'language-outline',value:names.find(([id])=>id===preferences.language)?.[1]??system,press:()=>show('language')}
    ]}/>
    <Modal visible={active&&!!picker} transparent animationType={reducedMotion?'none':'fade'} onRequestClose={close}
      supportedOrientations={['portrait','portrait-upside-down','landscape']}>
      <SafeAreaView style={styles.overlay}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close}/>
        <View accessibilityViewIsModal onAccessibilityEscape={close} style={[styles.sheet,{backgroundColor:colors.panel}]}>
          <View style={[styles.sheetHead,{borderColor:colors.line}]}>
            <Text accessibilityRole="header" style={{flex:1,fontSize:20,fontWeight:'700',color:colors.ink}}>
              {picker==='theme'?theme:language}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('naDone','Done')} onPress={close}
              style={({pressed})=>[styles.close,{backgroundColor:pressed?colors.line:colors.soft}]}>
              <Ionicons accessible={false} name="close" size={22} color={colors.ink}/>
            </Pressable>
          </View>
          <ScrollView bounces={false} style={{flexGrow:0}} contentContainerStyle={{paddingBottom:6}}>
            {choices.map(([id,label],index)=>{
              const selected=!!picker&&preferences[picker]===id;
              return <Pressable key={id} accessibilityRole="radio" accessibilityState={{checked:selected,disabled}} accessibilityLabel={label}
                disabled={disabled} onPress={()=>{
                  if(picker==='theme'&&(id==='system'||id==='light'||id==='dark'))change({...preferences,theme:id});
                  else change({...preferences,language:id});
                  close();
                }} style={({pressed})=>[styles.choice,index>0&&styles.divider,{borderColor:colors.line,backgroundColor:pressed?colors.soft:colors.panel}]}>
                <Text style={{flex:1,color:selected?colors.accent:colors.ink,fontSize:17,fontWeight:selected?'600':'400'}}>{label}</Text>
                {selected&&<Ionicons accessible={false} name="checkmark" size={23} color={colors.accent}/>}
              </Pressable>;
            })}
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  </>;
}

const styles=StyleSheet.create({
  group:{borderRadius:18,borderWidth:StyleSheet.hairlineWidth,overflow:'hidden'},
  row:{flexDirection:'row',alignItems:'center',paddingHorizontal:16,gap:12},
  rowBody:{flex:1,flexDirection:'row',alignItems:'center',minHeight:53,paddingVertical:12,gap:8},
  labels:{flex:1,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  stack:{flexDirection:'column',alignItems:'flex-start',gap:3},
  divider:{borderTopWidth:StyleSheet.hairlineWidth},
  overlay:{flex:1,alignItems:'center',justifyContent:'center',padding:18,backgroundColor:'#0007'},
  sheet:{maxHeight:'100%',overflow:'hidden',width:'100%',maxWidth:420,borderRadius:24},
  sheetHead:{paddingLeft:20,paddingVertical:10,paddingRight:12,gap:10,flexDirection:'row',alignItems:'center',borderBottomWidth:StyleSheet.hairlineWidth},
  close:{width:44,height:44,borderRadius:22,justifyContent:'center',alignItems:'center'},
  choice:{marginHorizontal:18,minHeight:52,flexDirection:'row',alignItems:'center',gap:14,paddingVertical:12}
});
