// SPDX-License-Identifier: AGPL-3.0-only
import {Ionicons} from '@expo/vector-icons';
import {useMemo,useState} from 'react';
import {Pressable,Text,useWindowDimensions,View} from 'react-native';
import {accountLocale,accountMessage as t} from './account-locale';
import {localDay} from './calendar-month';
import type {DirectoryPalette} from './DirectoryToolbar';

type Props={
  day:Date;events:ReadonlyMap<string,unknown>;reminders:ReadonlySet<string>;busy:boolean;
  colors:DirectoryPalette;choose:(day:Date)=>void;pick:(day:Date)=>void;
};
export default function DirectoryMonth({day,events,reminders,busy,colors,choose,pick}:Props){
  const {ink,muted,accent,soft}=colors;
  const [width,measure]=useState(0);
  const {fontScale}=useWindowDimensions();
  const locale=accountLocale(),year=day.getFullYear(),month=day.getMonth();
  const today=localDay(new Date());
  const compact=!!width&&width<330*fontScale;
  const {weeks,title,weekday}=useMemo(()=>{
    const first=(new Date(year,month,1).getDay()+6)%7;
    const days=new Date(year,month+1,0).getDate();
    const weekdayFormat=new Intl.DateTimeFormat(locale,{weekday:compact?'narrow':'short'});
    const full=new Intl.DateTimeFormat(locale,{dateStyle:'full'});
    const weekday=Array.from({length:7},(_,i)=>weekdayFormat.format(new Date(2026,0,i+5)));
    const title=new Intl.DateTimeFormat(locale,{month:'long',year:'numeric'}).format(new Date(year,month,1));
    const weeks=Array.from({length:Math.ceil((days+first)/7)},(_,week)=>Array.from({length:7},(_,i)=>{
      const n=week*7+i-first+1;
      if(n<1||n>days)return null;
      const date=new Date(year,month,n);
      return {n,date,key:localDay(date),label:full.format(date)};
    }));
    return {weekday,title,weeks};
  },[locale,year,month,compact]);
  function arrow(offset:-1|1){
    const previous=offset<0;
    return <Pressable disabled={busy} accessibilityRole="button"
      accessibilityLabel={previous?t('dirPrevMonth','Previous month'):t('dirNextMonth','Next month')}
      onPress={()=>pick(new Date(year,month+offset,1))}
      style={({pressed})=>({width:44,minHeight:44,alignItems:'center',justifyContent:'center',opacity:pressed?0.55:1})}>
      <Ionicons name={previous?'chevron-back':'chevron-forward'} size={19} color={accent}/>
    </Pressable>;
  }
  return <View style={{gap:6}} onLayout={event=>measure(event.nativeEvent.layout.width)}>
    <View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:6,marginBottom:6}}>
      <Text accessibilityRole="header" accessibilityLiveRegion="polite"
        style={{color:ink,fontWeight:'700',fontSize:20,letterSpacing:-0.35,flexGrow:1,flexShrink:1,
          flexBasis:compact?135:166}}>{title}</Text>
      <View style={{flexDirection:'row',alignItems:'center',borderRadius:24,backgroundColor:soft}}>
        {arrow(-1)}
        <Pressable accessibilityRole="button" disabled={busy} onPress={()=>choose(new Date())}
          style={({pressed})=>({minHeight:44,minWidth:44,alignItems:'center',justifyContent:'center',opacity:pressed?0.6:1})}>
          <Text style={{color:accent,fontWeight:'600',fontSize:14}}>{t('dirToday','Today')}</Text>
        </Pressable>
        {arrow(1)}
      </View>
    </View>
    <View style={{flexDirection:'row'}}>{weekday.map((label,i)=><Text key={i} style={{flex:1,color:muted,
      fontSize:13,fontWeight:'600',textAlign:'center'}}>{label}</Text>)}</View>
    {weeks.map((week,w)=><View key={w} style={{flexDirection:'row'}}>
      {week.map((entry,i)=>{
        if(!entry)return <View key={i} style={{flex:1}}/>;
        const {n,date,key,label}=entry,selected=n===day.getDate(),current=key===today;
        return <Pressable key={i} accessibilityRole="button" accessibilityState={{selected}} {...{'aria-pressed':selected}}
          accessibilityLabel={label} onPress={()=>choose(new Date(date))}
          style={{flex:1,alignItems:'center',justifyContent:'center',minHeight:44}}>
          {({pressed})=><View style={{alignItems:'center',justifyContent:'center',width:40,maxWidth:'100%',minHeight:40,
            paddingVertical:9,borderRadius:22,backgroundColor:selected?'#3764ce':current||pressed?soft:'transparent',opacity:pressed?0.7:1}}>
            <Text style={{fontWeight:current||selected?'700':'500',fontSize:15,color:selected?'white':current?accent:ink,
              fontVariant:['tabular-nums']}}>{n}</Text>
            <View style={{position:'absolute',bottom:3,flexDirection:'row',gap:2}}>
              {events.has(key)&&<View style={{width:5,height:5,borderRadius:3,backgroundColor:selected?'white':accent}}/>}
              {reminders.has(key)&&<View style={{width:5,height:5,borderRadius:3,backgroundColor:selected?'#edceff':colors.lavenderInk}}/>}
            </View>
          </View>}
        </Pressable>;
      })}
    </View>)}
  </View>;
}
