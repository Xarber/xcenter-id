// SPDX-License-Identifier: AGPL-3.0-only
import {type ComponentProps} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {accountMessage} from './account-locale';
import {type fileActions} from './file-toolbar';
import {type DashboardTheme} from './native-surfaces';

type ToolbarProps={
  colors:DashboardTheme; offline:boolean; busy:boolean; reading:boolean;
  actions:ReturnType<typeof fileActions>;
  uploadLabel:string; upload:()=>void;
  path?:()=>void; settings?:()=>void; archive?:()=>void;
  photos?:{count:number;favorites:boolean;filter:()=>void};
  selection:number|null; select:()=>void; selectAll:()=>void; cancel:()=>void;
  move:()=>void; share:()=>void; download:()=>void; remove:()=>void;
  keep?:()=>void; cancelDownload?:()=>void;
};

export default function NativeFileToolbar({colors,offline,busy,reading,actions,
  uploadLabel,upload,path,settings,archive,photos,selection,select,selectAll,
  cancel,move,share,download,remove,keep,cancelDownload}:ToolbarProps){
  function tool(label:string,icon:ComponentProps<typeof Ionicons>['name'],press:()=>void,
    {enabled=true,active=false,danger=false,caption=false}={}){
    const disabled=busy||!enabled;
    const color=danger?colors.danger:colors.accent;
    return <Pressable accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{disabled,...(active?{selected:true}:{})}}
      onPress={press} disabled={disabled}
      style={({pressed})=>[s.button,caption&&s.caption,{
        backgroundColor:active||pressed||caption?colors.soft:'transparent',
        opacity:disabled?.45:pressed?.7:1,
      }]}>
      <Ionicons accessible={false} name={icon} size={caption?17:22} color={color}/>
      {caption&&<Text style={[s.action,{color}]}>{label}</Text>}
    </Pressable>;
  }
  if(!offline&&selection!==null){
    const count=(selection===1?accountMessage('fiSelectedOne','{count} selected'):accountMessage('fiSelectedOther','{count} selected'))
      .replace('{count}',String(selection));
    return <View style={s.group}>
      <View style={s.line}>
        {tool(actions.all?accountMessage('fiDeselectAll','Deselect All'):accountMessage('fiSelectAll','Select All'),
          actions.all?'square-outline':'checkbox-outline',selectAll,{caption:true,enabled:actions.canSelect})}
        {tool(accountMessage('cancel','Cancel'),'close',cancel,{caption:true})}
      </View>
      <View style={[s.line,s.commands,{borderColor:colors.line}]}>
        <Text accessibilityLiveRegion="polite" style={[s.detail,{color:colors.muted}]}>{count}</Text>
        <View style={s.tools}>
          {tool(accountMessage('lvMove','Move'),'folder-open-outline',move,{enabled:actions.move})}
          {tool(accountMessage('lvShare','Share'),'person-add-outline',share,{enabled:actions.share})}
          {keep&&tool(accountMessage('lvKeepDownloaded','Keep downloaded'),'cloud-download-outline',keep,
            {enabled:actions.keep&&!cancelDownload})}
          {tool(accountMessage('lvDownload','Download'),'download-outline',download,{enabled:actions.download})}
          {tool(accountMessage('naDelete','Delete'),'trash-outline',remove,{enabled:actions.delete,danger:true})}
        </View>
      </View>
    </View>;
  }
  const total=photos&&(photos.count===1?accountMessage('fiPhotosOne','{count} photo'):accountMessage('fiPhotosOther','{count} photos'))
    .replace('{count}',String(photos.count));
  return <View style={s.group}>
    <View style={s.line}>
      {actions.canSelect&&tool(accountMessage('fiSelect','Select'),'checkmark-circle-outline',select,{caption:true})}
      {reading&&<ActivityIndicator size="small" accessibilityLabel={accountMessage('refreshing','Refreshing…')} color={colors.accent}/>}
      <View style={s.tools}>
        {path&&tool(accountMessage('fiPath','Folder path'),'folder-open-outline',path)}
        {photos&&tool(photos.favorites?accountMessage('fiAllPhotos','All photos'):accountMessage('lvFavoritesOnly','Favorites only'),
          photos.favorites?'star':'star-outline',photos.filter,{active:photos.favorites})}
        {!offline&&settings&&tool(accountMessage('fiFolderSettings','Folder settings'),'settings-outline',settings)}
        {!offline&&archive&&tool(accountMessage('fiDownloadArchive','Download library archive'),'archive-outline',archive)}
        {actions.upload&&tool(uploadLabel,photos?'images-outline':'cloud-upload-outline',upload)}
      </View>
    </View>
    {photos&&<Text style={[s.detail,{color:colors.muted}]}>
      {photos.favorites?accountMessage('lvFavoritesOnly','Favorites only'):accountMessage('libPhotos','Photo library')} · {total}
    </Text>}
    {cancelDownload&&tool(accountMessage('fiCancelDownload','Cancel download'),'close-circle-outline',cancelDownload,{caption:true})}
  </View>;
}

const s=StyleSheet.create({
  group:{gap:6,paddingBottom:6},
  line:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:6},
  tools:{flexDirection:'row',flexWrap:'wrap',justifyContent:'flex-end',maxWidth:'100%',marginLeft:'auto'},
  commands:{borderTopWidth:StyleSheet.hairlineWidth,paddingTop:4},
  button:{minWidth:44,minHeight:44,maxWidth:'100%',alignItems:'center',justifyContent:'center',borderRadius:13,flexDirection:'row',gap:5},
  caption:{paddingHorizontal:11,paddingVertical:6,alignSelf:'flex-start'},
  action:{fontSize:15,fontWeight:'600',flexShrink:1},
  detail:{fontSize:14,fontWeight:'500',fontVariant:['tabular-nums']},
});
