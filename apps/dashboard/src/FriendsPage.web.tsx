import {previewDashboardReads,webOffline} from './web-account';
import DavContactLink from './DavContactLink.web';
import Skeleton from './Skeleton.web';
import CopyButton from './CopyButton.web';
import TrustBadges from './TrustBadges.web';
import { accountMessage,localizedProblem } from './account-locale';
import { useEffect, useRef, useState } from 'react';
import { Download, Search, Link2, Trash2, UserRound, ArrowDownLeft, ArrowUpRight, KeyRound, Send } from 'lucide-react';
import { api } from './web-account';
import {useFriendList} from './use-friend-list';
import ListPages from './ListPages.web';
import {useListPage} from './list-page';
import {friendView,readFriendDirectory,placeLabel,type ShareablePlace} from './friends-model';

const emptyFriendView=friendView();
export default function FriendsPage() {
  const [directory,showDirectory]=useState<ReturnType<typeof friendView>>();
  const {friends,incoming,outgoing,requests,records}=directory??emptyFriendView;
  const ready=!!directory,offline=webOffline();
  const friendList=useFriendList(friends);
  const incomingPage=useListPage(incoming.length),outgoingPage=useListPage(outgoing.length);
  const [code,setCode]=useState(()=>new URLSearchParams(location.hash.slice(1)).get('invite')??'');
  const [invite,setInvite]=useState('');
  const [mode,setMode]=useState<'create'|'accept'|null>(()=>new URLSearchParams(location.hash.slice(1)).has('invite')?'accept':null);
  const [username,setUsername]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(mode&&!dialog.current?.open)dialog.current?.showModal();},[mode]);
  function closeInvite(){setMode(null);if(location.hash.startsWith('#invite='))history.replaceState(null,'',location.pathname);}

  const [confirm,setConfirm]=useState('');
  const [status,setStatus]=useState('');
  const [places,setPlaces]=useState<ShareablePlace[]>([]);
  const [publisher,setPublisher]=useState('');
  const [cursor,setCursor]=useState<string|null>(null);
  const [selection,setSelection]=useState('');
  const [busy,setBusy]=useState(false);

  async function load() {
    showDirectory(await readFriendDirectory(api));
  }
  async function action(task:()=>Promise<void>) {
    setBusy(true);setStatus('');
    try { await task(); }
    catch (error) { setStatus(error instanceof Error?localizedProblem(error.message):accountMessage('frActionFailed','This action could not be completed.')); }
    finally { setBusy(false); }
  }
  useEffect(()=>{
    const cancel=previewDashboardReads(['friends','files/shared','friends/records'],([people,shares,index])=>{
      const cached=friendView(people,shares,index);
      if(!cached.incomplete)showDirectory(cached);
    });
    void action(load).finally(cancel);
    return cancel;
  },[]);
  return <div className="xc-stack"><section className="xc-card xc-pad xc-stack">
    <h2>{accountMessage('friends','Friends')}</h2>
    {!offline&&<>
    <p>{accountMessage('frInviteHelp','Create a one-time code and share it privately. It expires after 15 minutes.')}</p>
    <div className="xc-actions">
    <button className="xc-button xc-secondary" disabled={busy||offline} onClick={()=>{setMode('create');setInvite('');void action(async()=>setInvite((await api('friends/invite',{})).code));}}>
      <Link2 size={17}/> {accountMessage('frCreateInvite','Create invitation')}
    </button>
    <button className="xc-button xc-secondary" disabled={busy||offline} onClick={()=>setMode('accept')}><KeyRound size={17}/> {accountMessage('frEnterCode','Enter invitation code')}</button>
    </div>
    <form className="xc-inline-form" onSubmit={event=>{event.preventDefault();void action(async()=>{await api('friends/request',{username});setUsername('');setStatus(accountMessage('frRequestSent','Request submitted.'));});}}>
      <label>{accountMessage('frUsername','Friend’s username')}<input value={username} onChange={event=>setUsername(event.target.value)} maxLength={24} required autoComplete="off"/></label>
      <button className="xc-button xc-primary" disabled={busy||offline||!username.trim()}><Send size={17}/> {accountMessage('frSendRequest','Send request')}</button>
    </form>
    </>}
    {!ready&&!status&&<Skeleton card={false} label={accountMessage('frLoading','Loading friends')}/>}
    {requests.map(item=><div className="xc-list-row" key={item.id}><span className="xc-identity-label"><strong>@{item.username}</strong><TrustBadges compact verified={item.verified} admin={item.admin}/></span><div className="xc-actions">{[true,false].map(accept=><button type="button" key={String(accept)} className="xc-button xc-secondary" onClick={()=>void action(async()=>{await api('friends/respond',{id:item.id,accept});await load();})}>{accept?accountMessage('frAccept','Accept'):accountMessage('frDecline','Decline')}</button>)}</div></div>)}
    {mode&&<dialog ref={dialog} className="xc-intro" onCancel={event=>{event.preventDefault();closeInvite();}} aria-labelledby="friend-invite-title">
    <h2 id="friend-invite-title">{mode==='create'?accountMessage('frShareInvite','Share an invitation'):accountMessage('frAcceptInvite','Accept an invitation')}</h2>
    {mode==='create'?(invite?<div className="xc-stack"><strong>{invite}</strong><div className="xc-actions"><CopyButton value={invite} label={accountMessage('frCopyCode','Copy invitation code')}/><CopyButton value={location.origin+'/friends#invite='+invite} label={accountMessage('frCopyLink','Copy invitation link')} link/></div></div>:<p>{accountMessage('frCreating','Creating invitation…')}</p>):
    <form className="xc-stack" onSubmit={event=>{event.preventDefault();void action(async()=>{
      await api('friends/accept',{code:code.trim()});setCode('');await load();closeInvite();
    });}}>
      <label>{accountMessage('frInviteFrom','Invitation from a friend')}<input value={code} maxLength={32} onChange={event=>setCode(event.target.value)}/></label>
      <button className="xc-button xc-primary xc-self-start" disabled={busy||![10,32].includes(code.trim().length)}>{accountMessage('frAcceptInvitation','Accept invitation')}</button>
    </form>}<button type="button" className="xc-button xc-secondary" onClick={closeInvite}>{accountMessage('closeViewer','Close')}</button>{status&&<p role="status">{status}</p>}</dialog>}
    {directory?.incomplete&&<div className="xc-actions" role="status">
      <span>{accountMessage('frUnavailable','Some lists couldn’t be loaded.')}</span>
      {!offline&&<button type="button" className="xc-button xc-secondary" disabled={busy||offline} onClick={()=>void action(load)}>{accountMessage('dirRetry','Try again')}</button>}
    </div>}
    {friendList.searchable&&<label className="xc-contact-search">
      <Search size={18} aria-hidden/>
      <input type="search" autoComplete="off" placeholder={accountMessage('fiSearchFriends','Search friends')}
        aria-label={accountMessage('fiSearchFriends','Search friends')} value={friendList.query}
        onChange={event=>{setConfirm('');friendList.change(event.target.value);}}/>
    </label>}
    <ListPages state={friendList.pages} label={accountMessage('friends','Friends')}/>
    {!!friendList.query&&!friendList.visible.length&&<p role="status">{accountMessage('uiNoResults','No results.')}</p>}
    {friendList.visible.map(friend=><div className="xc-list-row xc-friend-row" key={friend.id}>
      <div className="xc-row-head"><span className="xc-avatar">{friend.avatar?<img src={friend.avatar} alt=""/>:<UserRound size={20}/>}</span><span className="xc-identity-label"><strong>@{friend.username}</strong><TrustBadges compact verified={friend.verified} admin={friend.admin}/></span></div>
      {!offline&&<div className="xc-actions" style={{marginInlineStart:"auto",alignItems:"center"}}><DavContactLink friend={friend.id} username={friend.username}/>
      <button className="xc-button xc-secondary" disabled={busy||offline} onClick={()=>{
        if(confirm!==friend.id){setConfirm(friend.id);return;}
        void action(async()=>{await api('friends/'+friend.id,{},'DELETE');setConfirm('');await load();});
      }}>{confirm===friend.id?accountMessage('frConfirmRemove','Confirm removal and revoke sharing'):accountMessage('frRemove','Remove friend')}</button></div>}
    </div>)}
    </section><section className="xc-card xc-pad xc-stack"><h2 className="xc-row-head"><ArrowDownLeft size={20}/> {accountMessage('sharedWithYou','Shared with you')}</h2>
    {directory?.shared&&incoming.length===0&&<p>{accountMessage('frNoShared','No files have been shared with you.')}</p>}
    <ListPages state={incomingPage} label={accountMessage('sharedWithYou','Shared with you')}/>
    {incoming.slice(incomingPage.start,incomingPage.end).map(file=><div className="xc-list-row" key={file.id}>
      <span>{file.name} · @{file.from}</span>
      {!offline&&<a className="xc-button xc-secondary" href={'/account/files/shared/'+file.id} aria-label={accountMessage('frDownload','Download {name}').replace('{name}',file.name)}><Download size={17}/></a>}
    </div>)}
    </section><section className="xc-card xc-pad xc-stack"><h2 className="xc-row-head"><ArrowUpRight size={20}/> {accountMessage('frYouShared','Files you shared')}</h2>
    {directory?.shared&&outgoing.length===0&&<p>{accountMessage('frShareHint','Choose a file in Files to share with a friend.')}</p>}
    <ListPages state={outgoingPage} label={accountMessage('frYouShared','Files you shared')}/>
    {outgoing.slice(outgoingPage.start,outgoingPage.end).map(file=><div className="xc-list-row" key={file.id}>
      <span>{file.name} · @{file.to}</span>
      <button className="xc-button xc-secondary" disabled={busy||offline} onClick={()=>void action(async()=>{
        await api('files/shared/'+file.id,{},'DELETE');await load();
      })}><Trash2 size={17}/> {accountMessage('frRevoke','Revoke access')}</button>
    </div>)}
    </section>{records && (records.sources.length>0||records.incoming.length>0||records.outgoing.length>0) && <section className="xc-card xc-pad xc-stack">
      <h2>{accountMessage('sharedAppData','Shared app data')}</h2>
      {records.sources.length>0&&<label>{accountMessage('frApp','App')}<select value={publisher} disabled={busy||offline} onChange={event=>{
        const source=event.target.value;
        setPublisher(source);setSelection('');setPlaces([]);setCursor(null);
        if(source)void action(async()=>{
          const page=await api('friends/records?source='+encodeURIComponent(source));
          setPlaces(page.records);setCursor(page.nextCursor);
        });
      }}><option value="">{accountMessage('frChooseApp','Choose an app')}</option>{records.sources.map(app=><option key={app.id} value={app.id}>{app.name}</option>)}</select></label>}
      {places.map(place=><button type="button" key={place.id} className="xc-button xc-secondary xc-self-start"
        disabled={busy||offline} aria-pressed={selection===place.id} onClick={()=>setSelection(place.id)}>{placeLabel(place.value)}</button>)}
      {cursor&&<button type="button" disabled={busy||offline} className="xc-button xc-secondary xc-self-start" onClick={()=>void action(async()=>{
        const page=await api('friends/records?source='+encodeURIComponent(publisher)+'&cursor='+encodeURIComponent(cursor));
        setPlaces(previous=>[...previous,...page.records]);setCursor(page.nextCursor);
      })}>{accountMessage('frMorePlaces','Load more places')}</button>}
      {selection&&friends.map(friend=><button type="button" key={friend.id} disabled={busy||offline} className="xc-button xc-secondary xc-self-start" onClick={()=>void action(async()=>{
        await api('friends/records',{friend:friend.id,source:publisher,id:selection});setSelection('');await load();setStatus(accountMessage('frPlaceShared','Place shared.'));
      })}>{accountMessage('frSharePlace','Share this place with @{name}').replace('{name}',friend.username)}</button>)}
      {records.incoming.map(item=><p key={item.id}>{placeLabel(item.value)} · {accountMessage('frFromUser','From @{name}').replace('{name}',item.username)}</p>)}
      {records.outgoing.map(item=><div className="xc-list-row" key={item.id}>
        <span>{placeLabel(item.value)} · {accountMessage('frToUser','To @{name}').replace('{name}',item.username)}</span>
        <button type="button" className="xc-button xc-secondary" disabled={busy||offline} onClick={()=>void action(async()=>{
          await api('friends/records/'+item.id,{},'DELETE');await load();
        })}>{accountMessage('frRevoke','Revoke access')}</button>
      </div>)}
    </section>}
    {status&&<p role="status">{status}</p>}
  </div>;
}
