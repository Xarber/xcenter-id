import {createHash} from 'node:crypto';
import {readJson} from './request-json.mjs';

const stagedActions=new Set(['rotation-begin','rotation-read','rotation-write','rotation-commit']);
const requestPattern=/^[A-Za-z0-9_-]{43}$/;
const objectId=/^[A-Za-z0-9_-]{1,100}$/;

export function protectedVaultRoute({vault,accounts,authenticateApp,trusted=false}){
  return async function handle(req,res,url){
    const reply=(status,value)=>res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}).end(JSON.stringify(value));
    const session=accounts.current(req);
    if(!session)return reply(401,{error:'Sign in to access protected storage.'});
    const {owner,hash}=session;
    const [, , , action,namespace,id]=url.pathname.split('/');
    try{
      // This identifier selects a local keystore partition. Authentication
      // always comes from the session, never from a caller-selected account.
      const account=createHash('sha256').update(JSON.stringify(['vault-account-v1',owner])).digest('base64url');
      const expected=req.headers['x-xid-vault-account'];
      if(expected!==undefined&&expected!==account)return reply(409,{error:'Your account changed.'});
      if(req.method==='GET'){
        if(action==='binding'&&namespace===undefined)return reply(200,{account});
        if(!action)return reply(200,{vault:vault.info(owner)});
        if(action==='devices'&&!namespace)return reply(200,{devices:vault.devices(owner)});
        if(action==='object'&&objectId.test(namespace??'')&&objectId.test(id??'')&&url.pathname.split('/').length===6){
          const record=vault.object(owner,namespace,id);
          return record?reply(200,record):reply(404,{error:'Protected object unavailable.'});
        }
        return reply(404,{error:'Protected storage endpoint unavailable.'});
      }
      if(req.method!=='POST'||namespace!==undefined)return reply(405,{error:'Method unavailable.'});
      if(!accounts.allowsMutation(req)||req.headers['x-authnjs-request']!=='account-consent'){
        return reply(403,{error:'Use your account to change protected storage.'});
      }
      const input=await readJson(req,action==='rotation-write'?1100*1024:action==='rotate'?2*1024*1024+8192:
        action==='object'||action==='broker-write'?134*1024:8192);
      if(action?.startsWith('broker-')){
        const token=req.headers['x-xid-app-access'];
        const app=typeof token==='string'&&token.length<=4096&&await authenticateApp?.(token);
        const active=accounts.current(req);
        const deny=()=>reply(403,{error:'Protected app access is unavailable.'});
        if(!expected||!app||app.owner!==owner||!app.scopes?.includes('app_data')||active?.owner!==owner||
          active.hash!==hash||!input||typeof input!=='object'||
          (action==='broker-prepare'||action==='broker-grant')&&!accounts.recentlyConfirmed(req))return deny();
        const result=vault.broker(owner,hash,app.client,action.slice(7),input);
        return result?reply(200,result):deny();
      }
      const active=accounts.current(req);
      if(active?.owner!==owner||active.hash!==hash)return reply(403,{error:'Your session changed.'});
      if((stagedActions.has(action)||['review-state','prepare-recovery','recover-device','rotation-source','rotate','initialize','approve','decline','request-device','receive-device','pending','prepare-revoke','revoke-device'].includes(action))&&!accounts.recentlyConfirmed(req)){
        return reply(403,{error:'Confirm your identity for this protected storage action.'});
      }
      if(action==='review-state'){
        // One authenticated snapshot for trusted native UI. Never take the
        // display name, owner or active signer from the calling renderer.
        if(!expected||!input||typeof input!=='object'||Array.isArray(input)||
          Object.keys(input).some(key=>key!=='device'))return reply(400,{error:'Bind the protected account first.'});
        const username=accounts.username(owner);
        if(!username)return reply(409,{error:'Account unavailable.'});
        const devices=vault.devices(owner);
        if(input.device!==undefined&&!devices.some(row=>row.signer===input.device)){
          return reply(409,{error:'Device unavailable.'});
        }
        return reply(200,{account,username,vault:vault.info(owner),devices,
          requests:input.device===undefined?[]:vault.pending(owner,input.device)});
      }
      if(stagedActions.has(action)){
        const result=vault.staged(owner,hash,action,input);
        return result?reply(200,result):reply(409,{error:'Protected rotation expired or data changed.'});
      }
      if(action==='rotation-source'){
        const source=vault.rotationSource(owner,input);
        return source?reply(200,source):reply(409,{error:'Vault changed, inaccessible or too large for rotation.'});
      }
      if(action==='rotate'){
        return vault.rotate(owner,input)?reply(200,{id:input.replacement.id}):reply(409,{error:'Rotation refused. Refresh protected storage.'});
      }
      if(action==='prepare-recovery'){
        const request=vault.prepareRecovery(owner,hash,input);
        return request?reply(200,request):reply(409,{error:'Recovery unavailable.'});
      }
      if(action==='recover-device'){
        return vault.recoverDevice(owner,hash,input)?reply(200,{id:input.id,device:input.device}):
          reply(409,{error:'Device recovery refused.'});
      }
      if(action==='initialize'){
        const created=vault.create(owner,input.id,input.recovery,input.device,input.authority);
        return created?reply(201,{id:input.id}):reply(409,{error:'Protected vault could not be initialized.'});
      }
      if(action==='request-web'||action==='request-device'){
        const request=action==='request-web'?vault.requestWeb(owner,input.namespace,hash,input.target):
          vault.requestDevice(owner,hash,input.target,input.device);
        return request?reply(201,request):reply(409,{error:'Protected access cannot be requested.'});
      }
      if(action==='pending')return reply(200,{requests:vault.pending(owner,input.device)});
      if(action==='decline'){
        return requestPattern.test(input?.id)&&vault.decline(owner,input)?reply(200,{ok:true}):reply(409,{error:'Request unavailable.'});
      }
      if(action==='approve'){
        const approved=vault.approve(owner,input.device,input.approval,input.signature);
        return approved?reply(200,{ok:true}):reply(409,{error:'This approval is invalid or unavailable.'});
      }
      if(action==='claim'||action==='receive-device'){
        const approved=typeof input.id==='string'&&requestPattern.test(input.id)&&
          vault.claim(owner,input.id,hash,input,action==='receive-device');
        return approved?reply(200,approved):reply(404,{error:'No approved access for this session.'});
      }
      if(action==='prepare-revoke'){
        const challenge=vault.prepareRevocation(owner,input.device,input.target);
        return challenge?reply(200,challenge):reply(409,{error:'Device cannot be revoked.'});
      }
      if(action==='revoke-device'){
        return vault.revokeDevice(owner,input)?reply(200,{ok:true}):reply(409,{error:'Invalid device revocation.'});
      }
      if(trusted&&['list-documents','read-object','remove-document','object'].includes(action)){
        const result=vault.document(owner,hash,action,input);
        return result?reply(200,result):reply(409,{error:'Protected document unavailable or changed.'});
      }
      if(action==='object'){
        const saved=vault.putObject(owner,input);
        return saved?reply(200,{revision:input.revision}):reply(409,{error:'Protected data or app permission changed.'});
      }
      return reply(404,{error:'Protected storage endpoint unavailable.'});
    }catch(error){
      return reply(error.status??503,{error:error.status?'Invalid protected storage request.':'Protected storage is unavailable.'});
    }
  };
}
