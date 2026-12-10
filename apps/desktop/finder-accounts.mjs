// SPDX-License-Identifier: AGPL-3.0-only
import {setTimeout as delay} from 'node:timers/promises';
import {issuer} from './navigation.mjs';

export const sessionName='__Host-authnjs';
export const switcherName='__Host-authnjs-switcher';
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const usernamePattern=/^[a-z0-9._-]{3,24}$/;
const problem=(status,message,body)=>Object.assign(new Error(message),{status,body});

export function accountCookies(cookies){
  const host=new URL(issuer).hostname;
  const value=name=>cookies.find(cookie=>cookie.name===name&&
    cookie.domain===host&&cookie.secure&&cookie.httpOnly&&cookie.path==='/')?.value??'';
  return [...new Set([value(sessionName),...value(switcherName).split('.')].filter(token=>tokenPattern.test(token)))].slice(0,3);
}

export function volumeLabel(username){
  if(!usernamePattern.test(username))throw new Error('Invalid account name.');
  // Leading dots would make a volume hidden in Finder.
  return username.startsWith('.')?'X-Center-ID-'+username:username;
}

const retryableUploadPath=
  /^\/account\/files\/uploads(?:\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?$/;

const retryableChunkPath=
  /^\/account\/files\/uploads\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// A retry must respect explicit server throttling.
// Do not shorten a Retry-After value beyond our budget.

function retryDelay(response,attempt,now){
  const fallback=350*(2**attempt);

  const header=response?.headers.get('Retry-After');

  if(!header)return fallback;

  let requested;

  if(/^\d+$/.test(header.trim())){
    requested=Number(header)*1000;
  }else{
    const date=Date.parse(header);

    if(!Number.isFinite(date))return fallback;

    requested=Math.max(0,date-now);
  }

  if(!Number.isFinite(requested)||requested>8000)
    return null;

  return Math.max(fallback,requested);
}

function transientChunkError(error){
  return error instanceof TypeError||
    error?.name==='TimeoutError'||
    error?.code==='ECONNRESET'||
    error?.code==='ETIMEDOUT';
}

export function createFinderAccounts(
  session,
  send=fetch,
  {
    sleep=delay,
    clock=Date.now
  }={}
){
  const tokens=async()=>accountCookies(await session.cookies.get({url:issuer}));
  function requestFor(cookie){
    return async (path,{signal,method='GET',body,mount,revision,confirmation}={})=>{
      const close=path==='/account/files/finder'&&body?.action==='close';
      if(!tokenPattern.test(cookie)||!close&&!(await tokens()).includes(cookie))throw problem(401,'Account signed out.');
      const url=new URL(path,issuer);
      if(url.origin!==issuer||url.username||url.password||!/^\/(account\/|public\/app-icons\/)/.test(url.pathname))throw problem(403,'Invalid account request.');
      const headers={Cookie:sessionName+'='+cookie,...(mount?{'X-XID-Finder-Mount':mount}:{}),
        ...(revision?{'If-Match':revision}:{}),...(confirmation?{'X-XID-Finder-Confirmation':confirmation}:{}),
        ...(method!=='GET'?{Origin:issuer,'X-AuthNJS-Request':'account-consent'}:{}),
        ...(body!==undefined?{'Content-Type':'application/json'}:{})};
      const deadline=signal??AbortSignal.timeout(15000);

      const upload=!!(
        mount&&
        !url.search&&
        retryableUploadPath.test(url.pathname)
      );

      const chunk=!!(
        upload&&
        method==='PUT'&&
        retryableChunkPath.test(url.pathname)
      );

      // Explicit throttling may be retried for the
      // upload protocol. Ambiguous failures may only
      // replay an exact chunk submission.
      const throttleRetry=
        method==='GET'||
        (
          path==='/account/files/finder'&&
          body?.action==='ping'
        )||
        (
          upload&&
          (
            method==='POST'||
            chunk
          )
        );

      // Serialize once. Every retry transmits exactly
      // the same positions and content bytes.

      const serialized=body===undefined
        ?undefined
        :JSON.stringify(body);

      let response;

      for(let attempt=0;;attempt++){

        deadline.throwIfAborted();

        // Recheck local account authorization before
        // every attempt, including after backoff.

        if(
          !close&&
          !(await tokens()).includes(cookie)
        )throw problem(401,'Account signed out.');

        deadline.throwIfAborted();

        try{
          const requestSignal=chunk
            ?AbortSignal.any([
              deadline,
              AbortSignal.timeout(20000)
            ])
            :deadline;

          response=await send(url.href,{
            redirect:'error',
            signal:requestSignal,
            method,
            headers,
            body:serialized
          });

        }catch(error){

          // Never replay an ambiguous initialization,
          // commit, rename, delete or move operation.

          if(
            !chunk||
            deadline.aborted||
            attempt>=3||
            !transientChunkError(error)
          )throw error;

          await sleep(
            350*(2**attempt),
            undefined,
            {signal:deadline}
          );

          continue;
        }

        const throttled=
          response.status===429&&throttleRetry;

        const transientChunkResponse=
          chunk&&
          [502,503,504].includes(response.status);

        if(
          attempt>=3||
          (
            !throttled&&
            !transientChunkResponse
          )
        )break;

        const wait=retryDelay(
          response,
          attempt,
          clock()
        );

        if(wait===null)break;

        await response.body?.cancel().catch(()=>{});

        await sleep(
          wait,
          undefined,
          {signal:deadline}
        );
      }
      if(!response.ok){
        const detail=await response.json().catch(()=>null);
        throw problem(response.status,detail?.error||'Account files unavailable',detail);
      }
      return response;
    };
  }
  async function discover(){
    const saved=await tokens();
    const results=await Promise.all(saved.map(async cookie=>{
      const request=requestFor(cookie);
      try{
        const payload=await request('/account/me').then(response=>response.json());
        const account=payload.account;
        const username=account?.profile?.username;
        if(!account||typeof account.id!=='string'||!usernamePattern.test(username??''))return {cookie,unavailable:true};
        return {cookie,id:account.id,username,label:volumeLabel(username),hasPicture:account.profile.hasPicture===true,request};
      }catch(error){
        return {cookie,unavailable:[401,403,404].includes(error.status),temporary:![401,403,404].includes(error.status)};
      }
    }));
    const seen=new Set();
    const accounts=results.filter(entry=>entry.id&&!seen.has(entry.id)&&(seen.add(entry.id),true));
    return {saved,accounts,temporary:results.some(entry=>entry.temporary),unavailable:results.filter(entry=>entry.unavailable).map(entry=>entry.cookie)};
  }
  return {tokens,requestFor,discover};
}
