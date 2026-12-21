import OfficeCopyEditor from './OfficeCopyEditor';
import type {CopyOptions} from './office-copy';
import SlideDeck from './SlideDeck';
import LibraryModel from './LibraryModel';
import {Image,Pressable,ScrollView,Text,View} from 'react-native';
import type {DashboardTheme} from './native-surfaces';
import {useLibraryDocument} from './library-document';
import {useState} from 'react';
import {accountMessage} from './account-locale';

export default function LibraryDocument({path,request,colors,copy}:{
  copy?:CopyOptions;
  path:string;
  request:Parameters<typeof useLibraryDocument>[1];
  colors:Pick<DashboardTheme,'ink'|'muted'|'accent'|'panel'|'line'|'danger'>;
}){
  const {page,setPage,result,error,loading,thumbnails,showFrom}=useLibraryDocument(path,request);
  const [editing,toggle]=useState(false);
  const [formulas,setFormulas]=useState(false);
  const [showNotes,setShowNotes]=useState(false);
  function button(label:string,destination:number,disabled:boolean){
    return <Pressable key={destination} accessibilityRole="button" disabled={disabled||loading} onPress={()=>setPage(destination)}>
      <Text style={{padding:8,color:disabled||loading?colors.muted:colors.accent}}>{label}</Text>
    </Pressable>;
  }
  return <View style={{gap:10}}>
    {!!error&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{error}</Text>}
    {!result&&loading&&<Text accessibilityLiveRegion="polite" style={{color:colors.muted}}>{accountMessage('ldLoading','Loading preview…')}</Text>}
    {result&&copy&&<OfficeCopyEditor options={copy} colors={colors}
      request={(query,signal)=>request(path+'?'+query,undefined,'GET',signal)}
      initial={result} editing={editing} toggle={toggle}/>}
    {result&&'triangles' in result&&<LibraryModel model={result} ink={colors.ink} accent={colors.accent}/>}
    {(!editing||!copy)&&result&&'rows' in result&&<>
      <ScrollView horizontal>{result.sheets.map((sheet,index)=>button(sheet,index,index===page))}</ScrollView>
      {result.formulas&&<Pressable accessibilityRole="button" onPress={()=>setFormulas(!formulas)}>
        <Text style={{color:colors.accent}}>{formulas?accountMessage('ldShowValues','Show values'):accountMessage('ldShowFormulas','Show formulas')}</Text>
      </Pressable>}
      {result.truncated&&<Text style={{color:colors.muted}}>{accountMessage('ldTruncated','Showing the first 200 rows and 40 columns.')}</Text>}
      <ScrollView style={{maxHeight:430}}><ScrollView horizontal>
        <View>{result.rows.map((row,index)=><View key={index} style={{flexDirection:'row'}}>
          <Text style={{width:36,padding:5,color:colors.muted,borderBottomWidth:1,borderColor:colors.line}}>{index+1}</Text>
          {row.map((cell,column)=><Text key={column} numberOfLines={3} style={{
            width:112,padding:5,color:colors.ink,borderBottomWidth:1,borderRightWidth:1,borderColor:colors.line
          }}>{formulas?result.formulas?.[`${index},${column}`]??cell:cell}</Text>)}
        </View>)}</View>
      </ScrollView></ScrollView>
    </>}
    {(!editing||!copy)&&result&&'paragraphs' in result&&<>
      <SlideDeck slide={result} neighbors={thumbnails} go={setPage} showFrom={showFrom} failed={!!error}/>
      {!!result.speakerNotes?.length&&<>
        <Pressable accessibilityRole="button" accessibilityState={{expanded:showNotes}} onPress={()=>setShowNotes(!showNotes)}>
          <Text style={{color:colors.accent}}>{showNotes?accountMessage('ldHideNotes','Hide speaker notes'):accountMessage('ldNotes','Speaker notes')}</Text>
        </Pressable>
        {showNotes&&result.speakerNotes.map((text,index)=><Text key={index} style={{color:colors.ink}}>{text}</Text>)}
      </>}
    </>}
  </View>;
}
