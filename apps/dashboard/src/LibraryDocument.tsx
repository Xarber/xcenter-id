import LibraryModel from './LibraryModel';
import {Image,Pressable,ScrollView,Text,View} from 'react-native';
import type {DashboardTheme} from './native-surfaces';
import {useLibraryDocument} from './library-document';
import {useState} from 'react';
import {accountMessage} from './account-locale';

export default function LibraryDocument({path,request,colors}:{
  path:string;
  request:Parameters<typeof useLibraryDocument>[1];
  colors:Pick<DashboardTheme,'ink'|'muted'|'accent'|'panel'|'line'|'danger'>;
}){
  const {page,setPage,result,error,loading,thumbnails}=useLibraryDocument(path,request);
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
    {result&&'triangles' in result&&<LibraryModel model={result} ink={colors.ink} accent={colors.accent}/>}
    {result&&'rows' in result&&<>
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
    {result&&'paragraphs' in result&&<>
      <View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap'}}>
        {button(accountMessage('ldPrevSlide','Previous slide'),page-1,page<1)}
        <Text accessibilityLiveRegion="polite" style={{color:colors.ink}}>{accountMessage('ldSlideOf','Slide {current} of {total}').replace('{current}',String(result.slide+1)).replace('{total}',String(result.count))}</Text>
        {button(accountMessage('ldNextSlide','Next slide'),page+1,page+1>=result.count)}
      </View>
      {thumbnails.length>1&&<ScrollView horizontal accessibilityLabel={accountMessage('ldThumbnails','Slide thumbnails')}>
        {thumbnails.map(item=><Pressable key={item.slide} accessibilityRole="button"
          accessibilityLabel={accountMessage('ldSlide','Slide {number}').replace('{number}',String(item.slide+1))} accessibilityState={{selected:item.slide===result.slide}}
          disabled={loading} onPress={()=>setPage(item.slide)} style={{width:116,padding:5}}>
          <View importantForAccessibility="no-hide-descendants" style={{aspectRatio:item.aspect,overflow:'hidden',backgroundColor:'#fff'}}>
            {item.rectangles.length?item.rectangles.map((rect,index)=><View key={index} style={{position:'absolute',overflow:'hidden',
              left:`${rect.x*100}%`,top:`${rect.y*100}%`,width:`${rect.w*100}%`,height:`${rect.h*100}%`}}>
              {rect.preview?<Image source={{uri:'data:image/png;base64,'+rect.preview}} style={{width:'100%',height:'100%'}} resizeMode="contain"/>:
                <Text style={{fontSize:7,color:rect.ink??'#223044'}}>{rect.text}</Text>}
            </View>):<Text style={{fontSize:7,color:'#223044'}}>{item.paragraphs[0]}</Text>}
          </View>
          <Text style={{textAlign:'center',color:item.slide===result.slide?colors.accent:colors.ink}}>{item.slide+1}</Text>
        </Pressable>)}
      </ScrollView>}
      {!!result.rectangles.length&&<View accessibilityLabel={accountMessage('ldLayout','Slide layout preview')} style={{
        aspectRatio:result.aspect,overflow:'hidden',backgroundColor:'#fff',borderWidth:1,borderColor:colors.line
      }}>{result.rectangles.map((rect,index)=><View key={index} style={{
        position:'absolute',overflow:'hidden',backgroundColor:rect.fill,left:`${rect.x*100}%`,top:`${rect.y*100}%`,
        width:`${rect.w*100}%`,height:`${rect.h*100}%`
      }}>
        {rect.preview?<Image source={{uri:'data:image/png;base64,'+rect.preview}} style={{width:'100%',height:'100%'}} resizeMode="contain"/>:
          <Text style={{color:rect.ink??'#223044'}}>{rect.text}</Text>}
      </View>)}</View>}
      <View accessibilityLabel={accountMessage('ldText','Slide text')} style={{gap:10,padding:16,minHeight:180,backgroundColor:colors.panel}}>
        {result.paragraphs.length?result.paragraphs.map((text,index)=><Text key={index} style={{color:colors.ink}}>{text}</Text>):
          <Text style={{color:colors.muted}}>{accountMessage('ldNoText','This slide has no text to preview.')}</Text>}
      </View>
      {!!result.speakerNotes?.length&&<>
        <Pressable accessibilityRole="button" accessibilityState={{expanded:showNotes}} onPress={()=>setShowNotes(!showNotes)}>
          <Text style={{color:colors.accent}}>{showNotes?accountMessage('ldHideNotes','Hide speaker notes'):accountMessage('ldNotes','Speaker notes')}</Text>
        </Pressable>
        {showNotes&&result.speakerNotes.map((text,index)=><Text key={index} style={{color:colors.ink}}>{text}</Text>)}
      </>}
    </>}
  </View>;
}
