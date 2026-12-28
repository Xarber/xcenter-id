import {emailRestrictions,validClaimRequirements} from './app-email-policy.mjs';
import {matchAdminQuery,nextSearchBatch} from './admin-search.mjs';
import { createHash,randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {signInRegistry} from './sign-in-groups.mjs';
import {registryLabels,orderedProfiles} from './registry-labels.mjs';

export function openRegistry(path,profileKey) {
  const db = new DatabaseSync(path);
  try{return prepareRegistry(db,registryLabels(db,profileKey),profileKey);}
  catch(error){db.close();throw error;}
}

function prepareRegistry(db,labels,profileKey) {
  const {field}=labels;
  db.exec(`
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY, developer TEXT NOT NULL, name TEXT NOT NULL, callback TEXT NOT NULL,
      client TEXT UNIQUE, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','revoked'))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS client_brand(id TEXT PRIMARY KEY,${field('developer_name')} TEXT NOT NULL,icon TEXT)
      STRICT;
    CREATE TABLE IF NOT EXISTS app_restrictions(id TEXT PRIMARY KEY, restricted INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS app_protected_storage_support(id TEXT PRIMARY KEY) STRICT;
    CREATE TABLE IF NOT EXISTS app_administration_trust(id TEXT PRIMARY KEY) STRICT;
    CREATE TABLE IF NOT EXISTS app_peer_policy (
      id TEXT PRIMARY KEY,enabled INTEGER NOT NULL,discovery INTEGER NOT NULL,generation INTEGER NOT NULL DEFAULT 1
    ) STRICT;
    CREATE TABLE IF NOT EXISTS client_native(id TEXT PRIMARY KEY) STRICT;
    CREATE TABLE IF NOT EXISTS app_profiles(id TEXT PRIMARY KEY, description TEXT NOT NULL, repository TEXT NOT NULL, callbacks TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT 0) STRICT;
    CREATE TABLE IF NOT EXISTS app_callback_approvals(id TEXT PRIMARY KEY, callbacks TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS app_email_policies(
      id TEXT PRIMARY KEY, deny_removed_email INTEGER NOT NULL, deny_xcenter_email INTEGER NOT NULL,
      deny_hide_my_email INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS app_requirements(id TEXT PRIMARY KEY, email INTEGER NOT NULL, age_range INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS app_local_registrations(id TEXT PRIMARY KEY) STRICT;
    CREATE TABLE IF NOT EXISTS app_reader_trust(id TEXT PRIMARY KEY,mode TEXT NOT NULL CHECK(mode IN ('any','secure','verified'))) STRICT;
    CREATE TABLE IF NOT EXISTS app_access_policy (
      id TEXT PRIMARY KEY, private INTEGER NOT NULL, requests INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE TABLE IF NOT EXISTS app_access_members (
      id TEXT NOT NULL, account TEXT NOT NULL, approved INTEGER NOT NULL, PRIMARY KEY(id,account)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS developer_github_profiles(owner TEXT PRIMARY KEY, ${field('url')} TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS developer_profiles(owner TEXT PRIMARY KEY,${field('name')} TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'unverified') STRICT;
    ${labels.sealed?'':'CREATE INDEX IF NOT EXISTS developer_profiles_name ON developer_profiles(name,owner);'}
    CREATE INDEX IF NOT EXISTS clients_active_name ON clients(name,id) WHERE status<>'revoked';
    CREATE INDEX IF NOT EXISTS clients_published ON clients(name,client,id) WHERE status='active';
    CREATE INDEX IF NOT EXISTS clients_developer_status ON clients(developer,status);
  `);
  if(!db.prepare('PRAGMA table_info(app_peer_policy)').all().some(column=>column.name==='generation')){
    db.exec('ALTER TABLE app_peer_policy ADD COLUMN generation INTEGER NOT NULL DEFAULT 1');
  }
  if(!db.prepare('PRAGMA table_info(clients)').all().some(column=>column.name==='created')){
    db.exec('ALTER TABLE clients ADD COLUMN created INTEGER NOT NULL DEFAULT 0');
  }
  const trustedApp=db.prepare('SELECT 1 FROM app_administration_trust WHERE id=?');
  const add = db.prepare("INSERT INTO clients (id, developer, name, callback, created) SELECT ?, ?, ?, ?, ? WHERE (SELECT count(*) FROM clients WHERE developer = ? AND status <> 'revoked') < 30");
  const list = db.prepare(`SELECT c.id,c.name,c.callback,c.client,c.status,${labels.brand} AS developerName,b.icon,p.description,p.repository,p.callbacks,p.verified,EXISTS(SELECT 1 FROM client_native n WHERE n.id=c.id) AS native FROM clients c
    LEFT JOIN client_brand b ON b.id=c.id LEFT JOIN app_profiles p ON p.id=c.id WHERE c.developer=? ORDER BY c.name,c.id`);
  const lookup = db.prepare('SELECT c.*,p.description,p.repository,p.callbacks,p.verified,EXISTS(SELECT 1 FROM client_native n WHERE n.id=c.id) AS native FROM clients c LEFT JOIN app_profiles p ON p.id=c.id WHERE c.id=? AND c.developer=?');
  const storedIcon=db.prepare('SELECT icon FROM client_brand WHERE id=?');
  // Single-client checks must stay independent of the global restriction list.
  const eligible=table=>`${table}.status='active' AND NOT EXISTS (SELECT 1 FROM app_restrictions x WHERE x.id=${table}.id AND x.restricted=1)`;
  const allowed=eligible('c');
  const active=db.prepare('SELECT 1 FROM clients c WHERE c.client=? AND '+allowed);
  const state=db.prepare('SELECT c.developer AS owner,p.verified FROM clients c LEFT JOIN app_profiles p USING(id) WHERE c.client=? AND '+allowed);
  const readBrand=db.prepare(`SELECT c.id,c.developer AS owner,c.name,coalesce(nullif(${labels.name},''),${labels.brand}) AS developerName,
      b.icon,p.description,p.repository,p.verified,EXISTS(SELECT 1 FROM app_local_registrations l WHERE l.id=c.id) AS local,d.status AS developerStatus,r.email AS requiresEmail,r.age_range AS requiresAgeRange
      FROM clients c LEFT JOIN client_brand b ON b.id=c.id LEFT JOIN app_profiles p ON p.id=c.id
      LEFT JOIN developer_profiles d ON d.owner=c.developer LEFT JOIN app_requirements r ON r.id=c.id WHERE c.client=? AND c.status='active' AND NOT EXISTS (SELECT 1 FROM app_restrictions x WHERE x.id=c.id AND x.restricted=1)`);
  const readTrust=db.prepare('SELECT mode FROM app_reader_trust WHERE id=?');
  // Resolve writer restrictions, reader restrictions and trust from a single
  // snapshot. Do not retain the decision across requests.
  const readPair=db.prepare(`SELECT t.mode, l.id AS local, p.verified FROM clients s
    JOIN clients r ON r.client=?
    LEFT JOIN app_reader_trust t ON t.id=s.id LEFT JOIN app_local_registrations l ON l.id=r.id
    LEFT JOIN app_profiles p ON p.id=r.id WHERE s.client=? AND ${eligible('s')} AND ${eligible('r')}`);
  const readBadge=db.prepare(`SELECT c.id,c.name,EXISTS(SELECT 1 FROM app_local_registrations l WHERE l.id=c.id) AS local,
    (SELECT data_version FROM pragma_data_version) AS revision,total_changes() AS edits
    FROM clients c WHERE c.client=? AND ${allowed}`);
  const emailPolicy=db.prepare('SELECT * FROM app_email_policies WHERE id=?');
  const publication='SELECT c.client,c.name,coalesce(p.verified,0) AS verified FROM ';
  const publicationOrder=' LEFT JOIN app_profiles p ON p.id=c.id WHERE '+allowed+' ORDER BY c.name,c.client';
  const directory=db.prepare(publication+'clients c'+publicationOrder+' LIMIT 200');
  // Drive the join from the caller's linked or exporting clients. A directory
  // page cannot tell us whether the requested client is available.
  const selection=db.prepare(publication+'json_each(?) ids CROSS JOIN clients c ON c.client=ids.value'+publicationOrder);
  const approve = db.prepare("UPDATE clients SET client = ?, status = 'active' WHERE id = ? AND status = 'pending'");
  const revoke = db.prepare("UPDATE clients SET status = 'revoked' WHERE id = ? AND status IN ('pending','active')");

  const setBrand=db.prepare(`INSERT INTO client_brand VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET
    ${field('developer_name')}=excluded.${field('developer_name')},icon=excluded.icon`);
  const readRequirements=db.prepare("SELECT email,age_range FROM app_requirements WHERE id=?");
  const isLocal=db.prepare("SELECT 1 FROM app_local_registrations WHERE id=?");
  const reviewed=db.prepare('SELECT callbacks FROM app_callback_approvals WHERE id=?');
  const matchesReview=(id,callbacks)=>reviewed.get(id)?.callbacks===JSON.stringify(callbacks);
  const iconPath=(id,icon)=>'/public/app-icons/'+id+'?v='+createHash('sha256').update(icon).digest('hex').slice(0,16);
  // Keep only public icon URLs, never image bytes, names or permission decisions.
  // Local and external changes invalidate the whole small cache. Never retain
  // a result from a transaction that might roll back.
  const iconUrls=new Map();
  let iconRevision,iconEdits;
  const badgeIcon=({id,revision,edits})=>{
    if(iconRevision!==revision||iconEdits!==edits){
      iconUrls.clear();
      iconRevision=revision;iconEdits=edits;
    }
    const cacheable=db.isTransaction===false;
    if(cacheable&&iconUrls.has(id))return iconUrls.get(id);
    const icon=storedIcon.get(id)?.icon;
    const url=icon?iconPath(id,icon):null;
    if(cacheable){
      if(iconUrls.size>=1024)iconUrls.delete(iconUrls.keys().next().value);
      iconUrls.set(id,url);
    }
    return url;
  };
  const appView=row=>row?{...row,...(row.status==='active'&&row.icon?{iconUrl:iconPath(row.id,row.icon)}:{}),description:row.description??'',repository:row.repository??'',
    callbacks:row.callbacks?JSON.parse(row.callbacks):[row.callback],verified:!!row.verified,...(row.id?{requirements:requirements(row.id),local:!!isLocal.get(row.id),callbackApproved:row.status==='pending'&&matchesReview(row.id,row.callbacks?JSON.parse(row.callbacks):[row.callback])}:{})}:undefined;
  const requirements=id=>{
    const row=readRequirements.get(id);
    const policy=emailPolicy.get(id);
    return {email:!!row?.email,age_range:!!row?.age_range,
      ...Object.fromEntries(emailRestrictions.filter(key=>policy?.[key]).map(key=>[key,true]))};
  };
  const verifiedPolicyAllowed=(app,input)=>!emailRestrictions.some(key=>input[key])||app.status==='active'&&
    db.prepare('SELECT verified FROM app_profiles WHERE id=?').get(app.id)?.verified===1;
  const detailByClient=db.prepare(`SELECT c.id,c.name,c.callback,p.callbacks FROM clients c LEFT JOIN app_profiles p ON p.id=c.id
    WHERE c.client=? AND ${allowed}`);
  const removeAdministration=db.prepare('DELETE FROM app_administration_trust WHERE id=?');
  const writeAppProfile=db.prepare(`INSERT INTO app_profiles(id,description,repository,callbacks) VALUES(?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET description=excluded.description,repository=excluded.repository,callbacks=excluded.callbacks,verified=0`);
  const readDeveloper=db.prepare(`SELECT ${labels.name} AS name,status FROM developer_profiles d WHERE owner=?`);
  const readOpenSource=db.prepare(`SELECT p.repository FROM app_profiles p JOIN clients c ON c.id=p.id
    WHERE c.developer=? AND c.status='active' AND p.repository<>'' LIMIT 1`);
  const githubProfile=db.prepare(`SELECT ${labels.github} AS url FROM developer_github_profiles g WHERE owner=?`);
  const registeredDeveloper=db.prepare("SELECT 1 FROM clients WHERE developer=? AND status<>'revoked' LIMIT 1");
  const hasDeveloper=owner=>!!(readDeveloper.get(owner)||registeredDeveloper.get(owner));
  const developerView=owner=>({...readDeveloper.get(owner)??{name:'',status:'unverified'},githubProfile:githubProfile.get(owner)?.url??''});
  const setAppName=db.prepare('UPDATE clients SET name=?,callback=? WHERE id=? AND developer=?');
  function saveProfile(owner,id,profile){
    if(!matchesReview(id,profile.callbacks))db.prepare('DELETE FROM app_callback_approvals WHERE id=?').run(id);
    setAppName.run(profile.name,profile.callbacks[0],id,owner);
    const oldBrand=db.prepare(`SELECT ${field('developer_name')} AS developer_name FROM client_brand WHERE id=?`).get(id);
    setBrand.run(id,oldBrand?.developer_name??labels.seal('brand',owner,id,''),profile.icon);
    removeAdministration.run(id);
    db.prepare('DELETE FROM app_email_policies WHERE id=?').run(id);
    writeAppProfile.run(id,profile.description,profile.repository,JSON.stringify(profile.callbacks));
  }
  const accessByClient=db.prepare("SELECT c.id,c.developer,p.private,p.requests FROM clients c LEFT JOIN app_access_policy p ON p.id=c.id WHERE c.client=? AND c.status='active'");
  const membership=db.prepare('SELECT approved FROM app_access_members WHERE id=? AND account=?');
  const access=(owner,client)=>{
    const policy=accessByClient.get(client);
    const allowed=!policy?.private||policy.developer===owner||membership.get(policy.id,owner)?.approved===1;
    return {allowed,canRequest:!allowed&&!!policy.requests,pending:!allowed&&membership.get(policy.id,owner)?.approved===0};
  };
  return {
    signInGroups:signInRegistry(db,profileKey),
    removeAccount(owner){
      db.exec('BEGIN IMMEDIATE');
      try{
        db.prepare("UPDATE clients SET status='revoked' WHERE developer=?").run(owner);
        for(const table of ['developer_profiles','developer_github_profiles'])db.prepare('DELETE FROM '+table+' WHERE owner=?').run(owner);
        db.prepare('DELETE FROM app_access_members WHERE account=? OR id IN (SELECT id FROM clients WHERE developer=?)').run(owner,owner);
        db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    access,
    readerTrust(id){return readTrust.get(id)?.mode??'secure';},
    setReaderTrust(owner,id,mode){
      if(lookup.get(id,owner)?.status==='revoked'||!lookup.get(id,owner))return false;
      db.prepare('INSERT INTO app_reader_trust VALUES(?,?) ON CONFLICT(id) DO UPDATE SET mode=excluded.mode').run(id,mode);
      return true;
    },
    crossReadAllowed(source,destination){
      const row=readPair.get(destination,source);
      if(!row)return false;
      const mode=row.mode??'secure';
      return mode==='any'||(row.local===null&&(mode==='secure'||(mode==='verified'&&!!row.verified)));
    },
    accessSettings(owner,id){
      const app=lookup.get(id,owner);
      if(!app||app.status==='revoked')return null;
      const policy=db.prepare('SELECT private,requests FROM app_access_policy WHERE id=?').get(id);
      return {private:!!policy?.private,requests:!!policy?.requests,
        members:db.prepare('SELECT account,approved FROM app_access_members WHERE id=? ORDER BY approved DESC,account').all(id)};
    },
    saveAccess(owner,id,change){
      const app=lookup.get(id,owner);
      if(!app||app.status==='revoked')return false;
      if(change.action==='settings'){
        db.prepare('INSERT INTO app_access_policy VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET private=excluded.private,requests=excluded.requests')
          .run(id,Number(change.private),Number(change.private&&change.requests));
      }else if(change.action==='approve'){
        const prior=membership.get(id,change.account);
        if(!prior&&db.prepare('SELECT count(*) AS total FROM app_access_members WHERE id=?').get(id).total>=500)return false;
        db.prepare('INSERT INTO app_access_members VALUES(?,?,1) ON CONFLICT(id,account) DO UPDATE SET approved=1').run(id,change.account);
      }else return db.prepare('DELETE FROM app_access_members WHERE id=? AND account=?').run(id,change.account).changes===1;
      return true;
    },
    requestAccess(owner,client){
      if(!access(owner,client).canRequest)return false;
      const {id}=accessByClient.get(client);
      return !!db.prepare('INSERT OR IGNORE INTO app_access_members SELECT ?,?,0 WHERE (SELECT count(*) FROM app_access_members WHERE id=?) < 500')
        .run(id,owner,id).changes||membership.get(id,owner)?.approved===0;
    },
    trustedAdministration(client){
      const app=detailByClient.get(client);
      return !!app&&!isLocal.get(app.id)&&!!db.prepare('SELECT verified FROM app_profiles WHERE id=?').get(app.id)?.verified&&!!trustedApp.get(app.id);
    },
    setAdministrationTrust(id,enabled){
      const app=db.prepare(`SELECT c.client,c.status,p.verified FROM clients c
        LEFT JOIN app_profiles p ON c.id=p.id WHERE c.id=?`).get(id);
      if(!app)return false;
      if(!enabled){
        db.prepare('DELETE FROM app_administration_trust WHERE id=?').run(id);
        return true;
      }
      if(app.status!=='active'||!app.verified||!detailByClient.get(app.client)||isLocal.get(id))return false;
      db.prepare('INSERT OR IGNORE INTO app_administration_trust VALUES(?)').run(id);
      return true;
    },
    supportsProtectedStorage(client){
      const app=detailByClient.get(client);
      return !!app&&!isLocal.get(app.id)&&!!db.prepare('SELECT 1 FROM app_protected_storage_support WHERE id=?').get(app.id);
    },
    setProtectedStorageSupport(owner,id,enabled){
      const app=lookup.get(id,owner);
      if(typeof enabled!=='boolean'||app?.status!=='active'||!detailByClient.get(app.client)||isLocal.get(id))return false;
      if(enabled)db.prepare('INSERT OR IGNORE INTO app_protected_storage_support VALUES(?)').run(id);
      else db.prepare('DELETE FROM app_protected_storage_support WHERE id=?').run(id);
      return true;
    },
    peerPolicy(client){
      const app=detailByClient.get(client);
      if(!app||!db.prepare('SELECT verified FROM app_profiles WHERE id=?').get(app.id)?.verified)return null;
      const policy=db.prepare('SELECT enabled,discovery,generation FROM app_peer_policy WHERE id=?').get(app.id);
      return {enabled:!!policy?.enabled,discovery:!!policy?.enabled&&!!policy.discovery,generation:policy?.generation??0};
    },
    ownedPeerPolicy(owner,id,change){
      const app=lookup.get(id,owner);
      if(!app||app.status!=='active'||!this.peerPolicy(app.client))return null;
      if(change)db.prepare(`INSERT INTO app_peer_policy(id,enabled,discovery) VALUES(?,?,?) ON CONFLICT(id)
        DO UPDATE SET enabled=excluded.enabled,discovery=excluded.discovery,
        generation=app_peer_policy.generation+(app_peer_policy.enabled<>excluded.enabled)`)
        .run(id,Number(change.enabled),Number(change.enabled&&change.discovery));
      return this.peerPolicy(app.client);
    },
    registration:id=>db.prepare('SELECT c.id,c.client,c.developer,c.status,p.verified FROM clients c LEFT JOIN app_profiles p ON p.id=c.id WHERE c.id=?').get(id),
    storageCreated:client=>db.prepare('SELECT created FROM clients WHERE client=?').get(client)?.created??0,
    clientForId:id=>db.prepare('SELECT client FROM clients WHERE id=?').get(id)?.client,
    icon:id=>db.prepare(`SELECT b.icon FROM client_brand b JOIN clients c USING(id) WHERE c.id=? AND c.status='active' AND c.id NOT IN (SELECT id FROM app_restrictions WHERE restricted=1)`).get(id)?.icon,
    activeState:client=>state.get(client),
    permissionBadge(client){
      const row=readBadge.get(client);
      return row&&{name:row.name,iconUrl:badgeIcon(row),local:!!row.local};
    },
    brand(client){
      const row=readBrand.get(client);
      return row&&{...row,requirements:requirements(row.id),iconUrl:row.icon?iconPath(row.id,row.icon):null};
    },
    publicDetails: client=>appView(detailByClient.get(client)),
    developer: developerView, hasDeveloper,
    canSaveRequirements(owner,id,input){
      const app=lookup.get(id,owner);
      return !!app&&validClaimRequirements(input)&&verifiedPolicyAllowed(app,input);
    },
    saveRequirements(owner,id,input){
      const app=lookup.get(id,owner);
      if(!app||app.status==='revoked'||!validClaimRequirements(input)||!verifiedPolicyAllowed(app,input))return null;
      if(emailRestrictions.some(key=>input[key]!==undefined)){
        const prior=requirements(id);
        const settings=emailRestrictions.map(key=>Number(input[key]??!!prior[key]));
        if(settings.some(Boolean)){
          if(!verifiedPolicyAllowed(app,Object.fromEntries(emailRestrictions.map((key,index)=>[key,settings[index]]))))return null;
          db.prepare(`INSERT INTO app_email_policies VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET
            deny_removed_email=excluded.deny_removed_email,deny_xcenter_email=excluded.deny_xcenter_email,
            deny_hide_my_email=excluded.deny_hide_my_email`).run(id,...settings);
        }else db.prepare('DELETE FROM app_email_policies WHERE id=?').run(id);
      }
      db.prepare('INSERT INTO app_requirements VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email,age_range=excluded.age_range')
        .run(id,Number(input.email),Number(input.age_range));
      return requirements(id);
    },
    saveDeveloper(owner,name,request,github){
      db.exec('BEGIN IMMEDIATE');
      try{
      const previous=developerView(owner);
      if(request&&(!readOpenSource.get(owner)||!name)){db.exec('ROLLBACK');return null;}
      const url=github??previous.githubProfile;
      const changed=previous.name!==name||previous.githubProfile!==url;
      const status=request&&(previous.status!=='verified'||changed)?'requested':changed?'unverified':previous.status;
      db.prepare(`INSERT INTO developer_profiles VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET ${field('name')}=excluded.${field('name')},status=excluded.status`).run(owner,labels.seal('profile',owner,owner,name),status);
      db.prepare(`INSERT INTO developer_github_profiles VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET ${field('url')}=excluded.${field('url')}`).run(owner,labels.seal('github',owner,owner,url));
      const result=developerView(owner);
      db.exec('COMMIT');
      return result;
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    attachStorage(path){
      db.prepare('ATTACH DATABASE ? AS hosted_config').run(path);
    },
    saveConfiguration(owner,id,configuration,storageChange){
      const previous=this.lookupWithBrand(owner,id);
      if(!previous||previous.status==='revoked')return false;
      const {profile,requirements,access}=configuration;
      if(previous.status!=='pending'&&new URL(previous.callback).origin!==new URL(profile.callbacks[0]).origin)return false;
      db.exec('BEGIN IMMEDIATE');
      try{
        const profileChanged=['name','description','repository','icon'].some(key=>(previous[key]??null)!==profile[key])||
          JSON.stringify(previous.callbacks)!==JSON.stringify(profile.callbacks);
        if(!this.saveRequirements(owner,id,requirements)){db.exec('ROLLBACK');return false;}
        if(profileChanged)saveProfile(owner,id,profile);
        this.saveAccess(owner,id,{action:'settings',private:access.private,requests:access.allowRequests});
        this.setReaderTrust(owner,id,access.readerTrust);
        storageChange?.(db,'hosted_config');
        db.exec('COMMIT');
        return true;
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    saveApp(owner,id,profile){
      const previous=appView(lookup.get(id,owner));
      if(!previous||previous.status==='revoked')return null;
      if(previous.status!=='pending'&&new URL(previous.callback).origin!==new URL(profile.callbacks[0]).origin)return null;
      db.exec('BEGIN IMMEDIATE');
      try{
        saveProfile(owner,id,profile);
        db.exec('COMMIT');
        return {...appView(lookup.get(id,owner)),icon:profile.icon};
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    approveCallbacks(id,callbacks){
      const row=db.prepare("SELECT c.callback,p.callbacks FROM clients c LEFT JOIN app_profiles p USING(id) WHERE c.id=? AND c.status='pending'").get(id);
      if(!row||isLocal.get(id)||!Array.isArray(callbacks))return false;
      const exact=row.callbacks?JSON.parse(row.callbacks):[row.callback];
      if(JSON.stringify(callbacks)!==JSON.stringify(exact)||!exact.every(value=>{
        try {
          const url=new URL(value);
          return url.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname!=='/';
        } catch {return false;}
      }))return false;
      return !!db.prepare('INSERT INTO app_callback_approvals VALUES(?,?) ON CONFLICT(id) DO UPDATE SET callbacks=excluded.callbacks').run(id,JSON.stringify(exact)).changes;
    },
    revokeCallbackApproval(id){
      return !!db.prepare('DELETE FROM app_callback_approvals WHERE id=?').run(id).changes;
    },
    activateRegistration(application,client){
      db.exec('BEGIN IMMEDIATE');
      try {
        const latest=this.lookup(application.developer,application.id);
        if(latest?.status!=='pending'||JSON.stringify(latest.callbacks)!==JSON.stringify(application.callbacks)||
            (application.callbackApproved&&!latest.callbackApproved)){
          db.exec('ROLLBACK');
          return false;
        }
        const activated=approve.run(client,application.id).changes===1;
        if(activated)db.prepare('DELETE FROM app_callback_approvals WHERE id=?').run(application.id);
        db.exec('COMMIT');
        return activated;
      } catch(error){ db.exec('ROLLBACK');throw error; }
    },
    async *searchAdminApps(query,usernameForOwner,aborted){
      const scan=db.prepare(`SELECT c.id,c.client,c.developer,c.name,c.status,c.callback,p.repository,
        coalesce(nullif(${labels.name},''),${labels.brand}) AS developerName FROM clients c
        LEFT JOIN app_profiles p ON c.id=p.id LEFT JOIN client_brand b ON c.id=b.id
        LEFT JOIN developer_profiles d ON d.owner=c.developer WHERE c.status<>'revoked' AND (c.name,c.id)>(?,?)
        ORDER BY c.name,c.id LIMIT 128`);
      let cursor={name:'',id:''};
      do{
        const rows=scan.all(cursor.name,cursor.id);
        for(const item of rows){
          if(matchAdminQuery(query,item.name,item.client,item.callback,item.repository,item.developerName))
            yield {id:item.id,title:item.name,description:item.developerName||item.status,username:usernameForOwner(item.developer)};
        }
        if(rows.length<128)return;
        cursor=rows.at(-1);
      }while(await nextSearchBatch(aborted));
    },
    async *searchAdminDevelopers(query,usernameForOwner,aborted){
      // Owners without profiles sort first, as in the original left join.
      const unlisted=db.prepare(`SELECT c.developer AS owner,${labels.github} AS url FROM clients c
        LEFT JOIN developer_github_profiles g ON g.owner=c.developer
        WHERE c.status<>'revoked' AND c.developer>? AND NOT EXISTS
          (SELECT 1 FROM developer_profiles p WHERE p.owner=c.developer)
        GROUP BY c.developer ORDER BY c.developer LIMIT 128`);
      function entry(row){
        const username=usernameForOwner(row.owner);
        if(matchAdminQuery(query,row.name,row.url,username,row.status))
          return {id:row.owner,title:row.name||username||'Developer',description:row.status??'unverified',username};
      }
      let after='';
      for(;;){
        const rows=unlisted.all(after);
        for(const row of rows){
          const hit=entry(row);
          if(hit)yield hit;
        }
        if(rows.length<128)break;
        after=rows.at(-1).owner;
        if(!await nextSearchBatch(aborted))return;
      }
      const fields=`SELECT d.owner,${labels.name} AS name,${labels.github} AS url,d.status FROM developer_profiles d
        LEFT JOIN developer_github_profiles g ON g.owner=d.owner`;
      if(labels.sealed){
        const scan=db.prepare(fields+' WHERE d.owner>? ORDER BY d.owner LIMIT 128');
        const refresh=db.prepare(fields+' WHERE d.owner=?');
        for await(const batch of orderedProfiles(scan,entry,aborted)){
          for(const {owner} of batch){
            // Recheck before yielding. The developer may have withdrawn a
            // profile or removed a matching URL between search batches.
            const current=refresh.get(owner);
            const hit=current&&entry(current);
            if(hit)yield hit;
          }
        }
        return;
      }
      const profiles=db.prepare(fields+' WHERE (d.name,d.owner)>(?,?) ORDER BY d.name,d.owner LIMIT 128');
      let cursor={owner:'',name:''};
      for(;;){
        const rows=profiles.all(cursor.name,cursor.owner);
        for(const row of rows){
          const hit=entry(row);
          if(hit)yield hit;
        }
        if(rows.length<128||!await nextSearchBatch(aborted))return;
        cursor=rows.at(-1);
      }
    },
    administration:()=>({
      apps:db.prepare(`SELECT c.id,c.name,c.callback,c.status,p.description,p.repository,p.callbacks,p.verified,b.icon,${labels.name} AS developerName
        FROM clients c LEFT JOIN app_profiles p ON p.id=c.id LEFT JOIN client_brand b ON b.id=c.id LEFT JOIN developer_profiles d ON d.owner=c.developer
        ORDER BY c.status,c.name LIMIT 300`).all().map(app=>({...appView(app),icon:app.status==='active'&&app.icon?iconPath(app.id,app.icon):app.icon,verified:!!app.verified,local:!!isLocal.get(app.id),administration:!!trustedApp.get(app.id)})),
      developers:db.prepare(`WITH developer_owners(owner) AS (
          SELECT owner FROM developer_profiles UNION SELECT developer FROM clients WHERE status<>'revoked'
        )
        SELECT o.owner,coalesce(nullif(${labels.name},''),(
          SELECT nullif(${labels.brand},'') FROM clients c JOIN client_brand b ON b.id=c.id
          WHERE c.developer=o.owner AND c.status<>'revoked' AND trim(${labels.brand})<>'' ORDER BY c.rowid DESC LIMIT 1
        ),'') AS name,coalesce(d.status,'unverified') AS status
        FROM developer_owners o LEFT JOIN developer_profiles d ON d.owner=o.owner
        ORDER BY (d.status='requested') DESC, name, o.owner LIMIT 300`).all()
        .map(developer=>({...developer,repository:readOpenSource.get(developer.owner)?.repository??null,githubProfile:githubProfile.get(developer.owner)?.url??null})),
    }),
    verifyApp(id,verified){
      if(verified&&isLocal.get(id))return false;
      const item=db.prepare("SELECT callback FROM clients WHERE id=? AND status IN ('pending','active')").get(id);
      if(!item)return false;
      if(!verified){
        db.prepare('DELETE FROM app_administration_trust WHERE id=?').run(id);
        db.prepare('DELETE FROM app_email_policies WHERE id=?').run(id);
      }
      db.prepare(`INSERT INTO app_profiles VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET verified=excluded.verified`)
        .run(id,'','',JSON.stringify([item.callback]),Number(verified));
      return true;
    },
    verifyDeveloper(owner,verified,fallback=''){
      const previous=developerView(owner);
      if(!verified)return db.prepare("UPDATE developer_profiles SET status='unverified' WHERE owner=? AND status='verified'").run(owner).changes===1;
      if(!hasDeveloper(owner))return false;
      return db.prepare(`INSERT INTO developer_profiles VALUES(?,?,'verified') ON CONFLICT(owner) DO UPDATE SET status='verified'`)
        .run(owner,labels.seal('profile',owner,owner,previous.name||fallback)).changes===1;
    },
    updateBrand(owner,id,brand) {
      const item=lookup.get(id,owner);
      if(!item||item.status==='revoked')return false;
      setBrand.run(id,labels.seal('brand',owner,id,brand.developerName),brand.icon);
      db.prepare('UPDATE app_profiles SET verified=0 WHERE id=?').run(id);
      db.prepare('DELETE FROM app_email_policies WHERE id=?').run(id);
      removeAdministration.run(id);
      return true;
    },
    submit(developer, name, callback, brand, native = false, profile, local = false) {
      const id = randomUUID();
      db.exec('BEGIN IMMEDIATE');
      try {
        if(!add.run(id,developer,name,callback,Date.now(),developer).changes){db.exec('COMMIT');return null;}
        if(brand)setBrand.run(id,labels.seal('brand',developer,id,brand.developerName),brand.icon);
        if(profile)writeAppProfile.run(id,profile.description,profile.repository,JSON.stringify(profile.callbacks));
        if(native)db.prepare('INSERT INTO client_native VALUES(?)').run(id);
        if(local){
          db.prepare('INSERT INTO app_local_registrations VALUES(?)').run(id);
          db.prepare('INSERT INTO app_access_policy VALUES(?,1,0)').run(id);
        }
        db.exec('COMMIT');
        return {id,name,callback,status:'pending',...brand,...profile,local,...(native?{native:true}:{})};
      } catch(error){db.exec('ROLLBACK');throw error;}
    },
    moderate(owner,id,action){
      const app=lookup.get(id,owner);
      if(!app)return false;
      if(action==='delete')return revoke.run(id).changes===1;
      if(app.status!=='active')return false;
      db.prepare('INSERT INTO app_restrictions VALUES(?,?) ON CONFLICT(id) DO UPDATE SET restricted=excluded.restricted')
        .run(id,Number(action==='restrict'));
      return true;
    },
    managed: owner=>list.all(owner).map(row=>({...appView(row),administration:!!trustedApp.get(row.id),restricted:
      db.prepare('SELECT restricted FROM app_restrictions WHERE id=?').get(row.id)?.restricted===1})),
    lookup: (owner,id) => appView(lookup.get(id,owner)),
    lookupWithBrand(owner,id){
      const app=lookup.get(id,owner);
      return appView(app&&{...app,icon:storedIcon.get(id)?.icon??null});
    },
    list: (developer) => list.all(developer).map(appView),
    published(clients){
      const rows=clients===undefined?directory.all():selection.all(JSON.stringify([...new Set(clients)]));
      return rows.map(app=>({...app,verified:!!app.verified}));
    },
    revokeOwned: (owner,id) => db.prepare("UPDATE clients SET status='revoked' WHERE developer=? AND id=? AND status IN ('pending','active')").run(owner,id).changes === 1,
    has: (client) => Boolean(active.get(client)),
    approve: (id, client) => approve.run(client, id).changes === 1,
    revoke: (id) => revoke.run(id).changes === 1,
    close: () => db.close(),
  };
}
