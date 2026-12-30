import {overviewSignIn} from './overview-sign-in.mjs';
import {signInGroup,disclosure,rememberedAccount} from './shared-sign-in.mjs';
import {mailboxHost,maskedHost} from './service-domains.mjs';
import {appEmailPolicy,emailRestrictionLabels,permitsAppEmail} from './app-email-policy.mjs';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { errors, interactionPolicy, Provider } from 'oidc-provider';
import { openOidcStore } from './oidc-store.mjs';
import {appApprovalPath,approvalDetails,approvalJson,createAppApprovals,returnToNativeReview} from './app-approval.mjs';
import { libraryPermissions } from './libraries.mjs';
import {trackingPermissions} from './tracked-items.mjs';
import {davPermissions} from './dav-accounts.mjs';

const deviceGrant = 'urn:ietf:params:oauth:grant-type:device_code';
const deviceCodePattern = /^[A-Z0-9]{6}$/;
const refreshIdleSeconds = 14 * 24 * 60 * 60;
const filePermissions = {
  files_read: ['Read account files','List folders and download your own files.'],
  files_write: ['Read and write account files','List, download, add and delete your own files and folders.'],
  shared_files_read: ['Read files shared with you','List and download files other people currently share with you.'],
  ...libraryPermissions,
  ...davPermissions,...trackingPermissions,
};
const fileScopes=Object.keys(filePermissions);
const overviewScope='account_overview';
const manageScope='account_manage';
const trustedPermissions={
  [overviewScope]:['Account overview','See account storage usage and the number of connected apps.'],
  [manageScope]:['Manage account settings','Read linked app permissions, turn off optional grants, and change which parts of your profile are public.'],
};
const trustedScopes=Object.keys(trustedPermissions);
const userCanceled={error:'access_denied',error_description:'The user declined.'};
const sensitiveScopes=['tracked_write','tracked_read_all','tracked_write_all',manageScope,'files_write','calendars_write','contacts_write'];
const accountPermissions = ['profile','app_data','email','age_range','friends','offline_access',...fileScopes,...trustedScopes];

function approveScopes(grant, scopes) {
  if(grant.rejected?.openid?.scope){
    grant.rejected.openid.scope=grant.getRejectedOIDCScope().split(' ').filter(scope=>!scopes.includes(scope)).join(' ');
  }
  grant.addOIDCScope(scopes);
}

const escape = (value) => String(value).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[c]);

function pageHeaders(callbackOrigin = '', scriptNonce = '') {
  return {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': `default-src 'none'; connect-src 'self'; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self' ${callbackOrigin}; base-uri 'none'${scriptNonce ? `; script-src 'nonce-${scriptNonce}'` : ''}`,
  };
}

export function html(res, content, status = 200, callbackOrigin = '', consent = false, scriptNonce = '') {
  res.writeHead(status, pageHeaders(callbackOrigin, scriptNonce)).end(page(content, consent));
}

// Only offer a manual handoff for a browser cancellation that the provider
// has already completed and redirected. Never build a callback from form data.
async function cancellationReturn(ctx,next){
  await next();
  if(ctx.status!==303||ctx.oidc?.route!=='resume'||!ctx.get('accept').includes('text/html'))return;
  const {client,params,provider}=ctx.oidc;
  if(!client?.redirectUris.includes(params?.redirect_uri))return;
  const target=URL.parse(ctx.response.get('location'));
  const registered=new URL(params.redirect_uri);
  if(!target||target.origin!==registered.origin||target.pathname!==registered.pathname||
      !['https:','http:'].includes(target.protocol)||target.username||target.password||target.hash)return;
  const result=target.searchParams;
  if(result.get('error')!==userCanceled.error||result.get('error_description')!==userCanceled.error_description||
      result.get('iss')!==provider.issuer||result.get('state')!==(params.state??null)||
      ['code','access_token','id_token'].some(key=>result.has(key))||
      ['error','error_description','iss','state'].some(key=>result.getAll(key).length>1))return;
  // Keep the 303 and Location intact, including for browsers without JS.
  // Only clients displaying the redirect body see the recovery link.
  ctx.set(pageHeaders());
  ctx.set('Referrer-Policy','no-referrer');
  ctx.body=page(`<h1>Authorization canceled</h1>
    <a class="action" rel="noreferrer" href="${escape(target.href)}">Return to app</a>`,true);
}

function page(content, consent = false) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Continue with X-Center ID</title><style>
    :root{color-scheme:light dark;font:1rem/1.5 system-ui;--bg:#f4f7fc;--card:#fff;--text:#17223a;--muted:#526078;--border:#dbe3ef;--action:#214fbe;--soft:#edf2ff}
    *{box-sizing:border-box}body{margin:0;padding:clamp(1rem,5vw,3rem);background:var(--bg);color:var(--text)}
    main{max-width:34rem;margin:clamp(0rem,4vh,3rem) auto;padding:clamp(1.25rem,5vw,2.25rem);background:var(--card);border:1px solid var(--border);border-radius:1.45rem}
    body.consent{background:radial-gradient(ellipse at 75% 8%,#202e4d,transparent 68%) fixed,linear-gradient(145deg,#11192d,#0c1325) fixed}
    body.consent::before{content:'';position:fixed;inset:0;pointer-events:none;background:
      radial-gradient(circle at 13% 21%,#d6e4ff80 0 1px,transparent 4px),
      radial-gradient(circle at 84% 17%,#c4d6ff66 0 1px,transparent 4px),
      radial-gradient(circle at 8% 63%,#e1e8ff55 0 1px,transparent 3px),
      radial-gradient(circle at 74% 87%,#d7e4ff66 0 1px,transparent 4px),
      radial-gradient(circle at 94% 58%,#c5d6ff55 0 1px,transparent 3px),
      radial-gradient(circle at 35% 76%,#cbdcff44 0 1px,transparent 3px);animation:star-shimmer 9s ease-in-out infinite alternate}
    @keyframes star-shimmer{from{opacity:.55;transform:translate(0,0)}to{opacity:1;transform:translate(3px,-2px)}}
    @media(prefers-reduced-motion:reduce){body.consent::before{animation:none}}
    body.consent main{position:relative;box-shadow:0 24px 70px #060b1766}
    .source-permissions{margin:1rem 0;border:1px solid var(--border);border-radius:.9rem;padding:.85rem}
    .source-heading{display:flex;align-items:center;gap:.65rem;margin:0;overflow-wrap:anywhere;font-size:1rem}
    .source-heading .source-icon{width:2rem;height:2rem;border-radius:.5rem;object-fit:cover;background:var(--soft);color:var(--action);display:grid;place-items:center;flex:none}
    .source-permissions .permission-list{margin-bottom:0}
    h1{font-size:clamp(1.55rem,6vw,2.15rem);line-height:1.12;letter-spacing:-.04em;overflow-wrap:anywhere}p{color:var(--muted)}
    .badge{display:inline-block;border:1px solid currentColor;border-radius:1rem;padding:.1rem .5rem;font-size:.8rem;font-weight:700}.brand{font-weight:800;letter-spacing:-.03em;color:var(--action)}.context{padding:.8rem 1rem;border-radius:.8rem;background:var(--soft);overflow-wrap:anywhere}
    .account-choice{color:var(--text);display:flex;align-items:center;gap:.65rem;text-align:left;width:100%;min-height:48px;margin:0;padding:.55rem .65rem;border:1px solid var(--border);border-radius:.7rem;background:var(--card);text-decoration:none}
    .account-choice:hover{border-color:var(--action)}.account-choice .account-text{flex:1;min-width:0;overflow-wrap:anywhere}
    .account-choice .account-handle{display:block;font-size:.8rem;color:var(--muted)}
    .account-choice .avatar{display:grid;place-items:center;flex:none;width:32px;height:32px;border-radius:50%;background:var(--soft);overflow:hidden}
    .account-choice img{width:100%;height:100%;object-fit:cover}.account-choice svg{width:18px;height:18px}
    .account-choices{display:grid;gap:.6rem;margin-block:1rem}.account-actions{display:flex;gap:.7rem;align-items:center;flex-wrap:wrap}
    .consent h1{text-wrap:balance}.group-actions{display:grid;grid-template-columns:repeat(2,1fr);gap:.5rem}
    .group-actions .action{grid-column:1/-1}.group-actions button,.group-actions a{margin:0;display:grid;place-items:center;min-height:44px;text-align:center;padding:8px}
    .group-actions a{border:1px solid var(--border);border-radius:.65rem;font-weight:650;text-decoration:none}
    .group-actions button:active,.group-actions a:active{transform:scale(.98)}
    @media(prefers-reduced-motion:no-preference){.group-actions>*{transition:transform 150ms ease-out}}
    .signin-group{margin-block:1rem}.signin-group strong{display:flex;align-items:center;gap:.45rem}
    .signin-group svg{width:1.2rem;flex:none}.signin-group p{margin:.5rem 0 0;font-size:.92rem}
    .signin-group ul{display:flex;align-items:center;gap:.45rem;flex-wrap:wrap;list-style:none;padding:0;margin:.35rem 0}
    .signin-group li{max-width:100%}.signin-group .group-icon{display:flex;gap:8px;align-items:center;max-width:100%;margin:0;padding:0;border:0;border-radius:12px;background:var(--card);color:var(--text);font-size:.88rem}
    .group-icon img,.signin-group .group-icon svg{display:block;width:44px;height:44px;object-fit:cover;border-radius:12px}
    .signin-group .group-icon svg{padding:10px}.group-icon span{display:none;overflow-wrap:anywhere;min-width:0;padding-inline-end:12px}
    .group-icon::-webkit-details-marker{display:none}.group-icon{list-style:none;cursor:pointer}
    details[open]>.group-icon span,.group-icon:focus-visible span{display:block}@media(hover:hover) and (pointer:fine){.group-icon:hover span{display:block}}
    .identity-contexts{display:grid;gap:.65rem}.context small{display:block;color:var(--muted);margin-bottom:.25rem}.badge-row{display:flex;flex-wrap:wrap;gap:.35rem;margin:.5rem 0}.permission-toggle.permission-fixed{cursor:default}.permission-check{margin-inline-start:auto;color:var(--action);font-weight:800}.permission-toggle small{display:block;color:var(--muted)}
    fieldset{border:1px solid var(--border);border-radius:.85rem;padding:.6rem 1rem;margin:1.2rem 0;min-width:0}legend{font-weight:700}
    .device-back{color:var(--text)}.device-code{font-size:1.6rem;font-weight:750;letter-spacing:.15em}
    .device-boxes{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:.35rem;inline-size:min(100%,21rem);font:700 clamp(1.125rem,5vw,1.6rem)/1 ui-monospace,monospace}
    .device-boxes[hidden]{display:none}
    .device-boxes input{min-width:0;width:100%;height:3.15rem;border:1px solid var(--border);border-radius:.55rem;background:var(--soft);font:inherit;color:var(--text);text-align:center;text-transform:uppercase;padding:0}
    .device-boxes input:focus-visible{outline:2px solid var(--action);outline-offset:1px}

    label{display:flex;gap:.7em;align-items:baseline;padding:.5em 0;overflow-wrap:anywhere}input{accent-color:var(--action)}
    button,.action{display:inline-block;font:inherit;font-weight:700;padding:.6em 1em;margin:.45rem .4rem 0 0;border-radius:.65rem;border:1px solid var(--border);background:var(--card);color:var(--text);cursor:pointer}
    button[value=approve],.action{background:var(--action);color:#fff;text-decoration:none;border-color:transparent}
    button:disabled{opacity:.55;cursor:default}
    .email-banner{display:flex;align-items:flex-start;gap:.7rem;margin:1rem 0;padding:.85rem;border:1px solid var(--border);border-radius:.85rem;background:var(--soft)}
    .email-banner[data-blocked]{border-color:var(--action)}
    .email-banner svg{width:1.15rem;height:1.15rem;flex:none;color:var(--action)}.email-banner>svg{margin-top:.2rem}
    .email-banner h2{margin:0;font-size:1rem}.email-banner p{margin:.35rem 0 0;font-size:.875rem}
    .email-requirements{display:flex;flex-wrap:wrap;gap:.35rem;margin-top:.5rem}
    .email-requirements span{padding:.15rem .5rem;border-radius:.45rem;background:var(--card);font-size:.8rem}
    .email-banner .profile-action{display:inline-flex;align-items:center;gap:.45rem;margin-top:.65rem;min-height:44px;background:var(--card);border-color:var(--border);color:var(--text);font-size:.875rem}
    .email-banner .profile-action:hover{border-color:var(--action)}
    .permission-confirmation{max-width:min(25rem,calc(100% - 2rem));border:1px solid var(--border);border-radius:1.45rem;padding:1.35rem;background:var(--card);color:var(--text);box-shadow:0 20px 60px #060b1755}
    .permission-confirmation::backdrop{background:#060b1780}
    .permission-confirmation .warning-icon{display:grid;place-items:center;width:2.5rem;height:2.5rem;border-radius:.75rem;background:var(--soft);color:var(--action);font-weight:800}
    .permission-confirmation button[data-allow]{background:#ae243c;border-color:transparent;color:#fff}
    .connection{display:flex;align-items:center;gap:.9rem;margin:1.2rem 0}
    .connection .avatar{width:56px;height:56px;display:grid;place-items:center;overflow:hidden;border-radius:.8rem;background:var(--soft);color:var(--text);font-weight:800}
    .connection img{width:100%;height:100%;object-fit:cover}.permission-list{list-style:none;padding:0;display:grid;gap:.65rem}
    .permission-toggle{display:flex;align-items:center;gap:.7rem;padding:.75rem .85rem;background:var(--soft);border-radius:.75rem;cursor:pointer;width:100%;min-height:46px}
    .permission-toggle input{margin-inline-start:auto;flex:none;appearance:none;width:2.7rem;height:1.55rem;border-radius:2rem;border:1px solid var(--border);background:var(--card);position:relative;cursor:pointer}
    .permission-toggle input::before{content:'';position:absolute;inset:.2rem auto .2rem .2rem;aspect-ratio:1;border-radius:50%;background:var(--muted);transition:transform 160ms ease}
    .permission-toggle input:checked{background:var(--action);border-color:var(--action)}.permission-toggle input:checked::before{background:white;transform:translateX(1.1rem)}
    @media(prefers-reduced-motion:reduce){.permission-toggle input::before{transition:none}}
    .permission-list li{display:flex;align-items:center;gap:.7rem}.permission-list svg,.connection svg{width:20px;height:20px;flex:none}
    :focus{outline:none}:focus-visible{box-shadow:0 0 0 2px #6b94ff}
    @media(prefers-color-scheme:dark){:root{--bg:#101522;--card:#192132;--text:#f3f6ff;--muted:#b1c1dc;--border:#35445e;--action:#375fce;--soft:#23355d}.brand{color:#adc5ff}}
    </style><body class="${consent?'consent':''}"><main><span class="brand">X-Center ID</span>${content}</main></body></html>`;
}

const iconPaths={
  link:'M10 13a5 5 0 0 0 7 .5l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7-.5l-3 3a5 5 0 0 0 7 7l2-2',
  user:'M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  age:'M4 7h16v13H4z M4 11h16 M8 4v5m8-5v5',
  mail:'M3 5h18v14H3z m0 1 9 7 9-7',
  external:'M13 5h6v6m0-6-9 9m9-1v6H5V5h6',
  records:'M3 4h18v16H3z M7 8h10m-10 4h10m-10 4h6',
  folder:'M3 7h7l2 2h9v11H3z',
  photo:'M3 4h18v16H3z M3 17l6-6 4 4 3-3 5 5 M15 8h2',
  calendar:'M4 7h16v13H4z M4 11h16 M8 4v5m8-5v5',
  location:'M19 10c0 5-7 11-7 11s-7-6-7-11a7 7 0 1 1 14 0z M12 10h.01',
  heart:'M12 21 4 13a5 5 0 0 1 8-6 5 5 0 0 1 8 6z',
  shield:'M12 3l8 4v5c0 5-8 9-8 9s-8-4-8-9V7z M9 12l2 2 4-4',
  id:'M3 5h18v14H3z M7 9h4m-4 4h4m4-4h3m-3 4h3',
  notes:'M5 3h10l4 4v14H5z M15 3v5h4 M8 12h8m-8 4h8',
  trips:'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15m6-12v15',
};
const glyph=(name)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${iconPaths[name]}"/></svg>`;

async function form(req) {
  if (!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')) throw new Error('Invalid form');
  let value = '';
  for await (const chunk of req) {
    value += chunk.toString();
    if (value.length > 4096) throw new Error('Form too large');
  }
  return new URLSearchParams(value);
}

export function createIdentityProvider({ issuer, database, accounts, configuration, mail, registry, applicationData, approvals=createAppApprovals(), notify=()=>{} }) {
  if(!/^[a-f0-9]{64}$/i.test(configuration.storageKey))throw Error('Invalid OIDC storage key');
  const storageKey = Buffer.from(configuration.storageKey, 'hex');
  const subjectKey = Buffer.from(configuration.subjectKey, 'hex');
  if (subjectKey.length !== 32) throw new Error('Invalid stable subject key');
  const subjectFor=(owner,clientId)=>createHmac('sha256',subjectKey).update(JSON.stringify(['pairwise',clientId,owner])).digest('base64url');
  const StorageAdapter = openOidcStore(database, storageKey);
  class Adapter extends StorageAdapter {
    async upsert(id,value,ttl) {
      // iat has only second precision. A passkey completed within the same
      // second still takes precedence over any older remembered account.
      if(this.model==='Interaction'&&value.prompt?.details&&value.prompt.details.startedAtMs===undefined)
        value={...value,prompt:{...value.prompt,details:{...value.prompt.details,startedAtMs:Date.now()}}};
      if(this.model==='DeviceCode'&&value.params?.nonce)value={...value,nonce:value.params.nonce};
      return super.upsert(id,value,ttl);
    }
    async find(id) {
      if(this.model!=='Client')return super.find(id);
      const app=registry?.publicDetails(id);
      if(!app)return undefined;
      const saved=await super.find(id);
      if(!saved||saved.clientSecretRevoked)return undefined;
      const deviceCapable=saved.token_endpoint_auth_method==='client_secret_basic';
      return {...saved,client_name:app.name,redirect_uris:app.callbacks,
        // The OAuth device grant uses the same client-bound subject as browser sign-in.
        // For secret-authenticated clients, return that subject directly in claims().
        subject_type:deviceCapable?'public':'pairwise',
        grant_types:['authorization_code','refresh_token',...(deviceCapable?[deviceGrant]:[])],
      };
    }
    async consume(id) {
      try { await super.consume(id); }
      catch(error) {
        if(['RefreshToken','DeviceCode'].includes(this.model)&&error.code==='already_consumed'){
          if(this.model==='RefreshToken'&&error.grantId)await revokeGrant(error.grantId);
          throw new errors.InvalidGrant('Authorization already used');
        }
        throw error;
      }
    }
  }
  const grantStorage=new StorageAdapter('Grant');
  async function revokeGrant(grantId){
    await Promise.all([grantStorage.destroy(grantId),...['AccessToken','AuthorizationCode','RefreshToken'].map(model=>new StorageAdapter(model).revokeByGrantId(grantId))]);
  }
  const clientsStorage = new StorageAdapter('Client');
  const selections = new Adapter('ClaimSelection');
  const requiresEmail=brand=>!!brand?.requiresEmail||appEmailPolicy(brand).length>0;
  const classifyEmail=address=>mail?.emailKind?.(address)??(address.endsWith(('@'+maskedHost))?'masked':address.endsWith(('@'+mailboxHost))?'primary':'verified');
  function eligibleEmails(person,policy){
    return person.emails.filter(item=>item.verified!==0&&permitsAppEmail(policy,classifyEmail(item.address),
      !policy.includes('deny_removed_email')||classifyEmail(item.address)==='verified'||!!mail?.resolveRecipient?.(item.address)));
  }
  async function grantedEmail(owner,person,grantId,brand) {
    if(!grantId||!person)return undefined;
    const policy=appEmailPolicy(brand);
    const selection=await selections.find(grantId);
    if(selection?.primary){
      const address=person.username+('@'+mailboxHost);
      return mail&&permitsAppEmail(policy,'primary')&&(!policy.length||!selection.address||selection.address===address)?address:undefined;
    }
    if(selection?.premium||selection?.alias||selection?.privateAddress){
      return permitsAppEmail(policy,'masked')?mail?.aliases(owner).find(item=>item.active&&item.client===selection.client&&(!selection.privateAddress||item.address===selection.privateAddress))?.address:undefined;
    }
    return eligibleEmails(person,policy).find(({address})=>address===selection?.email)?.address;
  }
  const scopeClaims = {
    openid: ['sub','name','given_name','family_name','preferred_username','picture','xcenter_verified','xcenter_admin','xcenter_sign_in_group'],
    profile: ['name','given_name','family_name','preferred_username','picture','xcenter_verified','xcenter_admin','xcenter_sign_in_group'],
    age_range: ['age_range'], email: ['email', 'email_verified'],
  };
  const clients = configuration.clients.map((client) => ({
    ...client,
    response_types: ['code'], grant_types: ['authorization_code'],
    token_endpoint_auth_method: 'client_secret_basic', subject_type: 'pairwise',
  }));
  const canUse=(owner,client)=>registry?.access(owner,client).allowed!==false;
  const knownClient=(client)=>clients.some(item=>item.client_id===client)||!!registry?.has(client);
  const canRequestTrusted=(client,scopes)=>!trustedScopes.some(scope=>scopes.has(scope))||registry?.trustedAdministration?.(client)===true;
  const trustError='This app is not approved to request Administrative App Permissions.';
  const policy=interactionPolicy.base();
  policy.get('login').checks.add(new interactionPolicy.Check('administration_permission_eligibility','Check administrative app eligibility',ctx=>{
    if(!canRequestTrusted(ctx.oidc.client.clientId,ctx.oidc.requestParamOIDCScopes))throw new errors.InvalidScope(trustError);
    return false;
  }));
  policy.get('login').checks.add(new interactionPolicy.Check('account_session','Sign in to X-Center ID',ctx=>{
    const client=ctx.oidc.client;
    if(registry?.brand(client.clientId)?.local&&ctx.oidc.params.redirect_uri&&!client.redirectUris.includes(ctx.oidc.params.redirect_uri)){
      const error=new errors.InvalidRequest('Use the exact registered loopback callback.');
      error.allow_redirect=false;
      throw error;
    }
    if(ctx.oidc.result?.login)return false;
    const active=accounts.current(ctx.req);
    return !active||ctx.oidc.session.accountId!==active.owner;
  }));
  policy.get('consent').checks.add(new interactionPolicy.Check('link_account','Link this application',ctx=>{
    if(ctx.oidc.result?.consent?.grantId)return false;
    const owner=ctx.oidc.session?.accountId;
    return !!owner&&!accounts.linkedGrant(owner,ctx.oidc.client.clientId);
  }));
  policy.get('consent').checks.add(new interactionPolicy.Check('app_requirements','Approve access needed by this app',async ctx=>{
    const {client,grant,session,requestParamOIDCScopes}=ctx.oidc;
    if(!canUse(session.accountId,client.clientId))return true;
    const brand=registry?.brand(client.clientId);
    if((requiresEmail(brand)&&!requestParamOIDCScopes.has('email'))||(brand?.requiresAgeRange&&!requestParamOIDCScopes.has('age_range'))){
      throw new errors.InvalidScope('The app must request its configured required scopes.');
    }
    const granted=new Set(grant.getOIDCScope().split(' '));
    if(requiresEmail(brand)&&(!granted.has('email')||!await grantedEmail(session.accountId,accounts.identity(session.accountId),grant.jti,brand)))return true;
    if(brand?.requiresAgeRange&&!granted.has('age_range'))return true;
    return requestParamOIDCScopes.has('app_data')&&!granted.has('app_data');
  }));
  policy.get('consent').checks.add(new interactionPolicy.Check('confirm_linked_signin','Confirm sign-in to the linked app',ctx=>
    !ctx.oidc.result?.consent?.grantId&&!!accounts.linkedGrant(ctx.oidc.session.accountId,ctx.oidc.client.clientId)));
  const deviceAttempts=new Map();
  function devicePage(ctx,content,scriptNonce) {
    ctx.set(pageHeaders('',scriptNonce));
    ctx.body=page(content+'<p><a class="device-back" href="/devices">Back to Devices</a> · <a class="device-back" href="/dashboard">Open dashboard</a></p>',true);
  }
  const provider = new Provider(issuer, {
    clients, adapter: Adapter, jwks: configuration.jwks,
    extraParams:['xid_choice','xid_preview'],
    cookies: { keys: configuration.cookieKeys, short: { secure: true, httpOnly: true, sameSite: 'lax' },
      long: { secure: true, httpOnly: true, sameSite: 'lax' } },
    claims: scopeClaims, scopes: ['openid','profile','email','age_range','app_data','friends','offline_access',...fileScopes,...trustedScopes], subjectTypes: ['pairwise','public'],
    pkce: { required: () => true },
    ttl: { AccessToken:600, AuthorizationCode:90, DeviceCode:300, Interaction:300, RefreshToken:refreshIdleSeconds, Grant:refreshIdleSeconds },
    async issueRefreshToken(ctx,client,source) {
      if(!registry?.has(client.clientId)||!source.scopes.has('offline_access'))return false;
      if(!grantStorage.renewGrant(ctx.oidc.entities.Grant.jti,refreshIdleSeconds))throw new errors.InvalidGrant('App grant expired');
      return true;
    },
    async rotateRefreshToken(ctx) {
      if(!grantStorage.renewGrant(ctx.oidc.entities.Grant.jti,refreshIdleSeconds))throw new errors.InvalidGrant('App grant expired');
      return true;
    },
    async loadExistingGrant(ctx) {
      const owner=ctx.oidc.session?.accountId;
      const client=ctx.oidc.client?.clientId;
      const id=ctx.oidc.result?.consent?.grantId ?? (owner&&client&&accounts.linkedGrant(owner,client));
      return id&&knownClient(client)&&accounts.grantAllowed(owner,client,id)?ctx.oidc.provider.Grant.find(id):undefined;
    },
    features: {
      devInteractions: { enabled: false },
      deviceFlow: {
        enabled:true, charset:'base-20', mask:'******',
        deviceInfo(ctx) {
          const {client,params}=ctx.oidc;
          const brand=registry?.brand(client.clientId);
          const requested=new Set(String(params.scope??'').split(' '));
          if(!brand||client.clientAuthMethod!=='client_secret_basic')throw new errors.UnauthorizedClient('Device sign-in requires an active confidential registration.');
          if(!canRequestTrusted(client.clientId,requested))throw new errors.InvalidScope(trustError);
          if(requiresEmail(brand)&&!requested.has('email')||brand.requiresAgeRange&&!requested.has('age_range'))throw new errors.InvalidScope('Request the required app permissions.');
          if(!/^[A-Za-z0-9_-]{22,128}$/.test(params.nonce??''))throw new errors.InvalidRequest('Supply a transaction nonce.');
          const minute=Math.floor(Date.now()/60_000);
          for(const [id,entry] of deviceAttempts)if(entry.minute!==minute)deviceAttempts.delete(id);
          const prior=deviceAttempts.get(client.clientId);
          if((prior?.count??0)>=60)throw new errors.InvalidRequest('Too many device authorizations. Try again in a minute.');
          deviceAttempts.set(client.clientId,{minute,count:(prior?.count??0)+1});
          return {};
        },
        userCodeInputSource(ctx,form,_out,error) {
          const help=error?'That device code is unavailable. Enter a new code from your device.':'Enter the six-character code shown on your TV or other device.';
          const nonce=randomBytes(18).toString('base64');
          const boxes=Array.from({length:6},(_,index)=>
            `<input type="text" aria-label="Character ${index+1} of 6" autocapitalize="characters" spellcheck="false" autocomplete="${index===0?'one-time-code':'off'}" required form="op.deviceInputForm">`).join('');
          devicePage(ctx,`<h1>Sign in on another device</h1><p>${help}</p>${form}
            <fieldset class="device-boxes" hidden><legend>Device code</legend>${boxes}</fieldset>
            <button value="approve" form="op.deviceInputForm">Continue</button>
            <script nonce="${nonce}">
              const original = document.querySelector('input[name="user_code"]');
              const group = document.querySelector('.device-boxes');
              const cells = [...group.querySelectorAll('input')];
              if (original) {
                original.type = 'hidden';
                group.hidden = false;
                const update = () => { original.value = cells.map(cell => cell.value).join(''); };
                const enter = (index, value) => {
                  const text = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
                  if (!text) { cells[index].value = ''; update(); return; }
                  const start = text.length >= 6 ? 0 : index;
                  const letters = text.slice(0, cells.length - start);
                  [...letters].forEach((letter, offset) => { cells[start + offset].value = letter; });
                  update();
                  cells[Math.min(start + letters.length, cells.length - 1)].focus();
                };
                original.form?.addEventListener('submit', event => {
                  if (/^[0-9]{6}$/.test(original.value)) {
                    event.preventDefault();
                    location.assign('/device?code='+original.value);
                  }
                });
                cells.forEach((cell, index) => {
                  cell.addEventListener('focus', () => cell.select());
                  cell.addEventListener('input', () => enter(index, cell.value));
                  cell.addEventListener('paste', event => {
                    event.preventDefault(); enter(index, event.clipboardData.getData('text'));
                  });
                  cell.addEventListener('keydown', event => {
                    if (index && event.key === 'Backspace' && !cell.value) cells[index - 1].focus();
                  });
                });
              }
            </script>`,nonce);
        },
        userCodeConfirmSource(ctx,form,client,_info,code) {
          devicePage(ctx,`<h1>Confirm sign-in on this device?</h1><p>Sign in to <strong>${escape(client.clientName)}</strong> on your other device.</p>
            <p>Continue only if you started this sign-in and this code matches the one on your device.</p>
            <p class="device-code">${escape(code)}</p>${form}
            <button value="approve" form="op.deviceConfirmForm">Continue</button>
            <button form="op.deviceConfirmForm" name="abort" value="yes">Cancel</button>`);
        },
        successSource(ctx) {
          devicePage(ctx,'<h1>Device sign-in approved</h1><p>You can close this page and return to your other device.</p>');
        },
      },
    },
    interactions: { policy, url: (_ctx, interaction) => '/interaction/' + interaction.uid },
    async pairwiseIdentifier(_ctx, accountId, client) {
      return subjectFor(accountId,client.clientId);
    },
    async findAccount(ctx, owner, source) {
      const client=source?.clientId??ctx.oidc.client?.clientId;
      if(source&&ctx.oidc.entities.AuthorizationCode===source&&!await overview.validRedemption(source))return undefined;
      if(client&&(!knownClient(client)||source&&!canUse(owner,client)||(source?.grantId&&!accounts.grantAllowed(owner,client,source.grantId))))return undefined;
      const person = accounts.identity(owner);
      if (!person) return undefined;
      const brand=client?registry?.brand(client):undefined;
      const email=await grantedEmail(owner,person,source?.grantId,brand);
      if(source?.grantId&&requiresEmail(brand)&&(!email||
        !(source.scope??'').split(' ').includes('email'))){
        const error=ctx.oidc.entities.RefreshToken===source||ctx.oidc.route==='token'
          ?new errors.InvalidGrant():new errors.InvalidToken();
        error.error_description='email_reauthorization_required';
        throw error;
      }
      if(source&&ctx.oidc.entities.RefreshToken===source){
        const grant=ctx.oidc.entities.Grant;
        const renewed=new Set(grant.getOIDCScopeFiltered(ctx.oidc.params.scope?ctx.oidc.requestParamOIDCScopes:source.scopes).split(' '));
        if(!renewed.has('offline_access')||(requiresEmail(brand)&&(!renewed.has('email')||!email))||
          (brand?.requiresAgeRange&&(!renewed.has('age_range')||!person.ageRange)))return undefined;
      }
      return {
        accountId: owner,
        async claims() {
          const group=source?.grantId&&signInGroup(registry,accounts,client,owner);
          return {
            ...(group?{xcenter_sign_in_group:group.name}:{}),
            sub:ctx.oidc.client?.subjectType==='public'?subjectFor(owner,client):owner,
            name: person.givenName + ' ' + person.surname, given_name: person.givenName,
            family_name: person.surname, preferred_username:person.username, age_range: person.ageRange,
            ...(person.verified?{xcenter_verified:true}:{}),
            ...(person.admin?{xcenter_admin:true}:{}),
            ...(person.hasPicture?{picture:issuer+'/v1/profile/avatar'}:{}),
            ...(email ? { email, email_verified: true } : {}),
          };
        },
      };
    },
  });
  // Only the loopback-bound application receives requests from the trusted reverse proxy.
  provider.proxy = true;
  provider.use(cancellationReturn);
  const bind=(...parts)=>createHmac('sha256',storageKey).update(JSON.stringify(parts)).digest('base64url');
  async function validSource(owner,choice){
    const source=await connectedGrant(owner,choice.client);
    if(!source||source.linked!==choice.grantId)return false;
    const sourceBrand=registry.brand(choice.client);
    return !requiresEmail(sourceBrand)||(source.grant.getOIDCScope().split(' ').includes('email')&&
      !!await grantedEmail(owner,accounts.identity(owner),source.linked,sourceBrand));
  }
  async function canResume(owner,client,grantId,scope){
    const requested=new Set(scope.split(' '));
    if(!requested.has('openid')||trustedScopes.some(s=>requested.has(s)))return false;
    const link=await connectedGrant(owner,client);
    if(!link||link.linked!==grantId)return false;
    const granted=new Set(link.grant.getOIDCScope().split(' '));
    if([...requested].some(s=>!granted.has(s)||s!=='openid'&&!accountPermissions.includes(s)))return false;
    const brand=registry.brand(client),person=accounts.identity(owner);
    if(!brand||brand.local||!person||brand.requiresAgeRange&&(!requested.has('age_range')||!person.ageRange))return false;
    if(requiresEmail(brand)&&!requested.has('email')||
        requested.has('email')&&!await grantedEmail(owner,person,grantId,brand))return false;
    if(requested.has('app_data')&&(applicationData?.requestsForOwner(owner,client)??[]).some(item=>!item.enabled))return false;
    return accounts.linkedGrant(owner,client)===grantId&&accounts.grantAllowed(owner,client,grantId)&&canUse(owner,client);
  }
  const overview=overviewSignIn({issuer,accounts,registry,provider,validSource,canResume});
  provider.on('grant.success',ctx=>{
    try{overview.exchanged(ctx);}catch{console.warn('signin_preview_unavailable');}
  });
  // Write a preference only after this issuer actually issues a code. A QR
  // approval (including app-only) must never enroll the initiating computer.
  provider.on('authorization.success',(ctx,out)=>{
    const consent=ctx.oidc.result?.consent;
    if(!out?.code||!consent?.rememberGroup)return;
    try{
      const active=accounts.current(ctx.req);
      const client=ctx.oidc.client.clientId;
      const group=signInGroup(registry,accounts,client,active?.owner);
      if(group?.enabled&&consent.rememberGroup===bind('group-save',active.hash,client,consent.grantId,group)&&
          accounts.linkedGrant(active.owner,client)===consent.grantId){
        accounts.signInGroups.remember(active.hash,group,client,consent.grantId);
        if(ctx.oidc.params.xid_preview==='1')overview.issuedCode(out.code,active,client,group,consent.grantId);
      }
    }catch{console.warn('signin_preference_unavailable');}
  });
  const sandboxEvents=new Map();
  function sandboxEvent(ctx,event){
    const client=ctx.oidc.client?.clientId;
    if(!client||!knownClient(client))return;
    if(!sandboxEvents.has(client)&&sandboxEvents.size>=512)sandboxEvents.delete(sandboxEvents.keys().next().value);
    const recent=sandboxEvents.get(client)??[];
    sandboxEvents.set(client,[{event,created:Date.now()},...recent.slice(0,19)]);
  }
  if(configuration.environment==='sandbox'){
    provider.on('authorization.success',ctx=>sandboxEvent(ctx,'Authorization completed'));
    provider.on('authorization.error',ctx=>sandboxEvent(ctx,'Authorization rejected'));
    provider.on('grant.success',ctx=>sandboxEvent(ctx,'Token request completed'));
    provider.on('grant.error',ctx=>sandboxEvent(ctx,'Token request rejected'));
  }
  provider.on('device_authorization.success',(ctx,result)=>{
    result.verification_uri=issuer+'/device';
    result.verification_uri_complete=issuer+'/device?code='+result.user_code;
    result.interval=5;
  });

  async function nativeDeviceId(code){
    const pending=await provider.DeviceCode.findByUserCode(code);
    return pending?.isValid&&!pending.accountId&&!pending.error&&!pending.inFlight?pending.jti:null;
  }
  const deviceStorage=new StorageAdapter('DeviceCode');
  async function interaction(req, res, path,native=null) {
    const method=native?(native.input?'POST':'GET'):req.method;
    const render=(res,content,status=200,...options)=>native
      ? native.respond({error:status===409?'The request expired or changed. Start again.':status===403?'This account cannot approve this request.':'Could not approve this sign-in. Check the request and try again.'},status===200?400:status)
      : html(res,content,status,...options);
    const failure=(status,error)=>native.respond({error},status);
    const nativeDeviceCode=native?.device&&await provider.DeviceCode.find(native.device,{ignoreSessionBinding:true});
    if(native?.device&&(!nativeDeviceCode?.isValid||nativeDeviceCode.inFlight||nativeDeviceCode.accountId||nativeDeviceCode.error)){
      return failure(409,'This device code expired or was already used.');
    }
    const scan=appApprovalPath.exec(path);
    const candidate=scan&&approvals.forScan(scan[1]);
    const remote=candidate&&!candidate.account?candidate:null;
    const unavailable=()=>render(res,'<h1>Sign-in request expired</h1><p>Return to the app and start again.</p>',400);
    if(scan&&(!remote||remote.result))return unavailable();
    let details;
    try { details = nativeDeviceCode??(remote?await provider.Interaction.find(remote.uid):await provider.interactionDetails(req,res)); }
    catch { return render(res, '<h1>Sign-in request expired</h1><p>Return to the app and start again.</p>', 400); }
    if(!details||details.result?.error||!remote&&!nativeDeviceCode&&path!=='/interaction/'+details.uid)return unavailable();
    const device=!!(details.deviceCode||nativeDeviceCode);
    const activeAccount=()=>native?(native.current()?native.active:null):
      ((remote||device)&&accounts.deviceBrowserSession?.(req,remote?path:undefined))||accounts.current(req);
    const nativeDevice=(remote||device)&&accounts.deviceBrowserSession?.(req,remote?path:undefined);
    const active=activeAccount();
    const person = active && accounts.identity(active.owner);
    const params=details.params;
    const delegated=!!(remote||nativeDeviceCode);
    const prompt=delegated?{name:'consent',details:{missingOIDCScope:String(params.scope??'').split(' ')}}:details.prompt;
    let deviceClaimed=false;
    const claimDevice=()=>{
      deviceClaimed=deviceStorage.nativeDevice(nativeDeviceCode.jti,'claim');
      return deviceClaimed;
    };
    const finish=async(result,options)=>{
      if(nativeDeviceCode){
        if(!activeAccount()||!deviceClaimed&&!claimDevice())return failure(409,'This device code expired or was already used.');
        const grant=result.consent&&await provider.Grant.find(result.consent.grantId);
        const scope=grant?.getOIDCScopeFiltered(new Set(String(params.scope??'').split(' ')));
        const completed=deviceStorage.nativeDevice(nativeDeviceCode.jti,'finish',result.error
          ?{error:result.error,errorDescription:result.error_description}
          :{accountId:active.owner,authTime:Math.floor(active.created/1000),grantId:result.consent.grantId,scope});
        return completed?native.respond({approved:!result.error}):failure(409,'This device code expired.');
      }
      if(!remote)return provider.interactionFinished(req,res,result,options);
      remote.result=result.error?result:{login:{accountId:active.owner,ts:Math.floor(active.created/1000),remember:false},...result};
      if(native)return native.respond({approved:!result.error});
      if(nativeDevice)return returnToNativeReview(res,nativeDevice.callbackScheme);
      if(result.error)return redirect('/devices');
      return render(res,'<h1>App sign-in approved</h1><p>Return to the device where you started.</p>'+
        '<a class="action" href="/devices">Done</a>',200,'',true);
    };
    const found = await provider.Client.find(params.client_id);
    const client = found && { client_id:found.clientId, client_name:found.clientName, host:new URL(found.redirectUris[0]).hostname };
    const callbackOrigin=found?.redirectUris.includes(params.redirect_uri)?new URL(params.redirect_uri).origin:'';
    if (!client||!knownClient(client.client_id)||remote&&(device||!callbackOrigin)) return render(res, '<h1>This app is unavailable</h1>', 404);
    const brand=registry?.brand(client.client_id);
    const scopes=new Set(String(params.scope??'').split(' '));
    const missing=new Set(prompt.details.missingOIDCScope??[]);
    const emailPolicy=appEmailPolicy(brand);
    const emailRules=emailPolicy.map(key=>emailRestrictionLabels[key]);
    const requiredEmail=requiresEmail(brand);
    const addEmailMessage='Add and verify an eligible address, then restart authorization from the app.';
    const addEmailLink='<a href="'+escape(issuer)+'/profile" target="_blank" rel="noopener noreferrer" class="action profile-action" aria-label="Open X-Center ID profile in a new tab">Open X-Center ID profile'+glyph('external')+'</a>';
    const requiredAge=!!brand?.requiresAgeRange;
    const choose=!native&&new URL(req.url,issuer).searchParams.get('choose')==='account';
    const chooser=path+'?choose=account';
    const signIn=(adding=false)=>'/signin?continue='+encodeURIComponent(path)+(adding?'&addAccount=1':'');
    const title=brand?.name??client.client_name??client.client_id;
    const redirect=(location)=>res.writeHead(303,{Location:location,'Cache-Control':'no-store'}).end();
    const accountRow=(selected,avatar)=>`<span class="avatar">${selected.hasPicture&&avatar?`<img alt="" src="${avatar}">`:glyph('user')}</span>
      <span class="account-text"><strong>${escape(selected.givenName)} ${escape(selected.surname)}</strong><span class="account-handle">@${escape(selected.username)}</span></span>
      <span aria-hidden="true">›</span>`;
    const accountPicker=person&&nativeDevice?`<span class="account-choice">${accountRow(person,null)}</span>`:person?`<a class="account-choice" href="${chooser}" aria-label="Switch account">${accountRow(person,'/account/avatar')}</a>`:'';
    const clientId=client.client_id;
    const group=signInGroup(registry,accounts,clientId,active?.owner);
    const groupView=disclosure(registry,group,clientId);
    const groupProof=group?bind('group-review',details.uid,clientId,active.hash,group):'';
    const groupPanel=view=>view?`<section class="context signin-group" aria-label="Shared sign-in">
      <strong>${glyph('link')}${escape(view.name)} sign-in group</strong>
      ${view.apps.length?'<p>Other apps in this group</p><ul>'+view.apps.map(app=>'<li><details><summary class="group-icon" aria-label="'+escape(app.name)+'">'+(app.iconUrl?'<img alt="" src="'+escape(app.iconUrl)+'">':glyph('records'))+'<span>'+escape(app.name)+'</span></summary></details></li>').join('')+'</ul>':''}
      <p>${view.enabled?'These apps can suggest your username on this device before sign-in.':'Shared sign-in is off for this group.'}
      Link each app separately to approve its permissions. ${view.enabled?'You can turn sharing off in Settings.':'You can turn sharing on in Settings.'}</p></section>`:'';
    const picked=slot=>bind('pick',details.uid,clientId,slot.hash);
    const query=native?new URLSearchParams():new URL(req.url,issuer).searchParams;
    const isBrowser=!delegated&&!device&&!nativeDevice;
    const explicitLogin=String(params.prompt??'').split(' ').includes('login')||params.max_age!==undefined;
    const selectGroup=isBrowser&&query.get('group')==='use';
    const alreadyPicked=active&&query.get('picked')===picked(active);
    const wasSignedIn=active&&active.created<=(prompt.details.startedAtMs??(details.iat??Infinity)*1000);
    const initialChoice=isBrowser&&!choose&&!query.has('qr')&&!query.has('cancel')&&!explicitLogin&&
      !alreadyPicked&&!details.lastSubmission?.login&&method==='GET';
    const fromCard=isBrowser&&!choose&&!selectGroup&&!explicitLogin&&!query.has('qr')&&!query.has('cancel')&&
      !alreadyPicked&&method==='GET'&&!!params.xid_choice;
    if(initialChoice&&params.xid_choice==='switch'&&active)return redirect(chooser+'&isolated=1');
    const chosen=fromCard?await overview.selection({req,params,uid:details.uid,origin:callbackOrigin,client:clientId}):null;
    if(chosen&&active?.hash!==chosen.slot.hash){
      if(!wasSignedIn||!accounts.activateBrowserAccount(req,res,chosen.slot.slot))return redirect(chooser);
      return redirect(path);
    }
    if(!chosen&&(selectGroup||initialChoice)){
      if(selectGroup&&(method!=='POST'||req.headers.origin!==issuer))return unavailable();
      const input=selectGroup?await form(req).catch(()=>null):null;
      const hint=await rememberedAccount({accounts,registry,req,client:clientId,validSource});
      const selected=hint&&accounts.identity(hint.slot.owner);
      if(hint&&selected){
        const {slot,choice,group:savedGroup}=hint;
        const proof=bind('group-use',details.uid,clientId,slot.hash,choice,savedGroup);
        if(selectGroup){
          if(input?.get('choice')!==proof||!accounts.activateBrowserAccount(req,res,slot.slot))return unavailable();
          return redirect(path+'?picked='+picked(slot));
        }
        // A fresh passkey sign-in or Add account always wins over a remembered choice.
        if(!active||active.hash===slot.hash||wasSignedIn){
          return render(res,`<h1>Are you @${escape(selected.username)}?</h1>
            <p>Continue to ${escape(title)} with this account.</p>
            <a class="account-choice" href="${chooser}" aria-label="Switch account">${accountRow(selected,'/account/switcher/avatar/'+slot.slot)}</a>
            ${groupPanel(disclosure(registry,savedGroup,clientId))}
            <form method="post" action="${path}?group=use" class="group-actions">
              <button class="action" name="choice" value="${proof}">${accounts.linkedGrant(slot.owner,clientId)?'Use this account':'Link app'}</button>
              <a class="device-back" href="${chooser}">Switch account</a>
              <button formaction="${path}?cancel=1" name="action" value="deny">Cancel</button>
            </form>`,200,callbackOrigin,true);
        }
      }else if(selectGroup)return unavailable();
      else if(wasSignedIn&&
          (group&&!group.enabled||accounts.signInGroups?.any(active.hash))){
        // Never preselect the last group's identity for an unrelated sign-in.
        return redirect(chooser+'&isolated=1');
      }
    }
    if(choose&&!nativeDevice){
      if(req.method==='POST'){
        if(req.headers.origin!==issuer)return render(res,'<h1>Could not verify the request</h1>',403);
        let input;
        try{input=await form(req);}catch{return render(res,'<h1>Invalid request</h1>',400);}
        const slot=input.get('slot');
        const chosen=accounts.signedInSlots?.(req).find(item=>item.slot===Number(slot));
        if(!/^[012]$/.test(slot??'')||!accounts.activateBrowserAccount?.(req,res,Number(slot))){
          return render(res,'<h1>Account unavailable</h1><p>Choose a signed-in account or add another.</p>',409);
        }
        return redirect(isBrowser&&chosen?path+'?picked='+picked(chosen):path);
      }
      if(req.method!=='GET')return render(res,'<h1>Method unavailable</h1>',405);
      const saved=accounts.browserAccountOptions?.(req)??{accounts:[],canAdd:true};
      const rows=saved.accounts.map(item=>`<button class="account-choice" name="slot" value="${item.slot}"${item.current?' aria-current="true"':''}>
        ${accountRow(item,'/account/switcher/avatar/'+item.slot)}</button>`).join('');
      return render(res,`<h1>Choose your account</h1><p>Select an account to continue to ${escape(title)}.</p>
        <form action="${chooser}" method="post" class="account-choices">${rows}</form>
        <div class="account-actions">${saved.canAdd?`<a class="action" href="${escape(signIn(true))}">Add another account</a>`:''}
        ${query.has('isolated')?'<form action="'+path+'?cancel=1" method="post"><button name="action" value="deny">Cancel</button></form>':'<a class="device-back" href="'+path+'">Back</a>'}</div>`,200,callbackOrigin,true);
    }
    const reviewProof=remote&&active&&createHmac('sha256',storageKey)
      .update(JSON.stringify(['qr-review',remote.key,active.owner,active.hash])).digest('base64url');
    const existingApproval=!delegated&&approvals.forInteraction(details.uid);
    // The initiating browser may cancel before a user has signed in, including
    // while showing a QR code. A scanner cannot redirect the initiating app.
    if(!delegated&&query.get('cancel')==='1'){
      if(method!=='POST'||req.headers.origin!==issuer)return render(res,'<h1>Could not verify the request</h1>',403);
      const input=await form(req).catch(()=>null);
      if(!input||input.getAll('action').length!==1||input.get('action')!=='deny')return render(res,'<h1>Invalid request</h1>',400);
      const pending=approvals.forInteraction(details.uid);
      if(pending?.processing||pending?.result)return unavailable();
      if(pending)approvals.remove(pending);
      return finish(userCanceled,{mergeWithLastSubmission:false});
    }
    if(!remote&&query.get('qr')==='info'&&req.method==='GET'){
      return approvalJson(res,{name:title,icon:brand?.iconUrl??null,canApproveRemotely:!device&&!!callbackOrigin});
    }
    if(!remote&&query.get('qr')==='start'&&!device&&callbackOrigin){
      if(req.method==='GET')return redirect(signIn(!!person)+'&qr=1');
      if(req.method!=='POST'||req.headers.origin!==issuer)return approvalJson(res,{error:'Invalid sign-in request.'},403);
      const entry=approvals.start(details);
      return entry?approvalJson(res,approvalDetails(issuer,'/app-approval/',entry)):
        approvalJson(res,{error:'Could not start QR sign-in. Try again.'},429);
    }
    if(!remote&&query.get('qr')==='status'&&req.method==='GET'){
      const state=existingApproval?.result?'ready':existingApproval?'waiting':'expired';
      return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({state}));
    }
    if(!remote&&query.get('qr')==='finish'){
      if(req.method!=='POST'||req.headers.origin!==issuer||!existingApproval?.result)return unavailable();
      const {result}=existingApproval;
      if(result.login&&(!accounts.available(result.login.accountId)||!canUse(result.login.accountId,client.client_id)||
        !accounts.grantAllowed(result.login.accountId,client.client_id,result.consent.grantId))){
        approvals.remove(existingApproval);
        return finish({error:'access_denied',error_description:'App authorization changed.'},{mergeWithLastSubmission:false});
      }
      const pickup=await form(req).catch(()=>null);
      if(!pickup||approvals.forInteraction(details.uid)!==existingApproval)return unavailable();
      if(existingApproval.saveAccount&&pickup.get('save_account')!=='no'&&!accounts.finishApprovedSignIn(req,res,existingApproval.saveAccount)){
        return render(res,'<h1>Could not add this account</h1><p>The app can still sign in without saving this account on this device.</p><form method="post"><button name="save_account" value="no">Continue to the app only</button></form>',409,callbackOrigin,true);
      }
      approvals.remove(existingApproval);
      return finish(result,{mergeWithLastSubmission:false});
    }
    if(!person)return native?failure(401,'Sign in to the X-Center ID app first.'):redirect(signIn());
    if(delegated&&String(params.prompt??'').split(' ').includes('login')&&active.created/1000<(details.iat??0))return native?failure(403,'This app requires a fresh sign-in. Sign in again before approving.'):redirect(signIn(true));
    if(delegated&&params.max_age!==undefined&&(Number(params.max_age)===0?active.created/1000<(details.iat??0):Date.now()/1000-active.created/1000>=Number(params.max_age)))return native?failure(403,'This app requires a fresh sign-in. Sign in again before approving.'):redirect(signIn(true));
    if(existingApproval){
      if(existingApproval.processing)return render(res,'<h1>Approval in progress</h1><p>Wait for the other device and reload.</p>',409);
      approvals.remove(existingApproval);
    }
    if(!delegated&&req.method==='GET'&&(prompt.name==='login'||details.session?.accountId!==active.owner)){
      const authTime=Math.floor(active.created/1000);
      const wantsFresh=String(params.prompt??'').split(' ').includes('login')&&authTime<(details.iat??0);
      const expired=params.max_age!==undefined&&(Number(params.max_age)===0?authTime<(details.iat??0):Date.now()/1000-authTime>=Number(params.max_age));
      if(wantsFresh||expired)return redirect(signIn(true));
      await finish({login:{accountId:active.owner,ts:authTime}},{mergeWithLastSubmission:false});
      return;
    }
    if(!delegated&&req.method==='POST'&&details.session?.accountId!==active.owner){
      return render(res,`<h1>The signed-in account changed</h1><p><a href="${path}">Review this authorization again</a></p>`,409,callbackOrigin);
    }
    if(!canUse(active.owner,client.client_id)){
      if(native)return failure(403,'You don’t have permission to use this private app.');
      if(remote)return render(res,`<h1>You don’t have permission to use this app</h1><p>${escape(title)} is private. Switch to an account with access.</p>${accountPicker}`,403,'',true);
      const access=registry.access(active.owner,client.client_id);
      if(req.method==='POST'){
        if(req.headers.origin!==issuer)return render(res,'<h1>Could not verify the request</h1>',403);
        let input;
        try{input=await form(req);}catch{return render(res,'<h1>Invalid request</h1>',400);}
        if(input.get('action')==='request'&&access.canRequest&&activeAccount()?.owner===active.owner){
          if(!registry.requestAccess(active.owner,client.client_id))return render(res,'<h1>Request unavailable</h1>',409);
          return render(res,`<h1>Access requested</h1><p>Return to the app after its developer approves your request.</p>${accountPicker}<p><a href="/dashboard">Open dashboard</a></p>`,200,callbackOrigin,true);
        }
        if(input.get('action')==='deny'){
          await finish({error:'access_denied',error_description:"You don't have permission to use this app."},{mergeWithLastSubmission:false});
          return;
        }
        return render(res,'<h1>Invalid request</h1>',400);
      }
      if(req.method!=='GET')return render(res,'<h1>Method unavailable</h1>',405);
      return render(res,`<h1>You don’t have permission to use this app</h1><p>${escape(title)} is private.</p>${accountPicker}
        <form method="post">${access.pending?'<p>Your access request is pending.</p>':access.canRequest?'<button name="action" value="request">Request access</button>':''}
        <button name="action" value="deny">Return to app</button></form>`,200,callbackOrigin,true);
    }
    const linked=accounts.linkedGrant(active.owner,client.client_id);
    const existingGrant=linked&&await provider.Grant.find(linked);
    const existingScopes=new Set(existingGrant?.getOIDCScope().split(' '));
    const sharedEmail=linked&&(!existingGrant||existingScopes.has('email'))?await grantedEmail(active.owner,person,linked,brand):undefined;
    const explicitConsent=String(params.prompt??'').split(' ').includes('consent');
    const selectableEmails=eligibleEmails(person,emailPolicy);
    const offerPrimary=!!mail&&permitsAppEmail(emailPolicy,'primary');
    const offerMasked=!!(mail?.maskedAvailable||mail?.premiumAvailable&&accounts.premiumEligible(active.owner))&&permitsAppEmail(emailPolicy,'masked');
    const chooseEmail=scopes.has('email')&&(!linked||requiredEmail&&!sharedEmail);
    const hasEmailChoice=!!(sharedEmail||offerPrimary||offerMasked||selectableEmails.length);
    const emailUnavailable=requiredEmail&&(!scopes.has('email')||!sharedEmail&&!hasEmailChoice);
    const needsEmailSelection=requiredEmail&&chooseEmail&&!emailUnavailable;
    const emailBanner=requiredEmail?`<section class="email-banner"${emailUnavailable?' data-blocked':''}>
      ${glyph('mail')}<div><h2>${emailUnavailable?'No eligible email address':'Email required by this app'}</h2>
      ${emailRules.length?`<div class="email-requirements">${emailRules.map(rule=>'<span>'+escape(rule)+'</span>').join('')}</div>`:''}
      ${emailUnavailable?`<p>${escape(addEmailMessage)}</p>${addEmailLink}`:''}</div></section>`:'';
    const showAge=scopes.has('age_range')&&(missing.has('age_range')||!existingGrant||explicitConsent||requiredAge&&!existingScopes.has('age_range'));
    const appData=scopes.has('app_data');
    const ownsStorage=appData;
    const showFriends=scopes.has('friends')&&(missing.has('friends')||explicitConsent);
    const requestTrusted=trustedScopes.filter(scope=>scopes.has(scope));
    const showTrusted=registry?.trustedAdministration?.(client.client_id)
      ? trustedScopes.filter(scope=>scopes.has(scope)||existingScopes.has(scope)) : [];
    if(!canRequestTrusted(client.client_id,scopes)){
      if(native)return failure(403,trustError);
      if(req.method==='GET'||req.headers.origin===issuer){
        await finish({error:'invalid_scope',error_description:trustError},{mergeWithLastSubmission:false});
        return;
      }
      return render(res,'<h1>Could not verify the request</h1>',403);
    }
    if(delegated&&((requiredEmail&&!scopes.has('email'))||(requiredAge&&!scopes.has('age_range')))){
      return render(res,'<h1>The app is missing a required permission</h1>',400);
    }
    const requestedFileScopes=fileScopes.filter(scope=>scopes.has(scope));
    const previouslyAllowed=scope=>existingScopes.has(scope);
    const showOffline=scopes.has('offline_access')&&(missing.has('offline_access')||explicitConsent);
    if (method === 'POST') {
      if (!native&&req.headers.origin !== issuer) return render(res,'<h1>Could not verify the request</h1>',403);
      let input;
      try {
        if(!native)input=await form(req);
        else {
          input=new URLSearchParams({action:native.input.action});
          for(const key of ['email','save_account','confirm-unsecure'])if(typeof native.input[key]==='string')input.set(key,native.input[key]);
          for(const key of ['permission','data-permission','confirm-permission']){
            if(!Array.isArray(native.input[key]))continue;
            for(const value of native.input[key])if(typeof value==='string')input.append(key,value);
          }
        }
      } catch { return render(res,'<h1>Invalid request</h1>',400); }
      if(remote&&(!native&&input.get('review_proof')!==reviewProof||!approvals.pending(remote)))return render(res,'<h1>Approval could not be confirmed</h1><p>Start again from the original device.</p>',409,callbackOrigin,true);
      if(input.getAll('action').length!==1||!['approve','deny'].includes(input.get('action')))return render(res,'<h1>Choose how to proceed</h1>',422);
      if (input.get('action') === 'deny') {
        await finish(userCanceled,{mergeWithLastSubmission:false});
        return;
      }
      if (prompt.name !== 'consent' || !delegated&&details.session?.accountId !== active.owner || activeAccount()?.owner!==active.owner || !canUse(active.owner,client.client_id)) {
        return render(res,'<h1>The signed-in account changed</h1><p>Start again from the app.</p>',409);
      }
      const latestGroup=signInGroup(registry,accounts,clientId,active.owner);
      const currentProof=latestGroup?bind('group-review',details.uid,clientId,active.hash,latestGroup):'';
      if((native?native.groupProof:input.get('group_review')??'')!==groupProof||groupProof!==currentProof){
        return render(res,'<h1>Sign-in group changed</h1><p>Review the request again before continuing.</p>',409);
      }
      if(emailUnavailable)return native?native.respond({error:addEmailMessage},409):
        render(res,'<h1>Email permission unavailable</h1>'+emailBanner,409,callbackOrigin,true);
      const selected=chooseEmail?input.get('email'):null;
      if(requiredEmail&&chooseEmail&&(!selected||selected==='current'&&!sharedEmail))return render(res,'<h1>Choose an email address</h1><p>This app requires this info to work. Go back to choose an address, or cancel the request.</p>',400);
      if(selected&&!['current','primary','masked','premium'].includes(selected)&&!selectableEmails.some(item=>item.address===selected)||
        selected==='primary'&&!offerPrimary||['masked','premium'].includes(selected)&&!offerMasked)
        return native?native.respond({error:'Choose an eligible email address.'},422):render(res,'<h1>Choose an eligible email address</h1><p>Go back and select an address accepted by this app.</p>',422);
      const selectedPermissions=new Set(input.getAll('permission'));
      if(!canRequestTrusted(client.client_id,scopes))return render(res,'<h1>Administrative app access changed</h1>',403);
      const confirmed=new Set(input.getAll('confirm-permission'));
      if(sensitiveScopes.some(scope=>scopes.has(scope)&&selectedPermissions.has(scope)&&!existingScopes.has(scope)&&!confirmed.has(scope))){
        return render(res,'<h1>Confirm sensitive permissions</h1><p>Go back to confirm the permission or leave it turned off.</p>',400);
      }
      if(nativeDeviceCode&&!claimDevice())return failure(409,'This device code expired or was already used.');
      if(remote)remote.processing=true;
      try{
        const eligible = accounts.premiumEligible(active.owner);
        const premium = (selected === 'premium'||selected==='masked') && eligible && mail?.premiumAvailable ? mail?.premiumAlias(active.owner,client.client_id) : null;
        if(selected === 'premium' && !premium) return render(res,'<h1>Premium Hide My Email is unavailable</h1>',409);
        const alias = selected === 'masked' && !premium && !(eligible&&mail?.premiumAvailable) ? mail?.alias(active.owner,client.client_id) : null;
        if (selected === 'masked' && !alias && !premium) return render(res,'<h1>Hide My Email is unavailable</h1>',409);
        if(selected==='primary'&&!mail)return render(res,'<h1>Select a verified address</h1>',400);
        const primary=selected==='primary';
        const email = selected==='current'?sharedEmail:premium || alias || (primary?person.username+('@'+mailboxHost):selected);
        if (selected!=='current' && email && !alias && !premium && !primary && !person.emails.some(({address}) => address === email)) return render(res,'<h1>Select a verified address</h1>',400);
        if(appData&&brand?.local&&input.get('confirm-unsecure')!=='yes')return render(res,'<h1>Confirm unsecure app access</h1><p>Confirm the warning in the authorization form.</p>',400);
        const dataChanged=appData&&applicationData?.authorize(active.owner,client.client_id,input.getAll('data-permission'));
        const trustedAllowed=requestTrusted.filter(scope=>selectedPermissions.has(scope));
        const fileAllowed=requestedFileScopes.filter(scope=>selectedPermissions.has(scope));
        const fileDenied=requestedFileScopes.filter(scope=>!selectedPermissions.has(scope));
        const keepSession=showOffline&&input.getAll('permission').includes('offline_access');
        const shareFriends=showFriends&&input.getAll('permission').includes('friends');
        const ageAllowed=scopes.has('age_range')&&showAge&&(requiredAge||input.getAll('permission').includes('age_range'));
        const allowed=['openid','profile',...fileAllowed,...trustedAllowed,...(ageAllowed?['age_range']:[]),...(appData?['app_data']:[]),...(shareFriends?['friends']:[]),...(keepSession?['offline_access']:[]),...(email||scopes.has('email')&&sharedEmail&&(!existingGrant||requiredEmail)?['email']:[])];
        const denied=[...fileDenied,...requestTrusted.filter(scope=>!selectedPermissions.has(scope)),...(showAge&&!ageAllowed?['age_range']:[]),...((chooseEmail&&!email||linked&&scopes.has('email')&&!existingScopes.has('email')&&!allowed.includes('email'))?['email']:[]),...(showFriends&&!shareFriends?['friends']:[]),...(showOffline&&!keepSession?['offline_access']:[])];
        // A replacement address must never revive tokens issued for the earlier address.
        const replacing=!!(linked&&chooseEmail&&email&&selected!=='current');
        let grant=existingGrant;
        if(replacing&&existingGrant){
          const replacement=randomBytes(32).toString('base64url');
          if(!grantStorage.copyGrant(linked,replacement,active.owner,client.client_id))throw new Error('App grant changed');
          grant=await provider.Grant.find(replacement);
          if(!grant)throw new Error('App grant expired');
        }
        grant??=new provider.Grant({accountId:active.owner,clientId:client.client_id});
        approveScopes(grant, allowed);
        if(denied.length)grant.rejectOIDCScope(denied);
        const grantId = await grant.save();
        if (email && selected!=='current') await selections.upsert(grantId,premium||alias ? { privateAddress:email, client:client.client_id } : primary?{primary:true,address:email}:{email});
        else if(sharedEmail&&linked!==grantId) {
          const selection=await selections.find(linked);
          if(selection)await selections.upsert(grantId,selection);
        }
        const superseded=accounts.rememberApp(active.owner,client.client_id,client.client_name ?? client.client_id,grantId,replacing?linked:undefined);
        for(const id of superseded??[]){
          await revokeGrant(id);
          await selections.destroy(id);
        }
        const after=grant.getOIDCScope().split(' ');
        const scopeChanged=after.length!==existingScopes.size||after.some(scope=>!existingScopes.has(scope));
        if(!linked)notify(active.owner,client.client_id,'linked',{added:after});
        else if(dataChanged||scopeChanged||email&&email!==sharedEmail)notify(active.owner,client.client_id,'permissions',{
          added:after.filter(scope=>!existingScopes.has(scope)),removed:[...existingScopes].filter(scope=>!after.includes(scope)),sharedData:!!dataChanged,
        });
        if(remote&&input.get('save_account')==='yes')remote.saveAccount={owner:active.owner,source:active.hash};
        const rememberGroup=isBrowser&&group?.enabled?bind('group-save',active.hash,clientId,grantId,group):null;
        await finish({ consent:{ grantId,...(rememberGroup?{rememberGroup}:{}) } });
        return;
      }finally{
        if(remote)remote.processing=false;
        if(deviceClaimed)deviceStorage.nativeDevice(nativeDeviceCode.jti,'release');
      }
    }
    if (method !== 'GET') return render(res,'<h1>Method unavailable</h1>',405);
    const personBadges=[person.verified&&'<span class="badge">✓ Verified profile</span>',person.admin&&'<span class="badge">◆ Administrator</span>'].filter(Boolean).join('');
    const badgeRow=content=>content?'<div class="badge-row">'+content+'</div>':'';
    const visual=client.client_id.startsWith('notes-')||client.client_id.startsWith('places-')?'notes':client.client_id.startsWith('trips-')?'trips':null;
    const developer=brand?.owner&&accounts.identity(brand.owner);
    const developerProfile=brand?.owner?registry.developer(brand.owner):null;
    const developerName=developerProfile?.name||brand?.developerName||developer?.username||'X-Center';
    const describeScope=scope=>{
      const permission=filePermissions[scope]??trustedPermissions[scope];
      if(!['tracked_read','tracked_write'].includes(scope))return permission;
      const names=(applicationData?.trackingTargets?.(active.owner,client.client_id)??[])
        .filter(row=>scope==='tracked_read'||row.mode==='write').map(row=>native?row.label:escape(row.label));
      return [permission[0],permission[1]+(names.length?' Selected sources — '+names.join(', '):' No sources selected yet.')];
    };
    const incremental=!!existingGrant;
    const requiredNote='This app requires this info to work.';
    const fixed=(icon,label,note='')=>`<li><div class="permission-toggle permission-fixed">${glyph(icon)}<span>${label}${note?`<small>${note}</small>`:''}</span><span class="permission-check" role="img" aria-label="Allowed">✓</span></div></li>`;
    const sources = new Map();
    for (const item of appData ? applicationData?.requestsForOwner(active.owner,client.client_id) ?? [] : []) {
      if (!sources.has(item.source)) sources.set(item.source, []);
      sources.get(item.source).push(item);
    }
    if(native){
      const permissions=[{label:'Account ID, name, username and profile photo',fixed:true,enabled:true}];
      const scopeRow=(key,label,description='',fixed=false,enabled=previouslyAllowed(key))=>
        ({key,label,description,fixed,enabled,sensitive:!fixed&&sensitiveScopes.includes(key)&&!previouslyAllowed(key)});
      if(showAge||previouslyAllowed('age_range'))permissions.push(scopeRow('age_range','Age range',requiredAge?requiredNote:'',requiredAge||!showAge,requiredAge||previouslyAllowed('age_range')));
      if(showFriends||previouslyAllowed('friends'))permissions.push(scopeRow('friends','Friends list','Share accepted friends and identify those who already use this app.',!showFriends));
      if(showOffline||previouslyAllowed('offline_access'))permissions.push(scopeRow('offline_access','Stay signed in','Let this app renew your session while you use it.',!showOffline,previouslyAllowed('offline_access')||!incremental));
      for(const scope of [...fileScopes,...showTrusted]){
        if(scopes.has(scope)||previouslyAllowed(scope))permissions.push(scopeRow(scope,...describeScope(scope),!scopes.has(scope)));
      }
      if(ownsStorage)permissions.push({label:'Private app storage',description:'This app can save and access your records in its own storage.',fixed:true,enabled:true});
      const emailChoices=chooseEmail?[
        ...(!requiredEmail?[{value:'',label:'Do not share an email address'}]:[]),
        ...(offerPrimary?[{value:'primary',label:person.username+('@'+mailboxHost)}]:[]),
        ...(offerMasked?[{value:'masked',label:'Hide My Email'}]:[]),
        ...selectableEmails.map(({address})=>({value:address,label:address})),
      ]:null;
      native.review.groupProof=groupProof;
      return native.respond({signInGroup:groupView,kind:device?'device':'app',name:title,description:brand?.description,icon:brand?.iconUrl,
        developer:developerName,host:client.host,username:person.username,verified:!!brand?.verified,linked:incremental,
        permissions,emailChoices,sharedEmail,emailRequired:requiredEmail,emailRules,blocked:emailUnavailable||requiredEmail&&chooseEmail&&!emailChoices?.length,
        saveAccount:!!remote,unsecure:!!brand?.local,unsecureConfirmation:!!(appData&&brand?.local),
        sources:[...sources].map(([source,items])=>({
          name:registry.publicDetails(source)?.name??source,icon:registry.brand(source)?.iconUrl,linked:items[0].linked,
          permissions:items.map(item=>({key:source+'/'+item.collection,label:item.label,description:item.description,
            enabled:!!item.enabled})),
        })),
      });
    }
    const sourceSections = [...sources].map(([source, items]) => {
      const profile = registry.brand(source);
      const name = profile?.name ?? registry.publicDetails(source)?.name ?? source;
      const icon = profile?.icon
        ? `<img alt="" class="source-icon" src="${escape(profile.iconUrl??'data:image/png;base64,'+profile.icon)}">`
        : `<span class="source-icon" aria-hidden="true">${escape(name.slice(0,2).toUpperCase())}</span>`;
      const title = `<h2 class="source-heading">${icon}${escape(name)}</h2>`;
      const access = items[0].linked ? `<ul class="permission-list">${items.map(item => {
        const checked = item.enabled;
        const label = escape(item.label);
        return `<li><label class="permission-toggle">${glyph(Object.hasOwn(iconPaths,item.icon)?item.icon:'records')}<span>${label}<small>${item.description?escape(item.description)+' · ':''}Read ${escape(item.collection)}</small></span>
          <input type="checkbox" role="switch" name="data-permission" value="${escape(source+'/'+item.collection)}" aria-label="${label}"${checked?' checked':''}></label></li>`;
      }).join('')}</ul>` : '<p>Access declined. Link this app to your account first.</p>';
      return `<section class="source-permissions">${title}${access}</section>`;
    }).join('');
    const needsConfirmation=sensitiveScopes.filter(scope=>scopes.has(scope)&&!previouslyAllowed(scope));
    const scriptNonce=needsConfirmation.length||needsEmailSelection?randomBytes(18).toString('base64'):'';
    function permissionRow(scope,icon,[label,description]){
      if(!scopes.has(scope))return fixed(icon,label,description);
      const sensitive=needsConfirmation.includes(scope);
      return `<li><label class="permission-toggle">${glyph(icon)}<span>${label}<small>${description}</small></span><input type="checkbox" role="switch" name="permission" value="${scope}" aria-label="${label}"${previouslyAllowed(scope)?' checked':''}${sensitive?' data-confirm-permission':''}></label></li>
        ${sensitive?`<li id="confirm-${scope}"><label><input type="checkbox" name="confirm-permission" value="${scope}">Confirm access to ${label.toLowerCase()}.</label></li>`:''}`;
    }
    const confirmationDialog=needsConfirmation.length?`<dialog class="permission-confirmation" aria-labelledby="permission-confirm-title" aria-describedby="permission-confirm-description">
        <span class="warning-icon" aria-hidden="true">!</span><h2 id="permission-confirm-title"></h2>
        <p id="permission-confirm-description"></p>
        <button type="button" data-cancel autofocus>Cancel</button><button type="button" data-allow>Allow access</button>
      </dialog>
      <script nonce="${scriptNonce}">
        const dialog = document.querySelector('.permission-confirmation');
        if (typeof dialog.showModal === 'function') {
          for (const toggle of document.querySelectorAll('[data-confirm-permission]')) {
            const fallback = document.getElementById('confirm-' + toggle.value);
            const confirmed = fallback.querySelector('input');
            fallback.style.display = 'none';
            toggle.addEventListener('change', () => {
              confirmed.checked = false;
              if (!toggle.checked) return;
              toggle.checked = false;
              dialog.querySelector('h2').textContent = toggle.getAttribute('aria-label') + '?';
              dialog.querySelector('p').textContent = toggle.closest('label').querySelector('small').textContent;
              dialog.querySelector('[data-allow]').onclick = () => {
                confirmed.checked = true;
                toggle.checked = true;
                dialog.close();
              };
              dialog.showModal();
            });
          }
          dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
        }
      </script>`:'';
    const emailSelectionScript=needsEmailSelection?`<script nonce="${scriptNonce}">
      {
        const form = document.querySelector('[data-email-selection]');
        const approve = form.querySelector('button[value="approve"]');
        const update = () => { approve.disabled = !form.querySelector('input[name="email"]:checked'); };
        form.addEventListener('change', update);
        window.addEventListener('pageshow', update);
        update();
      }
    </script>`:'';
    return render(res,`<div class="connection" aria-hidden="true">
      <span class="avatar">${person.hasPicture?'<img alt="" src="/account/avatar">':glyph('user')}</span>${glyph('link')}
      <span class="avatar">${brand?.icon?`<img alt="" src="${escape(brand.iconUrl??'data:image/png;base64,'+brand.icon)}">`:visual?glyph(visual):glyph('records')}</span></div>
      <h1>${incremental?'Authorize logging back into '+escape(title)+'?':'Link '+escape(title)+' to X-Center ID'}</h1>
      ${device||remote?'<p>You’re approving sign-in on your other device. Continue only if you started the request.</p>':''}
      ${remote&&!nativeDevice&&!native
        ?'<p><a class="action" href="'+escape(
          'xcenter-id://open?url='+encodeURIComponent(issuer+path)
        )+'">Open in X-Center ID</a></p>'
        :''}
      ${incremental?`<p>${escape(title)} is already linked to your X-Center ID. Review its permissions before continuing.</p>`:''}
      ${brand?.description?`<p>${escape(brand.description)}</p>`:''}
      ${brand?.local?'<p role="alert">Unsecure app. Its hosting domain has not been verified. Continue only if you trust this installation.</p>':''}
      ${brand?.verified?badgeRow('<span class="badge">✓ Verified app</span>'):''}
      <div class="identity-contexts">
        <section class="context" aria-label="App developer"><small>App developer</small>
          <strong>${escape(developerName)}</strong><div>${escape(client.host)}</div>
          ${developerProfile?.status==='verified'?badgeRow('<span class="badge">✓ Verified developer</span>'):''}
        </section>
        <section class="context" aria-label="Signing in as"><small>Signing in as</small>
          ${accountPicker}${badgeRow(personBadges)}
        </section>
      </div>
      ${groupPanel(groupView)}
      <form method="post"${needsEmailSelection?' data-email-selection':''}>${groupProof?'<input type="hidden" name="group_review" value="'+groupProof+'">':''}${remote?`<input type="hidden" name="review_proof" value="${reviewProof}"><ul class="permission-list"><li><label class="permission-toggle">${glyph('id')}<span>Also sign in on the original device<small>Keep this X-Center ID on the device that started the request. Leave off to sign in to the app only.</small></span><input type="checkbox" role="switch" name="save_account" value="yes"></label></li></ul>`:''}<h2>Permissions</h2>
      <ul class="permission-list">
        ${fixed('id','Account ID, name, username and profile photo',requiredNote)}
        ${showAge&&!requiredAge?`<li><label class="permission-toggle">${glyph('age')}<span>Age range</span><input aria-label="Age range" type="checkbox" role="switch" name="permission" value="age_range"${existingScopes.has('age_range')?' checked':''}></label></li>`:''}
        ${requiredAge||!showAge&&existingScopes.has('age_range')?fixed('age','Age range',requiredAge?requiredNote:''):''}
        ${showFriends?`<li><label class="permission-toggle">${glyph('user')}<span>Friends list<small>Share accepted friends and identify those who already use this app.</small></span><input type="checkbox" role="switch" name="permission" value="friends" aria-label="Friends list"${existingScopes.has('friends')?' checked':''}></label></li>`:existingScopes.has('friends')?fixed('user','Friends list'):''}
        ${showOffline?`<li><label class="permission-toggle">${glyph('id')}<span>Stay signed in<small>Let this app renew your session while you use it.</small></span><input type="checkbox" role="switch" name="permission" value="offline_access" aria-label="Stay signed in"${existingScopes.has('offline_access')||!incremental?' checked':''}></label></li>`:existingScopes.has('offline_access')?fixed('id','Stay signed in'):''}
        ${fileScopes.filter(scope=>scopes.has(scope)||previouslyAllowed(scope)).map(scope=>permissionRow(scope,'records',describeScope(scope))).join('')}
        ${ownsStorage?fixed('records','Private app storage','This app can save and access your records in its own storage.'):''}
        ${!chooseEmail&&sharedEmail?fixed('mail','Email address',escape(sharedEmail)+(requiredEmail?` · ${requiredNote}`:'')):''}
      </ul>
      ${showTrusted.length?`<h2>Administrative App Permissions</h2><ul class="permission-list">${showTrusted.map(scope=>permissionRow(scope,'id',trustedPermissions[scope])).join('')}</ul>`:''}
      ${appData&&brand?.local?'<p role="alert">Granting data access shares records with an unsecure app.</p><label><input type="checkbox" name="confirm-unsecure" value="yes">I understand the risk of granting this app access.</label>':''}
      ${sourceSections}
      <p>You can review app access in X-Center ID.</p>
      ${emailBanner}
      ${chooseEmail&&!emailUnavailable ? `<fieldset><legend>Email address to share</legend>
      ${requiredEmail?'':`<label><input type="radio" name="email" value=""${sharedEmail?'':' checked'}>Do not share an email address</label>`}
      ${sharedEmail?`<label><input type="radio" name="email" value="current" checked>Keep sharing ${escape(sharedEmail)}</label>`:''}
      ${offerPrimary?`<label><input type="radio" name="email" value="primary"${needsEmailSelection?' required':''}>X-Center ID · ${escape(person.username)}@${mailboxHost}</label>`:''}
      ${offerMasked?`<label><input type="radio" name="email" value="masked"${needsEmailSelection?' required':''}>Hide My Email</label>`:''}
      ${selectableEmails.map(({address}) => `<label><input type="radio" name="email" value="${escape(address)}"${needsEmailSelection?' required':''}>${escape(address)}</label>`).join('')}
      </fieldset>` : ''}
      <button name="action" value="approve"${emailUnavailable?' disabled':''}>${incremental?(missing.size||explicitConsent?'Authorize selected permissions':'Authorize sign-in'):'Link app'}</button><button name="action" value="deny" formnovalidate>Cancel</button></form>${confirmationDialog}${emailSelectionScript}`,200,callbackOrigin,true,scriptNonce);
  }

  async function activeGrant(access) {
    if(!canUse(access.accountId,access.clientId)||!accounts.grantAllowed(access.accountId,access.clientId,access.grantId))return null;
    const brand=registry?.brand(access.clientId);
    if(requiresEmail(brand)&&(!access.scope?.split(' ').includes('email')||
      !await grantedEmail(access.accountId,accounts.identity(access.accountId),access.grantId,brand)))return null;
    return provider.Grant.find(access.grantId);
  }

  async function connectedGrant(owner,client) {
    const linked=accounts.linkedGrant(owner,client);
    const grant=linked&&knownClient(client)&&canUse(owner,client)&&accounts.grantAllowed(owner,client,linked)&&await provider.Grant.find(linked);
    if(!grant||grant.accountId!==owner||grant.clientId!==client||accounts.linkedGrant(owner,client)!==linked)return null;
    return {linked,grant};
  }
  async function trackingScopes(owner,client){
    const link=await connectedGrant(owner,client);
    if(!link)return [];
    const active=new Set(link.grant.getOIDCScope().split(' '));
    return link.grant.getOIDCScopeEncountered().split(' ').filter(scope=>Object.hasOwn(trackingPermissions,scope))
      .map(scope=>({scope,enabled:active.has(scope)}));
  }
  async function connectedPermissions(owner,client,change) {
    const link=await connectedGrant(owner,client);
    if(!link)return null;
    const {linked,grant}=link;
    const brand=registry?.brand(client);
    const current=new Set(grant.getOIDCScope().split(' '));
    const encountered=new Set(grant.getOIDCScopeEncountered().split(' '));
    const email=await grantedEmail(owner,accounts.identity(owner),linked,brand);
    const required=scope=>scope==='profile'||scope==='app_data'||scope==='email'&&requiresEmail(brand)||scope==='age_range'&&!!brand?.requiresAgeRange;
    if(change){
      const {scope,enabled}=change;
      if(!accountPermissions.includes(scope)||!encountered.has(scope)||required(scope)||enabled&&scope==='email'&&!email||enabled&&trustedScopes.includes(scope)&&!registry?.trustedAdministration?.(client)) return false;
      const changed=current.has(scope)!==enabled;
      if(changed&&enabled&&sensitiveScopes.includes(scope)&&change.confirmed!==true)return false;
      if(enabled){approveScopes(grant,[scope]);current.add(scope);}
      else{grant.rejectOIDCScope([scope]);current.delete(scope);}
      if(!accounts.grantAllowed(owner,client,linked)) return null;
      await grant.save();
      if(!accounts.grantAllowed(owner,client,linked))return null;
      if(changed)notify(owner,client,'permissions',enabled?{added:[scope]}:{removed:[scope]});
    }
    return accountPermissions.filter(scope=>scope==='profile'||encountered.has(scope)||scope!=='app_data'&&required(scope)).map(scope=>({
      scope,required:required(scope),enabled:scope==='profile'||current.has(scope)&&(scope!=='email'||!!email),
      canEnable:(scope!=='email'||!!email)&&(!trustedScopes.includes(scope)||!!registry?.trustedAdministration?.(client)),...(scope==='email'&&current.has(scope)&&email?{address:email}:{}),
    }));
  }

  return {
    oidc: provider.callback(), overview:overview.handle, applyAccount:overview.applyAccount, interaction, nativeDeviceId, connectedPermissions, trackingScopes, deviceCodePattern,
    testEvents:client=>sandboxEvents.get(client)??[],
    async changeClientSecret(client,action) {
      const previous=await clientsStorage.find(client);
      if(previous?.token_endpoint_auth_method!=='client_secret_basic')return null;
      if(action==='revoke'){
        await clientsStorage.upsert(client,{...previous,client_secret:undefined,clientSecretRevoked:true});
        return {clientId:client};
      }
      const clientSecret=randomBytes(48).toString('base64url');
      await clientsStorage.upsert(client,{...previous,client_secret:clientSecret,clientSecretRevoked:false});
      return {clientId:client,clientSecret};
    },
    async provision(application) {
      const client_id = (configuration.environment==='sandbox'?'xid-test-':'xid-') + randomUUID();
      const client_secret = application.native?null:randomBytes(48).toString('base64url');
      const metadata = {
        client_id, client_name:application.name,
        ...(client_secret?{client_secret}:{}), application_type:application.native||application.local?'native':'web',
        redirect_uris:application.callbacks??[application.callback], grant_types:['authorization_code','refresh_token'], response_types:['code'],
        token_endpoint_auth_method:application.native?'none':'client_secret_basic', subject_type:'pairwise',
      };
      await clientsStorage.upsert(client_id,metadata);
      return {
        clientId:client_id, clientSecret:client_secret,
        discard: () => clientsStorage.destroy(client_id),
      };
    },
    async endAppSessions(owner,authorized) {
      const expected=accounts.linkGrants(owner);
      const replacements=[];
      let committed=false;
      try{
        for(const client of new Set(expected.map(item=>item.client))){
          const id=accounts.linkedGrant(owner,client);
          const replacement=randomBytes(32).toString('base64url');
          if(id&&grantStorage.copyGrant(id,replacement,owner,client))replacements.push({client,id:replacement});
        }
        if(!authorized()||!accounts.replaceLinkGrants(owner,expected,replacements))return false;
        committed=true;
        await Promise.all(expected.map(async ({id})=>{
          await revokeGrant(id);
          await selections.destroy(id);
        }));
        return true;
      }finally{
        if(!committed)await Promise.all(replacements.map(async ({id})=>{
          await grantStorage.destroy(id);
          await selections.destroy(id);
        }));
      }
    },
    async unlink(owner,client) {
      const grants=accounts.disconnect(owner,client);
      if(!grants)return false;
      await Promise.all(grants.map(({id})=>revokeGrant(id)));
      return true;
    },
    async dataAccess(value,{native=false,privateWrite=false}={}) {
      const storeUnchanged=native&&privateWrite?StorageAdapter.unchangedThisSecond():null;
      const access = await provider.AccessToken.find(value);
      if (!access?.accountId || !registry?.has(access.clientId) || !accounts.linkedGrant(access.accountId,access.clientId) || (!native&&(await provider.Client.find(access.clientId))?.tokenEndpointAuthMethod!=='client_secret_basic') || !access.scope?.split(' ').includes('app_data')) return null;
      const grant=await activeGrant(access);
      if(!grant?.getOIDCScope().split(' ').includes('app_data'))return null;
      const current=new Set(grant.getOIDCScope().split(' '));
      const scopes=access.scope.split(' ').filter(scope=>current.has(scope));
      const identity={ owner:access.accountId, client:access.clientId, confidential:true, scopes };
      const {owner,client}=identity;
      // Do not defer operations that also depend on a delivery address.
      // No token, grant or result is shared between requests. A changed
      // source requires a new provider decision, outside the transaction.
      if(storeUnchanged&&!requiresEmail(registry.brand(client))){
        identity.currentForCommit=()=>registry.has(client)&&!requiresEmail(registry.brand(client))&&
          canUse(owner,client)&&accounts.grantAllowed(owner,client,access.grantId)&&
          accounts.linkedGrant(owner,client)===access.grantId&&storeUnchanged();
      }
      return identity;
    },
    async overviewAccess(token,scope=overviewScope){
      if(!trustedScopes.includes(scope))return null;
      const access=await provider.AccessToken.find(token);
      if(!access?.accountId||!registry?.trustedAdministration?.(access.clientId)||
        !access.scope?.split(' ').includes(scope)||accounts.linkedGrant(access.accountId,access.clientId)!==access.grantId)return null;
      const grant=await activeGrant(access);
      if(!grant?.getOIDCScope().split(' ').includes(scope)||!registry.trustedAdministration(access.clientId))return null;
      return access.accountId;
    },
    async peerAccess(token){
      const access=await provider.AccessToken.find(token);
      if(!access?.accountId||!registry?.peerPolicy(access.clientId)?.enabled||
        !access.scope?.split(' ').includes('openid')||!accounts.linkedGrant(access.accountId,access.clientId)||
        !await activeGrant(access))return null;
      return {owner:access.accountId,client:access.clientId};
    },
    async fileAccess(token, scopes) {
      const access=await provider.AccessToken.find(token);
      if(!access?.accountId||!registry?.has(access.clientId)||!accounts.linkedGrant(access.accountId,access.clientId))return null;
      const grant=await activeGrant(access);
      const current=new Set(grant?.getOIDCScope().split(' '));
      const issued=new Set(access.scope?.split(' '));
      if(!scopes.some(scope=>fileScopes.includes(scope)&&current.has(scope)&&issued.has(scope)))return null;
      return {owner:access.accountId,client:access.clientId,scopes:new Set([...issued].filter(scope=>current.has(scope)))};
    },
    async davAccess(token){
      const access=await provider.AccessToken.find(token);
      if(!access?.accountId||!registry?.has(access.clientId)||
        accounts.linkedGrant(access.accountId,access.clientId)!==access.grantId)return null;
      const grant=await activeGrant(access);
      const current=new Set(grant?.getOIDCScope().split(' '));
      const issued=new Set(access.scope?.split(' '));
      const scopes=new Set(Object.keys(davPermissions).filter(scope=>current.has(scope)&&issued.has(scope)));
      return scopes.size?{owner:access.accountId,client:access.clientId,grant:access.grantId,scopes}:null;
    },
    async profileAvatar(token) {
      const access=await provider.AccessToken.find(token);
      if(!access?.accountId||!knownClient(access.clientId)||!accounts.linkedGrant(access.accountId,access.clientId)||
        !await activeGrant(access)||!access.scope?.split(' ').includes('openid'))return undefined;
      return accounts.profileAvatar(access.accountId)??null;
    },
    async friendAccess(token) {
      const access=await provider.AccessToken.find(token);
      if(!access?.accountId||!registry?.has(access.clientId)||!accounts.linkedGrant(access.accountId,access.clientId)||
        !accounts.grantAllowed(access.accountId,access.clientId,access.grantId)||!access.scope?.split(' ').includes('friends'))return null;
      const grant=await activeGrant(access);
      if(!grant?.getOIDCScope().split(' ').includes('friends'))return null;
      return {owner:access.accountId,client:access.clientId};
    },
    friendSubject(owner,client){
      return canUse(owner,client)&&accounts.linkedGrant(owner,client)?subjectFor(owner,client):undefined;
    },
    async delegatedAccess(token, expectedClient) {
      const access = await provider.AccessToken.find(token);
      if (!access || access.clientId !== expectedClient || !access.accountId || !knownClient(access.clientId) || !await activeGrant(access) || !access.scope?.split(' ').includes('openid')) return null;
      return { owner: access.accountId, client: access.clientId };
    },
  };
}
