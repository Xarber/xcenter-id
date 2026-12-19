import VectorSurface from './VectorSurface';
import PackageCard from './PackageCard';
// SPDX-License-Identifier: AGPL-3.0-only
import {useCallback} from 'react';
import {Image,ScrollView,Text,View} from 'react-native';
import LibraryDocument from './LibraryDocument';
import type {SavedPreview} from './saved-preview';
import type {DashboardTheme} from './native-surfaces';

export default function SavedPreviewView({preview,colors,name}:{
  preview:SavedPreview;name:string;colors:Pick<DashboardTheme,'ink'|'muted'|'accent'|'panel'|'line'|'danger'>;
}){
  const request=useCallback(async(path:string)=>{
    const match=/[&?]page=(\d+)$/.exec(path);
    const page=match&&preview.type==='document'?preview.pages[Number(match[1])]:null;
    if(!page)throw new Error('Page unavailable offline.');
    return page;
  },[preview]);
  if(preview.type==='document')return <ScrollView><LibraryDocument path="saved" request={request} colors={colors}/></ScrollView>;
  if(preview.type==='vector')return <VectorSurface name={name} data={preview.image} accent={colors.accent}/>;
  if(preview.type==='apps')return <ScrollView><PackageCard name={name} info={preview.info} {...colors}/></ScrollView>;
  const rows=preview.entries.map(entry=>[entry.name,entry.directory?'—':entry.size.toLocaleString()+' B']);
  return <ScrollView>{rows.map(([label,value],i)=><View key={i} style={{flexDirection:'row',gap:12,
    paddingVertical:12,borderBottomWidth:1,borderColor:colors.line}}>
    <Text selectable style={{color:colors.ink,flex:1}}>{label}</Text>
    <Text selectable style={{color:colors.muted,maxWidth:'60%'}}>{value}</Text>
  </View>)}</ScrollView>;
}
