// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useRef,useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {accountMessage as t} from './account-locale';
import {listDrafts,watchDrafts,saveLocalDraft,discardLocalDraft,syncMailboxDrafts,type DraftContent,type PendingDraft} from './pending-mail';
import type {Store} from './pending-uploads';

type Request=(path:string,data?:object)=>Promise<any>;
type Setup={owner?:string;store?:Store;request:Request;offline:boolean;focused?:boolean;refresh:()=>void};
export function useLocalMailDrafts({owner,store,request,offline,focused=true,refresh}:Setup){
  const [snapshot,show]=useState<{store:Store;rows:PendingDraft[];error?:boolean}>();
  const [selected,select]=useState('');
  const [changed,setChanged]=useState(false);
  const latest=useRef(refresh);
  latest.current=refresh;
  useEffect(()=>{
    // The native inbox stays mounted behind a message. A local reply saved
    // there is not a server sync event, so read the journal on return.
    if(!focused||!owner||!store)return;
    let live=true;
    async function read(owner:string,store:Store){
      try{
        const rows=await listDrafts(owner,store);
        if(live)show({store,rows});
      }catch{if(live)show({store,rows:[],error:true});}
    }
    void read(owner,store);
    const stop=watchDrafts(owner,()=>{void read(owner,store);latest.current();});
    return ()=>{live=false;stop();};
  },[focused,store,owner]);
  const active=snapshot?.store===store?snapshot:undefined;
  const rows=active?.rows??[];
  const enabled=!!owner&&!!store&&!active?.error;
  const local=offline||!!selected;
  function open(id=''){select(id);setChanged(false);}
  async function save(fields:DraftContent){
    if(!owner||!store)throw Error(t('draftLocalError','Could not save this draft on this device.'));
    try{
      const data=await saveLocalDraft(owner,store,changed?{...fields,id:undefined}:fields,changed?undefined:selected);
      show({store,rows:data});
      if(!offline)void syncMailboxDrafts(owner,store,request).catch(()=>{});
      open();
    }catch(error){
      if(error instanceof Error&&error.message==='Draft changed.'){
        setChanged(true);
        throw Error(t('draftNewCopy','The earlier draft changed. Save these edits as a separate copy.'));
      }
      throw Error(t('draftLocalError','Could not save this draft on this device.'));
    }
  }
  async function remove(id:string){
    if(!owner||!store)return;
    const next=await discardLocalDraft(owner,store,id);
    show({store,rows:next});
  }
  return {rows,enabled,changed,local,open,save,remove,error:active?.error};
}
type Props={
  colors:{ink:string;muted:string;line:string};
  drafts:ReturnType<typeof useLocalMailDrafts>;busy:boolean;
  edit:(draft:PendingDraft['mutation'])=>void;remove:(id:string)=>void;
};
export function LocalMailDrafts({colors:{ink,muted,line},drafts,busy,edit,remove}:Props){
  const [reading,read]=useState('');
  if(drafts.error)return <Text accessibilityRole="alert" style={{color:ink}}>{t('draftReadError','Local drafts are unavailable. Try reopening Mail.')}</Text>;
  if(!drafts.rows.length)return null;
  return <View style={{gap:4,paddingVertical:8}}>
    <Text accessibilityRole="header" style={{color:ink,fontWeight:'700',fontSize:16}}>{t('draftLocalTitle','Drafts on this device')}</Text>
    {drafts.rows.map(({mutation,conflict,sent})=>{
      const id=mutation.operation,pending=!!sent&&!conflict,title=mutation.subject.trim()||t('noSubject','(No subject)');
      return <View key={id}><View style={{flexDirection:'row',alignItems:'center',borderBottomWidth:1,borderColor:line,gap:6}}>
        <Pressable accessibilityRole="button" disabled={busy} accessibilityState={pending?{expanded:reading===id}:undefined}
          onPress={()=>pending?read(reading===id?'':id):edit(mutation)}
          style={({pressed})=>({flex:1,minHeight:52,flexDirection:'row',alignItems:'center',gap:12,paddingVertical:8,opacity:pressed?0.65:1})}>
          <Ionicons name={conflict?'alert-circle-outline':'cloud-offline-outline'} size={22} color={ink}/>
          <View style={{flex:1,gap:3}}>
            <Text numberOfLines={1} style={{color:ink,fontWeight:'600',fontSize:16}}>{title}</Text>
            <Text style={{color:muted}}>{conflict?t('draftReview','Couldn’t sync. Edit to save a new copy.'):
              pending?t('draftWaiting','Waiting for the mailbox to confirm.'):t('draftLocalHint','Saved here. Syncs as a draft when online.')}</Text>
          </View>
          <Ionicons name={pending&&reading===id?'chevron-down':'chevron-forward'} size={16} color={muted}/>
        </Pressable>
        {!pending&&<Pressable disabled={busy} accessibilityRole="button"
          accessibilityLabel={t('draftDiscard','Discard local draft')+' · '+title} onPress={()=>remove(id)}
          style={({pressed})=>({minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center',opacity:pressed?0.6:1})}>
          <Ionicons name="trash-outline" size={19} color={muted}/>
        </Pressable>}
      </View>
      {pending&&reading===id&&<View style={{gap:6,padding:12}}>
        {!!mutation.to&&<Text selectable style={{color:muted}}>{mutation.to}</Text>}
        <Text selectable style={{color:ink}}>{mutation.text}</Text>
        {!!mutation.attachment&&<Text style={{color:muted}}>{mutation.attachment.name}</Text>}
      </View>}
      </View>;
    })}
  </View>;
}
