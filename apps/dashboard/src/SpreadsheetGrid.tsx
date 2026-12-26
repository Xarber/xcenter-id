import {accountMessage,formatAccountMessage} from './account-locale';
import {useMemo} from 'react';
import {Pressable,ScrollView,Text,TextInput,View} from 'react-native';

import {parseEditableSheet,columnName,serializeGrid} from './sheet-data';
export default function SpreadsheetGrid({name,draft,change,ink='#26384b',line='#aab8c8'}:{
  name:string;draft:string;change:(value:string)=>void;ink?:string;line?:string;
}){
  const separator=/\.tsv$/i.test(name)?'\t':',';
  const bom=draft.startsWith('\ufeff')?'\ufeff':'';
  const body=draft.slice(bom.length);
  const rows=useMemo(()=>body.length<=48_000?parseEditableSheet(body,separator):null,[body,separator]);
  if(!rows)return null;
  const columns=Math.max(...rows.map(row=>row.length));
  function edit(row:number,column:number,value:string){
    if(!rows)return;
    const updated=rows.map((cells,index)=>{
      if(index!==row)return cells;
      const next=[...cells];
      while(next.length<=column)next.push('');
      next[column]=value;
      return next;
    });
    change(serializeGrid(draft,separator,updated));
  }
  return <ScrollView horizontal keyboardShouldPersistTaps="handled">
    <View>
      <View style={{flexDirection:'row'}}>
        <Text style={{width:36,color:ink}}>{accountMessage('uiRow',"Row")}</Text>
        {Array.from({length:columns},(_,column)=><Text key={column} style={{width:108,color:ink}}>{columnName(column)}</Text>)}
      </View>
      {rows.map((cells,row)=><View key={row} style={{flexDirection:'row',alignItems:'center'}}>
        <Text style={{width:36,color:ink}}>{row+1}</Text>
        {Array.from({length:columns},(_,column)=><TextInput key={column}
          accessibilityLabel={formatAccountMessage('uiSheetCell',{cell:columnName(column)+(row+1)})} value={cells[column]??''}
          onChangeText={value=>edit(row,column,value)} multiline maxLength={2000}
          style={{width:108,minHeight:44,color:ink,borderWidth:1,borderColor:line,padding:6}}/>)}
      </View>)}
      <View style={{flexDirection:'row',gap:12}}>
        {rows.length<40&&<Pressable accessibilityRole="button" onPress={()=>change(serializeGrid(draft,separator,[...rows,Array(columns).fill('')]))}
          style={{minHeight:44,justifyContent:'center'}}><Text style={{color:ink}}>+ Row</Text></Pressable>}
        {columns<12&&<Pressable accessibilityRole="button" onPress={()=>edit(0,columns,'')}
          style={{minHeight:44,justifyContent:'center'}}><Text style={{color:ink}}>+ Column</Text></Pressable>}
      </View>
    </View>
  </ScrollView>;
}
