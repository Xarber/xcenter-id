import {CredentialWorkBusy,deriveCredential} from './internet-credential-work.mjs';
import {createHmac,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {generateAuthenticationOptions,generateRegistrationOptions,verifyAuthenticationResponse,verifyRegistrationResponse} from '@simplewebauthn/server';

const challengeLifetime=3*60_000;
const unlockLifetime=15*60_000;
const pinPattern=/^[0-9]{4,12}$/;
const uid=/^[0-9a-f]{8}-[0-9a-f-]{27}$/;
const problem=(status,message)=>Object.assign(new Error(message),{status});

export function openSecureFolders({db,key,origin,accounts,protectContents,now=Date.now,deriveCredentialWork=deriveCredential}){
  const rpID=new URL(origin).hostname;
  db.exec(`CREATE TABLE IF NOT EXISTS secure_folders(
    folder TEXT PRIMARY KEY REFERENCES user_folders(id) ON DELETE CASCADE,
    owner TEXT NOT NULL, method TEXT NOT NULL CHECK(method IN ('pin','passkey')),
    salt TEXT, verifier BLOB, credential_id TEXT UNIQUE, public_key BLOB, counter INTEGER, transports TEXT,
    hidden_key TEXT, failures INTEGER NOT NULL DEFAULT 0, cooldown INTEGER NOT NULL DEFAULT 0,
    UNIQUE(owner,hidden_key)
  ) STRICT`);
  const item=db.prepare('SELECT * FROM secure_folders WHERE owner=? AND folder=?');
  const locator=db.prepare('SELECT folder FROM secure_folders WHERE owner=? AND hidden_key=?');
  const credentials=db.prepare('SELECT 1 FROM secure_folders WHERE credential_id=?');
  const add=db.prepare('INSERT INTO secure_folders(folder,owner,method,salt,verifier,credential_id,public_key,counter,transports) VALUES(?,?,?,?,?,?,?,?,?)');
  const grants=new Map(), revealed=new Map(), challenges=new Map(), discovery=new Map(), pinAttempts=new Map();
  const bucketKey=(session,folder)=>session.hash+':'+folder;
  const keyed=(purpose,owner,value)=>createHmac('sha256',key).update(JSON.stringify([purpose,owner,value])).digest('hex');
  // No SQLite transaction, live PIN string or unlock grant is passed to the pool.
  // Cancellations remove the operation before it can create a session grant.
  const checking=new Set();
  async function derive(owner,pin,salt){
    try{return await deriveCredentialWork(keyed('secure-folder-pin',owner,pin),salt,32);}
    catch(error){
      if(error instanceof CredentialWorkBusy)throw problem(503,'Folder verification is busy. Please retry.');
      throw error;
    }
  }
  function cancelChecks(hash,folder){
    for(const job of checking)if((!hash||job.hash===hash)&&(!folder||job.folder===folder))checking.delete(job);
  }
  function web(req,session){
    return !!session?.hash&&!!req.headers.cookie&&!req.headers.authorization&&!req.headers['x-authnjs-native'];
  }
  function trusted(req,session){
    if(web(req,session))return true;
    const active=accounts.nativeCurrent?.(req);
    return !!active?.hash&&active.hash===session?.hash&&active.owner===session.owner;
  }
  function clean(map){
    const time=now();
    for(const [key,value] of map)if(value.expires<=time)map.delete(key);
  }
  function rateLimit(map,owner,maximum,message){
    clean(map);
    const bucket=map.get(owner)??{attempts:0,expires:now()+60_000};
    map.set(owner,bucket);
    if(++bucket.attempts>maximum)throw problem(429,message);
  }
  function begin(session,details,challenge){
    clean(challenges);
    for(const [ticket,value] of challenges)if(value.hash===session.hash&&value.action===details.action)challenges.delete(ticket);
    if(challenges.size>=1000)throw problem(429,'Too many pending requests. Try again shortly.');
    const ticket=randomBytes(32).toString('base64url');
    challenges.set(ticket,{hash:session.hash,expires:now()+challengeLifetime,challenge,...details});
    return ticket;
  }
  function consume(session,ticket,action,folder){
    const value=typeof ticket==='string'&&challenges.get(ticket);
    if(!value||value.used||value.hash!==session.hash||value.action!==action||value.expires<=now()||
      (folder!==undefined&&value.folder!==folder))throw problem(409,'This request expired. Start again.');
    value.used=true;
    return value;
  }
  function canReveal(session,folder){
    return !!session?.hash&&(revealed.get(bucketKey(session,folder))?.expires??0)>now();
  }
  function access(req,session,ids,{touch=false,disclose=false}={}){
    const owner=session.owner;
    for(const id of ids){
      const lock=item.get(owner,id);
      if(!lock)continue;
      if(lock.hidden_key&&!canReveal(session,id))return {status:404,error:'Folder unavailable.'};
      if(!trusted(req,session))return disclose?{status:423,error:'Unlock the secure folder using the account manager.',folder:id,method:lock.method}:{status:404,error:'Folder unavailable.'};
      const grant=grants.get(bucketKey(session,id));
      if(!grant||grant.expires<=now())return disclose?{status:423,error:'Unlock the secure folder to continue.',folder:id,method:lock.method}:{status:404,error:'Folder unavailable.'};
      if(touch){
        grant.expires=now()+unlockLifetime;
        if(lock.hidden_key)revealed.get(bucketKey(session,id)).expires=grant.expires;
      }
    }
    return null;
  }
  function grant(session,folder){
    clean(grants);
    grants.set(bucketKey(session,folder),{expires:now()+unlockLifetime});
  }
  function lockSession(session,folder){
    cancelChecks(session.hash,folder);
    grants.delete(bucketKey(session,folder));
    revealed.delete(bucketKey(session,folder));
    for(const [ticket,value] of challenges)if(value.hash===session.hash&&value.folder===folder)challenges.delete(ticket);
  }
  function endScope(session){
    cancelChecks(session.hash);
    for(const map of [grants,revealed])for(const key of map.keys())if(key.startsWith(session.hash+':'))map.delete(key);
    for(const [ticket,value] of challenges)if(value.hash===session.hash)challenges.delete(ticket);
  }
  async function pinVerifier(owner,pin){
    if(typeof pin!=='string'||!pinPattern.test(pin))throw problem(422,'Use a PIN with 4–12 digits. Six or more is recommended.');
    rateLimit(pinAttempts,owner,30,'Wait a moment before trying more folder PINs.');
    const salt=randomBytes(16).toString('hex');
    return {salt,verifier:await derive(owner,pin,salt)};
  }
  function reveal(session,folder){
    clean(revealed);
    revealed.set(bucketKey(session,folder),{expires:now()+unlockLifetime});
  }
  function normalize(value){return typeof value==='string'?value.trim().normalize('NFC'):'';}
  function hidden(owner,value){
    const phrase=normalize(value);
    return phrase.length>=8&&phrase.length<=160?locator.get(owner,keyed('secure-folder-hidden',owner,phrase))?.folder:undefined;
  }
  async function prepare(session,input,folder){
    if(input?.method==='pin')return {id:folder??randomUUID(),method:'pin',...await pinVerifier(session.owner,input.pin)};
    if(input?.method!=='passkey')throw problem(422,'Choose PIN or passkey.');
    const challenge=consume(session,input.ticket,'enroll',folder??null);
    const result=await verifyRegistrationResponse({response:input.response,expectedChallenge:challenge.challenge,
      expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true}).catch(()=>null);
    const credential=result?.registrationInfo?.credential;
    if(!result?.verified||!credential||challenges.get(input.ticket)!==challenge||
      accounts.isAccountPasskey?.(credential.id)||credentials.get(credential.id)){
      throw problem(422,'Create a separate passkey for this folder.');
    }
    challenges.delete(input.ticket);
    return {id:challenge.keyFolder,method:'passkey',credential};
  }
  function credentialValues(entry){
    const {method,salt=null,verifier=null,credential}=entry;
    return [method,salt,verifier,credential?.id??null,credential?.publicKey??null,
      credential?.counter??null,credential?JSON.stringify(credential.transports??[]):null];
  }
  function insert(owner,entry){
    try{add.run(entry.id,owner,...credentialValues(entry));}
    catch(error){if(error.code?.startsWith('ERR_SQLITE_CONSTRAINT'))throw problem(409,'This folder passkey is already registered.');throw error;}
  }
  function clearFolderSessions(folder){
    cancelChecks(null,folder);
    for(const map of [grants,revealed])for(const key of map.keys())if(key.endsWith(':'+folder))map.delete(key);
    for(const [ticket,value] of challenges)if(value.folder===folder)challenges.delete(ticket);
  }
  function configuration(req,session,folder,findTrail){
    const ancestors=folder&&findTrail(folder);
    if(!ancestors)throw problem(404,'Folder unavailable.');
    const denied=access(req,session,ancestors,{disclose:true});
    if(denied)throw problem(denied.status,denied.error);
    return item.get(session.owner,folder);
  }
  async function configure(req,session,folder,input,findTrail,stillAllowed){
    const owner=session.owner;
    const before=configuration(req,session,folder,findTrail);
    if(input?.method==='regular'&&!before)throw problem(409,'This folder is already regular.');
    const next=input?.method==='regular'?null:await prepare(session,input,folder);
    db.exec('BEGIN IMMEDIATE');
    try{
      const active=accounts.current(req);
      if(!stillAllowed()||active?.hash!==session.hash||active.owner!==owner)throw problem(403,'Sign in again.');
      const current=configuration(req,session,folder,findTrail);
      if(!!before!==!!current||before&&(before.method!==current.method||before.credential_id!==current.credential_id||
        before.salt!==current.salt||before.hidden_key!==current.hidden_key))throw problem(409,'Folder settings changed. Try again.');
      if(!next)db.prepare('DELETE FROM secure_folders WHERE owner=? AND folder=?').run(owner,folder);
      else if(current)db.prepare(`UPDATE secure_folders SET method=?,salt=?,verifier=?,credential_id=?,public_key=?,
        counter=?,transports=?,failures=0,cooldown=0 WHERE owner=? AND folder=?`).run(...credentialValues(next),owner,folder);
      else{
        insert(owner,next);
        protectContents(owner,folder);
      }
      db.exec('COMMIT');
    }catch(error){
      db.exec('ROLLBACK');
      if(error.code?.startsWith('ERR_SQLITE_CONSTRAINT'))throw problem(409,'This folder passkey is already registered.');
      throw error;
    }
    clearFolderSessions(folder);
    if(next&&before?.hidden_key)reveal(session,folder);
    return {ok:true,...(before?.credential_id?{folderCredentials:[before.credential_id]}:{})};
  }

  return {
    lock: (owner,id)=>item.get(owner,id),
    hasCredential:id=>!!credentials.get(id),
    credentialIds:owner=>db.prepare('SELECT credential_id AS id FROM secure_folders WHERE owner=? AND credential_id IS NOT NULL').all(owner).map(row=>row.id),
    web,
    trusted,
    access,
    canReveal,
    endScope,
    hidden,
    prepare,
    insert,
    async handle(req,session,action,input,findTrail,stillAllowed=()=>true){
      const owner=session.owner;
      if(!session.hash)throw problem(403,'Sign in to X-Center ID.');
      if(action==='reveal'){
        const phrase=normalize(input.phrase);
        if(phrase.length<8||phrase.length>160)return {};
        rateLimit(discovery,owner,90,'Wait a moment before trying more folder names.');
        const folder=hidden(owner,phrase);
        const parents=folder&&findTrail(folder)?.slice(0,-1);
        if(!parents||access(req,session,parents)||Object.hasOwn(input,"parent")&&(parents.at(-1)??null)!==input.parent)return {};
        reveal(session,folder);
        return {folder,parent:parents.at(-1)??null};
      }
      if(!trusted(req,session))throw problem(403,'Use the X-Center ID account manager for secure folders.');
      if(action==='reset'){
        endScope(session);
        return {ok:true};
      }
      if(action==='leave'){
        const from=typeof input.from==='string'&&uid.test(input.from)?findTrail(input.from):null;
        const target=typeof input.target==='string'&&uid.test(input.target)?findTrail(input.target):null;
        for(const folder of from??[]){
          if(!target?.includes(folder)&&item.get(owner,folder))lockSession(session,folder);
        }
        return {ok:true};
      }
      const folder=typeof input.folder==='string'&&uid.test(input.folder)&&input.folder;
      if(action==='enroll'){
        if(input.folder!==undefined)configuration(req,session,folder,findTrail);
        const keyFolder=folder||randomUUID();
        const label=(accounts.username?.(owner)??'xcenter')+'-sf'+keyFolder;
        const options=await generateRegistrationOptions({rpID,rpName:'X-Center ID',
          userID:Buffer.from(randomUUID()),userName:label,userDisplayName:label,
          attestationType:'none',authenticatorSelection:{residentKey:'discouraged',userVerification:'required'}});
        return {options,ticket:begin(session,{action,folder:folder||null,keyFolder},options.challenge)};
      }
      if(action==='configure')return configure(req,session,folder,input,findTrail,stillAllowed);
      const lock=folder&&item.get(owner,folder);
      const ancestors=lock&&findTrail(folder);
      if(!ancestors||lock.hidden_key&&!canReveal(session,folder)||access(req,session,ancestors.slice(0,-1))){
        throw problem(404,'Folder unavailable.');
      }
      if(action==='hide'||action==='unhide'||action==='pin'){
        if(access(req,session,ancestors))throw problem(423,'Unlock the secure folder first.');
        if(action==='pin'){
          if(lock.method!=='pin')throw problem(422,'This folder uses a passkey.');
          const {salt,verifier}=await pinVerifier(owner,input.pin);
          try{
            const active=accounts.current(req);
            if(!stillAllowed()||active?.hash!==session.hash||active.owner!==owner)throw problem(403,'Sign in again.');
            const current=configuration(req,session,folder,findTrail);
            if(current?.method!=='pin'||current.hidden_key!==lock.hidden_key||
              !db.prepare('UPDATE secure_folders SET salt=?,verifier=?,failures=0,cooldown=0 WHERE owner=? AND folder=? AND salt=?')
                .run(salt,verifier,owner,folder,lock.salt).changes)throw problem(409,'Folder settings changed. Try again.');
          }finally{verifier.fill(0);}
        }else{
          const phrase=normalize(input.phrase);
          if(action==='hide'&&(phrase.length<8||phrase.length>160))throw problem(422,'Use a passphrase with 8–160 characters.');
          const hiddenKey=action==='hide'?keyed('secure-folder-hidden',owner,phrase):null;
          try{db.prepare('UPDATE secure_folders SET hidden_key=? WHERE owner=? AND folder=?').run(hiddenKey,owner,folder);}
          catch(error){if(error.code?.startsWith('ERR_SQLITE_CONSTRAINT'))throw problem(409,'Choose a different passphrase.');throw error;}
        }
        clearFolderSessions(folder);
        if(action==='hide'||action==='pin'&&lock.hidden_key)reveal(session,folder);
        grant(session,folder);
        return {ok:true};
      }
      if(action==='lock'){
        lockSession(session,folder);
        return {ok:true};
      }
      if(action==='options'&&lock.method==='passkey'){
        const options=await generateAuthenticationOptions({rpID,userVerification:'required',
          allowCredentials:[{id:lock.credential_id,transports:JSON.parse(lock.transports)}]});
        return {options,ticket:begin(session,{action:'passkey',folder},options.challenge)};
      }
      if(action==='unlock'&&lock.method==='pin'){
        if(lock.cooldown>now())throw problem(429,'Too many PIN attempts. Try again in a few minutes.');
        rateLimit(pinAttempts,owner,30,'Wait a moment before trying more folder PINs.');
        const job={hash:session.hash,folder};
        checking.add(job);
        let derived;
        try{
          if(typeof input.pin==='string'&&pinPattern.test(input.pin))derived=await derive(owner,input.pin,lock.salt);
          const live=accounts.current(req);
          if(!checking.has(job)||!stillAllowed()||live?.hash!==(session.sourceHash??session.hash)||live.owner!==owner)
            throw problem(409,'Folder approval expired.');
          // Read the latest counter and write the result in one short transaction.
          // Concurrent attempts cannot reset another request's failure or cooldown.
          db.exec('BEGIN IMMEDIATE');
          let correct;
          try{
            const latest=item.get(owner,folder);
            const currentTrail=latest&&findTrail(folder);
            if(!currentTrail||latest.method!=='pin'||latest.salt!==lock.salt||latest.hidden_key!==lock.hidden_key||
              latest.hidden_key&&!canReveal(session,folder)||access(req,session,currentTrail.slice(0,-1)))
              throw problem(409,'Folder settings changed. Try again.');
            if(latest.cooldown>now())throw problem(429,'Too many PIN attempts. Try again in a few minutes.');
            correct=!!derived&&timingSafeEqual(derived,latest.verifier);
            const failures=correct?0:latest.failures+1;
            db.prepare('UPDATE secure_folders SET failures=?,cooldown=? WHERE owner=? AND folder=?')
              .run(failures>=5?0:failures,failures>=5?now()+5*60_000:0,owner,folder);
            db.exec('COMMIT');
          }catch(error){db.exec('ROLLBACK');throw error;}
          if(!correct)throw problem(403,'Incorrect folder PIN.');
        }finally{
          checking.delete(job);
          derived?.fill(0);
        }
      }else if(action==='unlock'&&lock.method==='passkey'){
        const challenge=consume(session,input.ticket,'passkey',folder);
        if(input.response?.id!==lock.credential_id)throw problem(403,'Use the passkey for this folder.');
        const result=await verifyAuthenticationResponse({response:input.response,expectedChallenge:challenge.challenge,
          expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true,
          credential:{id:lock.credential_id,publicKey:lock.public_key,counter:lock.counter,transports:JSON.parse(lock.transports)}}).catch(()=>null);
        const live=accounts.current(req);
        const latest=item.get(owner,folder), latestTrail=latest&&findTrail(folder);
        if(!result?.verified||challenges.get(input.ticket)!==challenge||live?.hash!==(session.sourceHash??session.hash)||!latestTrail||latest.method!=='passkey'||latest.credential_id!==lock.credential_id||latest.hidden_key&&!canReveal(session,folder)||
          access(req,session,latestTrail.slice(0,-1))||
          !db.prepare('UPDATE secure_folders SET counter=? WHERE owner=? AND folder=? AND counter=?')
            .run(result.authenticationInfo.newCounter,owner,folder,lock.counter).changes)throw problem(403,'Could not verify the folder passkey.');
      }else throw problem(405,'Folder action unavailable.');
      if(!stillAllowed())throw problem(409,'Folder approval expired.');
      grant(session,folder);
      if(lock.hidden_key)reveal(session,folder);
      return {ok:true};
    },
  };
}
