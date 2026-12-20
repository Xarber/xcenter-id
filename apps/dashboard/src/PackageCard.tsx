// SPDX-License-Identifier: AGPL-3.0-only
import {Image,View,Text} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {accountMessage as t} from './account-locale';
import type {ApplicationPackageInfo} from './media-library';
export default function PackageCard({info,name,ink,muted,line,accent}:{info:ApplicationPackageInfo;name:string;ink:string;muted:string;line:string;accent:string}){
 const rows=[
  ['desktop-outline',t('lvPlatform','Platform'),info.platform],
  ['cube-outline',t('lvPackageFormat','Package format'),info.format],
  ['git-branch-outline',t('lvVersion','Version'),info.version],
  ['hammer-outline','Build',info.build],
  ['hardware-chip-outline',t('lvArchitecture','Architecture'),info.architecture],
  ['finger-print-outline',t('lvBundleId','Bundle identifier'),info.identifier]
 ] as const;
 return <View style={{width:'100%',maxWidth:620,alignSelf:'center',padding:12}}>
  <View style={{flexDirection:'row',alignItems:'center',gap:15,marginBottom:16}}>
   <View style={{borderRadius:16,overflow:'hidden',width:68,height:68,alignItems:'center',justifyContent:'center',backgroundColor:'#879abd22'}}>
    {info.icon?<Image source={{uri:'data:image/png;base64,'+info.icon}} style={{width:68,height:68}} resizeMode="contain"/>:<Ionicons name="apps-outline" color={accent} size={32}/>}
   </View>
   <View style={{flex:1,gap:4}}><Text accessibilityRole="header" style={{color:ink,fontWeight:'700',fontSize:21}}>{info.title||name}</Text>
   {!!info.developer&&<Text style={{color:muted}}>{info.developer}</Text>}</View>
  </View>
  {!!info.description&&<Text style={{color:ink,lineHeight:21,marginBottom:16}}>{info.description}</Text>}
  {rows.map(([icon,label,value])=>value?<View key={icon} style={{flexDirection:'row',alignItems:'center',gap:9,paddingVertical:13,borderTopWidth:1,borderColor:line}}>
   <Ionicons name={icon} color={accent} size={18}/><Text style={{flex:1,color:muted}}>{label}</Text><Text selectable style={{flex:1.3,textAlign:'right',fontWeight:'600',color:ink}}>{value}</Text>
  </View>:null)}
 </View>;
}
