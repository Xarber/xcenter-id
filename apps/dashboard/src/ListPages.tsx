import {accountMessage,formatAccountMessage} from './account-locale';
import NativeActionButton from './NativeActionButton';
import {useState} from 'react';
import {Text,TextInput,View} from 'react-native';
import {useDialog} from './dialog-model';
import {pageSizes,readPage,type ListPage} from './list-page';
import type {DashboardTheme} from './native-surfaces';

export default function ListPages({state,label,colors}:{state:ListPage;label:string;colors:Pick<DashboardTheme,'accent'|'ink'|'line'|'muted'|'soft'|'panel'>}){
  const showDialog=useDialog();
  const [draft,setDraft]=useState<string|null>(null);
  if(state.total<=pageSizes[0])return null;
  function commit(){
    if(draft!==null){
      const page=readPage(draft);
      if(page!==null)state.go(page);
    }
    setDraft(null);
  }
  function button(text:string,onPress:()=>void,disabled=false,icon?:"chevron-back"|"chevron-forward"){return <NativeActionButton iconOnly={!!icon} icon={icon??"list-outline"} label={text} onPress={onPress} colors={colors} disabled={disabled}/>;}
  return <View accessibilityLabel={formatAccountMessage('uiPaginationLabel',{name:label})} style={{gap:4,paddingVertical:4,flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',alignItems:'center'}}>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:8,alignItems:'center',flexGrow:1,justifyContent:'space-between'}}>
      <Text accessibilityLiveRegion="polite" style={{color:colors.muted}}>{formatAccountMessage('uiPageRange',{start:state.start+1,end:state.end,total:state.total})}</Text>
      {button(formatAccountMessage('uiItemsPageCount',{count:state.size}),()=>showDialog(accountMessage('uiItemsPerPage',"Items per page"),formatAccountMessage('uiItemsPageDescription',{name:label}),
        [...pageSizes.map(size=>({text:String(size),onPress:()=>state.setSize(size)})),{text:accountMessage('cancel','Cancel'),style:'cancel'}]))}
    </View>
    <View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:6,flexGrow:1,justifyContent:'center'}}>
      {button(accountMessage('uiPreviousPage','Previous page'),()=>state.go(state.page-1),state.page<=1,'chevron-back')}
      <Text style={{color:colors.muted}}>{accountMessage('uiPage',"Page")}</Text>
      <TextInput value={draft??String(state.page)} onChangeText={setDraft} accessibilityLabel={accountMessage('uiPageNumber',"Page number")}
        selectTextOnFocus maxLength={9} inputMode="numeric" returnKeyType="go" onBlur={commit}
        onSubmitEditing={commit} style={{minHeight:44,minWidth:44,textAlign:'center',paddingHorizontal:8,
          fontSize:16,color:colors.ink,borderColor:colors.line,borderWidth:1,borderRadius:9}}/>
      <Text style={{color:colors.muted}}>/ {state.pages}</Text>
      {button(accountMessage('uiNextPage','Next page'),()=>state.go(state.page+1),state.page>=state.pages,'chevron-forward')}
    </View>
  </View>;
}
