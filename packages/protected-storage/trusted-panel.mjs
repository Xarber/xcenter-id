// SPDX-License-Identifier: AGPL-3.0-only
// Only an independently trusted host may supply the identity and the transport.
// This module is deliberately outside the deployed dashboard and the public SDK.
import {beginEnrollment,openManager,pairDevice,recoverManager} from './manager.mjs';
import {protectedTransport} from './transport.mjs';
import {trustedView,action,codeField,displayCode,group,note,title,warning} from './trusted-view.mjs';

const compact=value=>value.replace(/\s/g,'').toLowerCase();
const same=(a,b)=>a.issuer===b.issuer&&a.account===b.account;
const usableKey=code=>typeof code==='string'&&/^[A-Za-z0-9_-]{43}$/.test(code);
async function deviceCode(issuer,account,vault,signer){
  const payload=JSON.stringify(['xid-device-identifier-v1',issuer,account,vault,signer]);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload));
  return [...new Uint8Array(digest,0,16)].map(byte=>byte.toString(16).padStart(2,'0')).join('').match(/.{4}/g).join(' ');
}
const formattedTime=value=>new Date(value).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});

export function mountTrustedPanel(root,{issuer,account,accountName,send,authorize,store}){
  if(window.top!==window||!window.isSecureContext||typeof issuer!=='string'||!issuer.startsWith('https://')||
    new URL(issuer).origin!==issuer||location.origin===issuer||!usableKey(account)||
    typeof send!=='function'||typeof authorize!=='function'||!store||typeof accountName!=='string'||!accountName.trim())
    throw Error('A separate trusted manager and a signed-in account are required.');
  const view=trustedView(root);
  let current,disposed=false;
  function end(){
    const prior=current;
    current=null;
    if(prior){
      clearTimeout(prior.timer);
      prior.abort.abort();
      prior.manager?.close();
      prior.pair?.close();
      prior.cancel?.();
    }
    view.clear();
  }
  function lock(message=''){
    end();
    if(disposed)return;
    view.show('Protected storage','lock',note(accountName),message&&warning(message),
      note('Confirm your identity to manage trusted devices and recovery.'),
      action('Continue','shield',start,'primary'));
  }
  const hide=()=>{if(document.hidden)lock();};
  const leave=()=>lock();
  const escape=e=>{if(e.key==='Escape'&&current)leave();};
  document.addEventListener('visibilitychange',hide);
  document.addEventListener('keydown',escape);
  window.addEventListener('pagehide',leave);
  async function start(){
    if(current||disposed||document.hidden)return;
    const run={abort:new AbortController()};
    current=run;
    const signal=run.abort.signal;
    const active=()=>{
      if(run!==current||signal.aborted||document.hidden||Date.now()>=run.until)throw Error('Locked');
    };
    const screen=(...parts)=>{active();view.show(...parts);};
    const busy=(heading='Checking access…')=>screen(heading,'shield',note(accountName),action('Lock','lock',leave,'secondary'));
    const ask=(draw,deadline)=>new Promise((resolve,reject)=>{
      active();
      let done=false,timeout;
      run.cancel=()=>{clearTimeout(timeout);reject(Error('Locked'));};
      const next=value=>{
        if(done||current!==run)return;
        done=true;
        // A sleeping or backgrounded process can be resumed before timer delivery.
        if(deadline&&Date.now()>=deadline)return lock('The request expired. Start a new one to try again.');
        try{busy();}catch{return lock('Confirm again to continue.');}
        clearTimeout(timeout);
        run.cancel=null;
        resolve(value);
      };
      const choose=(label,value,symbol,kind,detail)=>action(label,symbol,()=>next(value),kind,detail);
      const parts=draw(choose,next);
      screen(...parts,action('Lock','lock',leave,'secondary'));
      if(deadline)timeout=setTimeout(()=>{if(current===run)lock('The request expired. Start a new one to try again.');},Math.max(0,deadline-Date.now()));
    });
    const retry=async message=>ask(select=>['Check access','lock',warning(message),select('Check again',true,'rotate','primary')]);
    async function confirmRecovery(code){
      await ask(select=>['Save your recovery key','key',
        note('Keep this key in a safe place outside X-Center ID. It will only appear once.'),
        displayCode(code,true),warning('Without a trusted device or this key, your protected data cannot be recovered.'),
        select('I saved my key',true,'verify','primary')]);
      return ask((_,next)=>['Confirm your key','key',note('Enter the recovery key you saved.'),
        codeField('Recovery key',{secret:true,button:'Confirm key',submit:value=>{
          if(value!==code)return 'The keys do not match. Check your saved key and try again.';
          next(value);
        }})]);
    }
    async function join(remote,info){
      const signers=await remote.devices();
      const pins=new Map(await Promise.all(signers.map(async row=>[
        compact(await deviceCode(issuer,account,info.id,row.signer)),row.signer])));
      const signer=await ask((choose,next)=>['Connect a trusted device','device',
        note('On your trusted device, open Protected storage and choose Device code. Enter its code here.'),
        codeField('Trusted device code',{button:'Request approval',submit:value=>{
          const match=pins.get(compact(value));
          if(!match)return 'That code does not match a trusted device for this account.';
          next(match);
        }}),choose('Back',null,'back','secondary')]);
      if(!signer)return null;
      active();
      const pair=await pairDevice(remote,store,signer);
      if(run!==current){pair.close();return null;}
      run.pair=pair;
      let waiting=false;
      try{
        while(current===run){
          await ask(choose=>['Compare both devices','device',
            note('Open Requests on your trusted device. Approve only if both comparison codes match exactly.'),
            displayCode(pair.fingerprint),note('Expires at '+formattedTime(pair.expires)+'.'),
            waiting&&warning('No approval yet. Check the trusted device.'),
            choose('Check approval',true,'verify','primary')],pair.expires);
          try{return await pair.finish();}
          catch(error){if(error.status!==404)throw error;waiting=true;}
        }
      }finally{pair.close();run.pair=null;}
    }
    async function recovery(remote,resume){
      const code=await ask((choose,next)=>['Recover access','key',
        note('Use the recovery key you saved when you set up protected storage.'),
        codeField('Recovery key',{secret:true,button:'Check key',submit:value=>{
          if(!usableKey(value))return 'Check all 43 characters of your key.';
          next(value);
        }}),choose('Back',null,'back','secondary')]);
      if(!code)return null;
      const confirmReplacement=()=>ask(choose=>['Replace trusted devices?','shield',
        warning('Only this device will remain trusted. Other devices will lose access. Copies they already saved cannot be recalled.'),
        choose('Replace trusted devices',true,'rotate','danger')]);
      return recoverManager(remote,store,{code,resume,confirmReplacement});
    }
    async function setup(remote){
      const prepared=await beginEnrollment(remote,store,confirmRecovery);
      while(current===run){
        try{return await prepared.finish();}
        catch(error){
          if(error.status&&error.status<500)throw error;
          await retry('Setup could not be confirmed. Retry with the key you saved.');
        }
      }
    }
    async function getAccess(remote){
      while(current===run){
        const info=await remote.info();
        if(!info){
          await ask(choose=>['Set up protected storage','shield',
            note('This device can approve access for '+accountName+'. Your existing files will stay where they are.'),
            choose('Create recovery key',true,'key','primary')]);
          return setup(remote);
        }
        active();
        const local=await store.load(issuer,account,info.id);
        if(local&&(await remote.devices()).some(r=>r.signer===local.signing.publicKey))
          return openManager(remote,store,local.signing.publicKey);
        const choice=await ask(select=>['Restore access','lock',note(accountName),
          local&&warning('This device is no longer trusted or its setup was interrupted.'),
          group(!local?select('Use a trusted device','join','device'):note('Recovery needs your saved key.'),
            ...(info.authority?[select('Use recovery key','recover','key')]:[]))]);
        const access=choice==='join'?await join(remote,info):await recovery(remote,!!local);
        if(access)return access;
      }
    }
    async function review(manager,request){
      const web=request.mode==='web',scope=request.scope[2];
      const decision=await ask((choose,next)=>[web?'Allow temporary access?':'Trust a new device?',web?'browser':'device',
        web?note('Read access only · '+(scope==='private'?'Private storage':scope)):
          warning('This device will be able to read and write protected data and approve other devices.'),
        note((web?'Access ends at ':'Request expires at ')+formattedTime(request.expires)+'. Compare the entire code on both screens.'),
        displayCode(request.fingerprint.slice(0,-4)+'••••'),codeField('Last four characters on the other screen',{maximum:4,
          button:web?'Allow temporary access':'Trust device',submit:value=>{
            if(compact(value)!==compact(request.fingerprint).slice(-4))return 'The codes do not match. Do not approve this request.';
            next('approve');
          }}),choose('Decline','decline','dismiss','danger'),choose('Back',null,'back','secondary')],request.expires);
      if(decision==='approve')await manager.approve(request.id,request.fingerprint);
      if(decision==='decline')await manager.decline(request.id);
      return decision==='approve'?'Access approved.':decision==='decline'?'Request declined.':'';
    }
    async function manage(remote,manager){
      if(current!==run){manager?.close();return;}
      run.manager=manager;
      let notice='';
      while(current===run){
        const requests=await manager.requests(),devices=await remote.devices();
        const codes=new Map(await Promise.all(devices.map(async d=>[d.signer,await deviceCode(issuer,account,manager.id,d.signer)])));
        const code=codes.get(manager.device);
        if(!code)throw Error('Inactive device');
        const other=devices.filter(row=>row.signer!==manager.device);
        const choice=await ask(choose=>['Protected storage','shield',note(accountName),notice&&note(notice),
          title('Requests'),group(...requests.map(request=>choose(
            request.mode==='web'?'Temporary browser access':'New device',request,
            request.mode==='web'?'browser':'device','choice','Expires at '+formattedTime(request.expires))),
            choose(requests.length?'Refresh requests':'Check for requests','refresh','rotate','secondary')),
          title('Trusted devices'),group(choose('Device code','code','device','choice','This device'),
            ...other.map(row=>choose('Device · '+codes.get(row.signer).slice(0,9),row,'device','choice',
              'Added '+new Date(row.created).toLocaleDateString()))),
          title('Recovery'),group(choose('Replace recovery key','rotate','key'))]);
        notice='';
        if(choice==='code')await ask(choose=>['Device code','device',
          note('Enter this code on your new device, then compare both screens before you approve it.'),
          displayCode(code),choose('Done',true,'verify','primary')]);
        else if(choice==='rotate'){
          const replace=await ask(choose=>['Replace recovery key?','rotate',
            warning('The old recovery key will stop working and other devices will need to pair again. Keep this screen open until the update finishes.'),
            choose('Create replacement key',true,'key','primary'),choose('Cancel',false,'back','secondary')]);
          if(replace){
            const replacement=await manager.rotate({confirmRecovery,signal,onProgress:(done,total)=>busy('Updating '+done+' of '+total)});
            if(current!==run){replacement.close();return;}
            run.manager=manager=replacement;
            notice='Recovery key replaced.';
          }
        }else if(choice?.signer){
          const revoke=await ask(choose=>['Remove this device?','device',displayCode(codes.get(choice.signer)),
            warning('This stops future approvals and writes. Replace the recovery key if you suspect someone has a saved copy.'),
            choose('Remove device',true,'remove','danger'),choose('Cancel',false,'back','secondary')]);
          if(revoke){await manager.revoke(choice.signer,async()=>true);notice='Device removed.';}
        }else if(choice!=='refresh')notice=await review(manager,choice);
      }
    }
    try{
      busy();
      const identity=await authorize({issuer,account,signal});
      active();
      if(!identity||!same(identity,{issuer,account}))return lock('Confirm the selected account to continue.');
      run.until=Date.now()+240000;
      run.timer=setTimeout(()=>{if(current===run)lock('Confirm again to continue.');},240000);
      const remote=await protectedTransport(issuer,(url,options)=>{
        active();
        return send(url,{...options,signal});
      },account).bind();
      await manage(remote,await getAccess(remote));
    }catch(error){
      if(current===run)lock(error.status===409?'Your account or access changed. Confirm again to continue.':
        'Could not confirm access. Check your device, recovery key and connection, then try again.');
    }
  }
  lock();
  return Object.freeze({lock:leave,close(){
    disposed=true;end();
    document.removeEventListener('visibilitychange',hide);
    document.removeEventListener('keydown',escape);
    window.removeEventListener('pagehide',leave);
    root.classList.remove('xid-trusted');
  }});
}
