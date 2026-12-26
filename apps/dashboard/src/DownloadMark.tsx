// SPDX-License-Identifier: AGPL-3.0-only
import {accountMessage,formatAccountMessage} from './account-locale';
import {View} from 'react-native';
type Props={saved:boolean;color:string;overlay?:boolean;progress?:{received:number;size:number}};
export default function DownloadMark({saved,color,progress,overlay}:Props){
  if(!saved&&!progress)return null;
  const fraction=progress?Math.min(1,progress.received/Math.max(1,progress.size)):1;
  const weight=progress?1.5:2.6;
  const stroke={backgroundColor:color,borderRadius:2,position:'absolute'} as const;
  return <View accessible accessibilityLabel={progress?formatAccountMessage('fiDownloading',{percent:Math.floor(fraction*100)}):accountMessage('fiDownloaded',"Downloaded")}
    pointerEvents="none" style={[{width:24,height:24,alignItems:'center',justifyContent:'center',flexShrink:0},
    overlay&&{position:'absolute',right:5,bottom:5,borderRadius:12,backgroundColor:'#0009'}]}>
    {progress&&Array.from({length:48},(_,i)=><View key={i} style={{width:2,height:24,position:'absolute',transform:[{rotate:i*7.5+'deg'}]}}>
      <View style={{width:2,height:2,borderRadius:1,backgroundColor:color,opacity:i<48*fraction?1:0.2}}/>
    </View>)}
    <View style={{width:16,height:16,alignItems:'center'}}>
      <View style={{...stroke,width:weight,height:10,top:0}}/>
      <View style={{width:8,height:8,top:3,transform:[{rotate:'45deg'}],borderRightWidth:weight,borderBottomWidth:weight,borderColor:color}}/>
      <View style={{...stroke,width:14,height:weight,bottom:0}}/>
    </View>
  </View>;
}
