// SPDX-License-Identifier: AGPL-3.0-only
import {Ionicons} from '@expo/vector-icons';
import {useCallback,useRef,useState} from 'react';
import {ActivityIndicator,FlatList,Modal,Platform,Pressable,Text,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useReducedMotion} from 'react-native-reanimated';
import {accountMessage as t} from './account-locale';
import {useDavContactLink} from './dav-contact-link';
import type {ContactChoice} from './contact-picker';
import {DirectorySearch} from './DirectoryToolbar';
import {nativeRequest} from './native-account';
import type {DashboardTheme} from './native-surfaces';
import NativeActionButton from './NativeActionButton';

type Props={friend:string;username:string;token:string;colors:DashboardTheme};

export default function DavContactLink(props:Props){
  const [open,show]=useState(false);
  return <>
    <NativeActionButton label={t('clLink','Link to X-Center contact')} colors={props.colors}
      icon="people-outline" onPress={()=>show(true)} style={{alignSelf:'center',flexShrink:1}}/>
    {open&&<ContactSheet key={props.friend} {...props} close={()=>show(false)}/>}
  </>;
}

function ContactSheet({friend,username,token,colors,close}:Props&{close:()=>void}){
  const reduced=useReducedMotion();
  const request=useCallback((path:string,data?:object,method?:string)=>nativeRequest(path,token,data,method),[token]);
  const link=useDavContactLink(friend,request);
  const list=useRef<FlatList<ContactChoice>>(null);
  const {muted,ink,panel,accent,line}=colors;
  return <Modal visible presentationStyle="pageSheet" animationType={reduced?'none':'slide'} onRequestClose={close}>
    <SafeAreaView edges={Platform.OS==='ios'?['left','right','bottom']:undefined}
      style={{flex:1,backgroundColor:panel}} accessibilityViewIsModal>
      <View style={{gap:10,paddingHorizontal:18,paddingVertical:14,borderBottomWidth:1,borderColor:line}}>
        <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
          <View style={{flex:1,gap:3}}>
            <Text accessibilityRole="header" style={{fontWeight:'700',fontSize:18,color:ink}}>{t('clLink','Link to X-Center contact')}</Text>
            <Text style={{color:muted}}>@{username}</Text>
          </View>
          <NativeActionButton iconOnly label={t('clClose','Close contacts')} colors={colors} icon="close" onPress={close} style={{borderRadius:22,backgroundColor:colors.soft}}/>
        </View>
        {link.searchable&&<DirectorySearch query={link.query} colors={colors} change={query=>{
          link.search(query);
          list.current?.scrollToOffset({offset:0,animated:false});
        }} pending={link.busy}/>}
      </View>
      <FlatList ref={list} data={link.error?[]:link.matches} keyExtractor={contact=>contact.name}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets
        contentContainerStyle={{paddingHorizontal:18,paddingBottom:24}} windowSize={5}
        ListHeaderComponent={<View style={{gap:10,paddingVertical:14}}>
          <Text style={{color:muted,lineHeight:20}}>{t('clExplain','Privately associate this friend with a contact in your X-Center address book. Your friend won’t see your contact details.')}</Text>
          {!!link.bookNote&&<Text style={{color:muted}}>{link.bookNote}</Text>}
          {link.info?.link&&<View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}>
            <Text accessibilityLiveRegion="polite" style={{color:ink,fontWeight:'600'}}>{t('clLinked','Contact linked')}</Text>
            <NativeActionButton label={t('clUnlink','Unlink contact')} icon="unlink-outline" colors={colors} disabled={link.busy} onPress={()=>void link.unlink()}/>
          </View>}
          {link.truncated&&<Text style={{color:muted}}>{t('clTruncated','Showing up to 500 contact choices.')}</Text>}
          {link.busy&&<ActivityIndicator color={accent} accessibilityLabel={t('clLoading','Loading contacts…')}/>}
          {!!link.error&&<>
            <Text accessibilityRole="alert" style={{color:colors.danger}}>{link.error}</Text>
            <NativeActionButton label={t('dirRetry','Try again')} icon="refresh-outline" colors={colors} onPress={()=>void link.retry()}/>
          </>}
        </View>}
        ListEmptyComponent={link.busy||link.error?undefined:<Text style={{color:muted}}>{link.query?t('uiNoResults','No results.'):t('clEmpty','No contacts available. Sync a contact through Internet Accounts first.')}</Text>}
        renderItem={({item})=>{
          const selected=link.selected(item),disabled=link.busy||item.ambiguous;
          return <Pressable accessibilityRole="button" disabled={disabled} accessibilityState={{selected,disabled}}
            onPress={()=>void link.link(item)} style={({pressed})=>({flexDirection:'row',alignItems:'center',
              gap:10,minHeight:52,borderTopWidth:1,borderColor:line,paddingVertical:10,opacity:pressed?.6:1})}>
            <Text style={{flex:1,color:item.ambiguous?muted:selected?accent:ink,fontWeight:selected?'700':'500',fontSize:16}}>
              {item.label}{item.ambiguous?' · '+t('clDuplicate','Duplicate identifier'):''}
            </Text>
            {selected&&<Ionicons name="checkmark-circle" size={22} color={accent} accessible={false}/>}
          </Pressable>;
        }}/>
    </SafeAreaView>
  </Modal>;
}
