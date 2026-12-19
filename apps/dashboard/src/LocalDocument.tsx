// SPDX-License-Identifier: AGPL-3.0-only
import {useMemo} from 'react';
import {ScrollView,Text,View} from 'react-native';
import {columnName,parseEditableSheet,previewSlides} from './sheet-data';

export default function LocalDocument({text,mime,ink,line}:{text:string;mime:string;ink:string;line:string}){
  const rows=useMemo(()=>text.length<=48000&&(mime==='text/csv'||mime==='text/tab-separated-values')
    ?parseEditableSheet(text.replace(/^\ufeff/,''),mime==='text/csv'?',':'\t'):null,[text,mime]);
  const slides=useMemo(()=>mime==='text/markdown'?previewSlides(text):null,[text,mime]);
  const columns=rows?Math.max(...rows.map(row=>row.length)):0;
  return <ScrollView style={{maxHeight:'100%'}} contentContainerStyle={{padding:16,gap:16}}>
    {rows?<ScrollView horizontal><View>
      <View style={{flexDirection:'row',paddingLeft:40}}>
        {Array.from({length:columns},(_,i)=><Text key={i} style={{width:120,padding:6,fontWeight:'600',color:ink}}>{columnName(i)}</Text>)}
      </View>
      {rows.map((row,index)=><View key={index} style={{flexDirection:'row'}}>
        <Text style={{width:40,padding:6,color:ink}}>{index+1}</Text>
        {Array.from({length:columns},(_,i)=><Text key={i} selectable style={{width:120,padding:6,color:ink,borderColor:line,borderBottomWidth:1,borderRightWidth:1}}>{row[i]}</Text>)}
      </View>)}
    </View></ScrollView>:slides?slides.map((slide,index)=>
      <View key={index} style={{padding:20,borderRadius:14,borderWidth:1,borderColor:line,minHeight:180,gap:10}}>
        <Text style={{color:ink,fontSize:13}}>{index+1} / {slides.length}</Text>
        <Text selectable style={{color:ink,fontSize:19}}>{slide.trim().replace(/^#{1,6} /gm,'')}</Text>
      </View>):<Text selectable style={{fontSize:17,color:ink}}>{text}</Text>}
  </ScrollView>;
}
