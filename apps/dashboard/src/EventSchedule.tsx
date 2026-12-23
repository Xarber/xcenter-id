// SPDX-License-Identifier: AGPL-3.0-only
import {useRef} from 'react';
import {Pressable,Switch,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {accountMessage as t} from './account-locale';
import {useDialog} from './dialog-model';
import EventTime from './EventTime';
import {canSchedule,eventDates,lastDay,parseDate,toggleAllDay} from './directory-event';
import type {CalendarEntry} from './calendar-month';

export type Schedule=CalendarEntry&{frequency?:string};
export function frequency(entry:Schedule){
  return entry.frequency??entry.repeat?.rule.replace(/^FREQ=/,'')??'';
}
export default function EventSchedule({entry,busy,colors,onChange}:{
  entry:Schedule;busy:boolean;colors:{ink:string;muted:string;line:string};
  onChange:(update:Partial<Schedule>)=>void;
}){
  const ask=useDialog();
  const prior=useRef<Schedule|undefined>(undefined);
  const {ink,muted,line}=colors;
  const row={flexDirection:'row',alignItems:'center',gap:10,minHeight:44} as const;
  const day=entry.start?.length===8;
  const label=t('dirDayLong','All day');
  const repeat=t('dirRepeat','Repeat');
  const choices=[
    ['',t('dirOnce','Never')],['DAILY',t('dirDaily','Daily')],['WEEKLY',t('dirWeekly','Weekly')],
    ['MONTHLY',t('dirMonthly','Monthly')],['YEARLY',t('dirYearly','Yearly')],
  ];
  if(!canSchedule(entry))return <Text style={{color:muted}}>{entry.repeat?
    t('dirSeries','Changes apply to the entire series. Edit dates in your calendar app.'):
    t('dirAdvanced','Use your calendar app to change this event’s time zone or duration.')}</Text>;
  const current=frequency(entry);
  return <View style={{gap:10}}>
    {!!entry.repeat&&<Text style={{color:muted}}>{t('dirEntire','Changes apply to the entire series.')}</Text>}
    <View style={row}>
      <Ionicons name="sunny-outline" size={19} color={muted}/>
      <Text style={{flex:1,color:ink}}>{label}</Text>
      <Switch disabled={busy} value={day} accessibilityLabel={label} onValueChange={()=>{
        if(!day)prior.current=entry;
        onChange(toggleAllDay(entry,prior.current));
      }}/>
    </View>
    <View key={String(day)} style={{gap:10}} pointerEvents={busy?'none':'auto'}>
      <EventTime label={t('dirStarts','Starts')} dateOnly={day} ink={ink} value={parseDate(entry.start)}
        change={next=>onChange(eventDates(entry,'start',next))}/>
      <EventTime label={day?t('dirThrough','Through'):t('dirEnds','Ends')} dateOnly={day} ink={ink}
        value={day?lastDay(entry):parseDate(entry.end)} change={next=>onChange(eventDates(entry,'end',next))}/>
    </View>
    <Pressable disabled={busy} style={{...row,borderTopWidth:1,borderColor:line}} accessibilityRole="button"
      onPress={()=>ask(repeat,undefined,[
        ...choices.map(([value,text])=>({text:(current===value?'✓  ':'')+text,onPress:()=>onChange({frequency:value})})),
        {text:t('cancel','Cancel'),style:'cancel'},
      ])}>
      <Ionicons name="repeat-outline" size={20} color={muted}/>
      <Text style={{color:ink,flex:1}}>{repeat}</Text>
      <Text style={{color:ink,fontWeight:'600'}}>{choices.find(([value])=>value===current)?.[1]}</Text>
      <Ionicons name="chevron-expand" size={17} color={muted}/>
    </Pressable>
  </View>;
}
