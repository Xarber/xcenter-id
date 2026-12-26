// SPDX-License-Identifier: AGPL-3.0-only
import {accountMessage,formatAccountMessage} from './account-locale';
import {useMemo,useState} from 'react';
import {Pressable,ScrollView,Text,TextInput,View} from 'react-native';
import {editSlides} from './sheet-data';

export default function SlideEditor({draft,change,ink,line}:{
  draft:string;change:(value:string)=>void;ink:string;line:string;
}){
  const [selected,select]=useState(0);
  const [source,toggle]=useState(false);
  const deck=useMemo(()=>editSlides(draft),[draft]);
  const pages=deck?.pages??[];
  const index=Math.max(0,Math.min(selected,pages.length-1));
  const raw=source||!deck;
  function replace(value:string){
    if(raw||!deck)return change(value);
    const updated=pages.slice();
    updated[index]=value;
    change(deck.join(updated));
  }
  function update(action:'earlier'|'later'|'add'|'copy'){
    if(!deck)return;
    const updated=pages.slice();
    const target=index+(action==='earlier'?-1:1);
    if(action==='add'||action==='copy')updated.splice(target,0,action==='copy'?pages[index]:'# ');
    else updated.splice(target,0,...updated.splice(index,1));
    change(deck.join(updated));select(target);
  }
  function button(label:string,press:()=>void,disabled=false,active=false){
    return <Pressable key={label} accessibilityLabel={label} accessibilityRole="button"
      accessibilityState={{disabled,selected:active}} disabled={disabled} onPress={press}
      style={({pressed})=>({minHeight:44,minWidth:44,paddingHorizontal:10,justifyContent:'center',
        borderRadius:10,backgroundColor:active?line:'transparent',opacity:disabled?.45:pressed?.7:1})}>
      <Text style={{color:ink,fontWeight:'600'}}>{label}</Text></Pressable>;
  }
  return <View style={{gap:6,flexShrink:1,minHeight:140}}>
    <ScrollView horizontal keyboardShouldPersistTaps="handled" style={{flexGrow:0}}>
      {button(raw?accountMessage('uiSlides',"Slides"):accountMessage('uiSource',"Source"),()=>toggle(!source),!deck)}
      {!raw&&pages.map((_,i)=>button(formatAccountMessage('uiSlideIndex',{index:i+1}),()=>select(i),false,i===index))}
    </ScrollView>
    <TextInput key={raw?'source':index} multiline scrollEnabled textAlignVertical="top"
      accessibilityLabel={raw?accountMessage('uiPresentationSource',"Presentation source"):formatAccountMessage('uiSlideTextLabel',{index:index+1})}
      value={raw?draft:pages[index]} onChangeText={replace}
      style={{minHeight:100,height:250,flexShrink:1,color:ink,borderColor:line,borderWidth:1,borderRadius:10,padding:12}}/>
    {!raw&&<ScrollView horizontal keyboardShouldPersistTaps="handled" style={{flexGrow:0}}>
      {button(accountMessage('uiAddSlide',"Add slide"),()=>update('add'),pages.length>=200)}
      {button(accountMessage('uiDuplicate',"Duplicate"),()=>update('copy'),pages.length>=200)}
      {button(accountMessage('uiMoveEarlier',"Move earlier"),()=>update('earlier'),index===0)}
      {button(accountMessage('uiMoveLater',"Move later"),()=>update('later'),index===pages.length-1)}
    </ScrollView>}
  </View>;
}
