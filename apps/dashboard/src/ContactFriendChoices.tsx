// SPDX-License-Identifier: AGPL-3.0-only
import {Pressable,Text,View} from 'react-native';
import type {Friend} from './contact-association';
import {accountMessage as t} from './account-locale';
import {DirectorySearch,type DirectoryPalette} from './DirectoryToolbar';
import {useFriendList} from './use-friend-list';
import ListPages from './ListPages';

export default function ContactFriendChoices({friends,taken,colors,busy,pick,cancel}:{
  friends:Friend[];taken:Set<string>;colors:DirectoryPalette;busy:boolean;pick:(friend:Friend)=>void;cancel:()=>void;
}){
  const {query,change,pages,visible,searchable}=useFriendList(friends);
  return <View style={{gap:8}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:12,flexWrap:'wrap'}}>
      <Text style={{flex:1,minWidth:132,color:colors.muted}}>{friends.length?t('dirPickFriend','Choose the friend this contact belongs to.'):t('dirNoFriends','No friends yet')}</Text>
      <Pressable accessibilityRole="button" disabled={busy} onPress={cancel} style={({pressed})=>({minHeight:44,justifyContent:'center',opacity:pressed?.6:1})}>
        <Text style={{color:colors.accent,fontWeight:'600'}}>{t('cancel','Cancel')}</Text>
      </Pressable>
    </View>
    {searchable&&<DirectorySearch colors={colors} query={query} change={change} pending={false}/>}
    <ListPages state={pages} label={t('friends','Friends')} colors={colors}/>
    {!!query&&!visible.length&&<Text accessibilityLiveRegion="polite" style={{color:colors.muted}}>{t('uiNoResults','No results.')}</Text>}
    <View style={{borderRadius:12,overflow:'hidden',backgroundColor:colors.soft}}>
      {visible.map((friend,i)=>
        <Pressable key={friend.id} accessibilityRole="button" disabled={busy} accessibilityState={{disabled:busy}}
          onPress={()=>pick(friend)} style={({pressed})=>({paddingHorizontal:14,paddingVertical:10,minHeight:48,
            justifyContent:'center',borderTopWidth:i?1:0,borderColor:colors.line,opacity:pressed?.6:1})}>
          <Text style={{fontWeight:'500',fontSize:16,color:taken.has(friend.id)?colors.muted:colors.accent}}>
            @{friend.username}{taken.has(friend.id)?' · '+t('dirTaken','linked elsewhere'):''}
          </Text>
        </Pressable>)}
    </View>
  </View>;
}
