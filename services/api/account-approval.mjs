import {createHash,randomBytes} from 'node:crypto';
import {approvalDetails,approvalJson,returnToNativeReview} from './app-approval.mjs';
import {html} from './oidc.mjs';

export const accountApprovalPath=/^\/account-approval\/([A-Za-z0-9_-]{43})$/;
export const approvalTarget=path=>/^\/(?:account-approval|app-approval)\/[A-Za-z0-9_-]{43}$/.test(path);
const cookieName='__Host-xid-account-approval';
const nativeReturn=/^\/native-session\?challenge=[A-Za-z0-9_-]{43}&state=[A-Za-z0-9_-]{43}(?:&callback_scheme=(?:authnjs-dashboard|xcenter-id))?$/;
const desktopDestination=/^\/files(?:\?(?:folder=[0-9a-f-]{36}(?:&new=secure)?|new=secure))?$/;
const browserId=value=>createHash('sha256').update(value).digest('base64url');
const page=(res,status,content)=>html(res,content,status,'',true);
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function createAccountApprovalRoute({approvals,accounts,origin}){
  const session=req=>accounts.current(req);
  function devicePath(entry){return (entry.account?'/account-approval/':'/app-approval/')+entry.key;}
  async function handle(req,res,url){
    const path=url.pathname;
    const scan=accountApprovalPath.exec(path);
    const cookie=req.headers.cookie?.match(/(?:^|; )__Host-xid-account-approval=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
    const own=cookie&&approvals.forInteraction('browser:'+browserId(cookie));
    const ended=()=>page(res,400,'<h1>Sign-in request expired</h1><p>Return to the device where you started and try again.</p>');
    if(scan){
      const entry=approvals.forScan(scan[1]);
      if(!entry?.account||entry.result)return ended();
      const native=accounts.deviceBrowserSession(req,path);
      const active=native||session(req);
      const handle=entry.desktop&&active?accounts.username(active.owner):null;
      const differentAccount=entry.desktopUsername&&handle!==entry.desktopUsername;
      if(entry.desktop&&!native&&url.searchParams.get('choose')==='1'){
        const saved=accounts.browserAccountOptions?.(req)??{accounts:[],canAdd:true};
        const eligible=saved.accounts.filter(item=>!entry.desktopUsername||item.username===entry.desktopUsername);
        if(req.method==='POST'){
          if(req.headers.origin!==origin)return page(res,403,'<h1>Could not verify the request</h1>');
          let body='';for await(const chunk of req){body+=chunk;if(body.length>1024)return ended();}
          const input=new URLSearchParams(body);
          if(input.get('action')==='cancel'){
            if(!active||input.get('proof')!==browserId(entry.key+':'+active.hash)||!approvals.pending(entry))return ended();
            entry.result={denied:true};return res.writeHead(303,{Location:'/dashboard','Cache-Control':'no-store'}).end();
          }
          const slot=input.get('slot');
          if(!/^[012]$/.test(slot??'')||!eligible.some(item=>item.slot===Number(slot))||!accounts.activateBrowserAccount?.(req,res,Number(slot)))return page(res,409,'<h1>Account unavailable</h1>');
          return res.writeHead(303,{Location:path,'Cache-Control':'no-store'}).end();
        }
        if(req.method!=='GET')return page(res,405,'<h1>Method unavailable</h1>');
        const params=new URLSearchParams({continue:path,addAccount:'1'});
        if(entry.desktopUsername)params.set('username',entry.desktopUsername);
        const rows=eligible.map(item=>'<button class="account-choice" name="slot" value="'+item.slot+'"><span class="avatar">'+(item.hasPicture?'<img alt="" src="/account/switcher/avatar/'+item.slot+'">':'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="8" r="3"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/></svg>')+'</span><span class="account-text"><strong>'+escape(item.givenName)+' '+escape(item.surname)+'</strong><span class="account-handle">@'+escape(item.username)+'</span></span><span aria-hidden="true">›</span></button>').join('');
        return page(res,200,'<h1>Choose your account</h1><p>Continue signing in to the X-Center ID desktop app.</p><form method="post" class="account-choices">'+rows+'</form><div class="account-actions">'+
          (saved.canAdd?'<a class="action" href="'+(entry.desktopSignup?'/signup':'/signin')+'?'+escape(params)+'">Add another account</a>':'')+
          (active?'<form method="post"><input type="hidden" name="proof" value="'+browserId(entry.key+':'+active.hash)+'"><button name="action" value="cancel">Cancel</button></form>':'<a href="/signin">Cancel</a>')+'</div>');
      }

      if(!active||differentAccount||(entry.desktopSignup&&url.searchParams.has('create'))){
        const params=new URLSearchParams({continue:path});
        if(entry.desktopUsername)params.set('username',entry.desktopUsername);
        if(active)params.set('addAccount','1');
        return res.writeHead(303,{Location:(entry.desktopSignup?'/signup':'/signin')+'?'+params,'Cache-Control':'no-store'}).end();
      }
      const proof=browserId(entry.key+':'+active.hash);
      const person=entry.desktop?(accounts.identity?.(active.owner)??accounts.browserAccountOptions?.(req)?.accounts.find(item=>item.username===handle)??{username:handle}):null;
      const accountCard=person?'<section class="context" aria-label="Signing in as"><small>Signing in as</small>'+
        (native?'<span class="account-choice">':'<a class="account-choice" href="'+path+'?choose=1" aria-label="Switch account">')+
        '<span class="avatar">'+(person.hasPicture&&!native?'<img alt="" src="/account/avatar">':'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="8" r="3"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/></svg>')+
        '</span><span class="account-text"><strong>'+escape([person.givenName,person.surname].filter(Boolean).join(' ')||person.username)+'</strong><span class="account-handle">@'+escape(person.username)+'</span></span>'+(native?'</span>':'<span aria-hidden="true">›</span></a>')+
        '<div class="badge-row">'+(person.verified?'<span class="badge">✓ Verified profile</span>':'')+(person.admin?'<span class="badge">◆ Administrator</span>':'')+'</div></section>':'';

      if(req.method==='GET')return page(res,200,`<h1>${entry.desktop?'Sign in to the X-Center ID desktop app?':'Sign in to X-Center ID on another device?'}</h1>
        <p>${entry.desktop?'Approve from this browser to finish signing in to the desktop app. Continue only if you started the request.':'This adds your account to the device that started the request. Continue only if you started it.'}</p>
        ${accountCard}
        ${!entry.desktop&&!native
          ?'<p><a class="action" href="'+escape(
            'xcenter-id://open?url='+encodeURIComponent(origin+path)
          )+'">Open in X-Center ID</a></p>'
          :''}
        <form method="post"><input type="hidden" name="proof" value="${proof}">
        <p><button name="action" value="approve" type="submit">Approve sign-in</button><button name="action" value="cancel" type="submit">Cancel</button></p></form>`);
      if(req.method!=='POST'||req.headers.origin!==origin)return page(res,403,'<h1>Could not verify the request</h1>');
      let body='';
      for await(const chunk of req){body+=chunk;if(body.length>1024)return ended();}
      const input=new URLSearchParams(body);
      if(input.get('proof')!==proof||(accounts.deviceBrowserSession(req,path)||session(req))?.hash!==active.hash||
        !approvals.pending(entry))return page(res,409,'<h1>Approval could not be confirmed</h1>');
      if(input.get('action')==='cancel'){
        entry.result={denied:true};
        return native?returnToNativeReview(res,native.callbackScheme):res.writeHead(303,{Location:'/devices','Cache-Control':'no-store'}).end();
      }
      if(input.get('action')!=='approve')return page(res,422,'<h1>Choose how to proceed</h1>');
      entry.result={owner:active.owner,source:active.hash};
      if(native)return returnToNativeReview(res,native.callbackScheme);
      return page(res,200,'<h1>Sign-in approved</h1><p>'+ (entry.desktop?'Return to the X-Center ID desktop app.':'Return to the device where you started.')+'</p><a class="action" href="/devices">Done</a>');
    }
    if(path==='/account-approval/status'&&req.method==='GET'){
      const state=own?.result?.denied?'denied':own?.result?'ready':own?'waiting':'expired';
      return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({state}));
    }
    if(path==='/account-approval/finish'&&req.method==='POST'){
      if(req.headers.origin!==origin||!own?.result||own.result.denied)return ended();
      approvals.remove(own);
      if(!accounts.finishApprovedSignIn(req,res,own.result))return page(res,409,'<h1>Could not add this account</h1><a href="/signin?addAccount=1">Try again</a>');
      return res.writeHead(303,{Location:own.destination,'Cache-Control':'no-store'}).end();
    }
    if(path!=='/account-approval/start')return ended();
    const destination=url.searchParams.get('continue')??'';
    if(req.method==='GET'){
      const params=new URLSearchParams({qr:'1'});
      if(nativeReturn.test(destination))params.set('continue',destination);
      if(session(req)||url.searchParams.has('addAccount'))params.set('addAccount','1');
      return res.writeHead(303,{Location:'/signin?'+params,'Cache-Control':'no-store'}).end();
    }
    if(req.method!=='POST'||req.headers.origin!==origin)return approvalJson(res,{error:'Invalid sign-in request.'},403);
    if(own)approvals.remove(own);
    const secret=randomBytes(32).toString('base64url');
    const entry=approvals.start({uid:'browser:'+browserId(secret),exp:Date.now()/1000+180});
    if(!entry)return approvalJson(res,{error:'Try again in a moment.'},429);
    entry.account=true;
    entry.desktop=url.searchParams.get('browser')==='1';
    entry.desktopSignup=entry.desktop&&url.searchParams.get('signup')==='1';
    const username=url.searchParams.get('username')??'';
    if(entry.desktop&&/^[a-z0-9._-]{3,24}$/i.test(username))entry.desktopUsername=username.toLowerCase();
    entry.destination=nativeReturn.test(destination)||(entry.desktop&&desktopDestination.test(destination))?destination:'/dashboard';
    res.setHeader('Set-Cookie',cookieName+'='+secret+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=180');
    if(entry.desktop)return approvalJson(res,{path:devicePath(entry)+(entry.desktopSignup?'?create=1':''),expires:entry.expires});
    return approvalJson(res,approvalDetails(origin,'/account-approval/',entry));
  }
  return {handle,codePath:code=>{const entry=approvals.forCode(code);return entry&&!entry.result&&!entry.desktop?devicePath(entry):null;}};
}
