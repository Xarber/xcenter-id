// SPDX-License-Identifier: AGPL-3.0-only
// Only the issuer may associate a client with a sign-in group. Group labels,
// membership revisions and the browser selection are never client assertions.
import {randomUUID} from 'node:crypto';
import {registryCipher} from './registry-labels.mjs';

export const registryGroupTriggers=Object.freeze([
  `CREATE TRIGGER signin_member_removed AFTER DELETE ON signin_members BEGIN
      UPDATE signin_groups SET version=lower(hex(randomblob(16))) WHERE id=OLD.group_id;
    END`,
  `CREATE TRIGGER signin_group_removed AFTER DELETE ON signin_groups BEGIN
      DELETE FROM signin_members WHERE group_id=OLD.id;
    END`,
  `CREATE TRIGGER signin_client_changed AFTER UPDATE OF developer,status,client ON clients
      WHEN OLD.developer IS NOT NEW.developer OR OLD.client IS NOT NEW.client OR NEW.status!='active' BEGIN
      DELETE FROM signin_members WHERE app=OLD.id;
    END`,
  `CREATE TRIGGER signin_client_removed AFTER DELETE ON clients BEGIN
      DELETE FROM signin_members WHERE app=OLD.id;
    END`,
  `CREATE TRIGGER signin_developer_changed AFTER UPDATE OF status ON developer_profiles
      WHEN NEW.status!='verified' BEGIN
      UPDATE signin_groups SET version=lower(hex(randomblob(16))) WHERE developer=OLD.owner;
    END`,
  `CREATE TRIGGER signin_developer_removed AFTER DELETE ON developer_profiles BEGIN
      DELETE FROM signin_groups WHERE developer=OLD.owner;
    END`,
  `CREATE TRIGGER signin_policy_insert AFTER INSERT ON app_access_policy WHEN NEW.private=1 BEGIN
      UPDATE signin_groups SET version=lower(hex(randomblob(16))) WHERE id=(SELECT group_id FROM signin_members WHERE app=NEW.id);
    END`,
  `CREATE TRIGGER signin_policy_changed AFTER UPDATE OF private ON app_access_policy WHEN NEW.private!=OLD.private BEGIN
      UPDATE signin_groups SET version=lower(hex(randomblob(16))) WHERE id=(SELECT group_id FROM signin_members WHERE app=NEW.id);
    END`,
  `CREATE TRIGGER signin_access_removed AFTER DELETE ON app_access_members WHEN OLD.approved=1 BEGIN
      UPDATE signin_groups SET version=lower(hex(randomblob(16))) WHERE id=(SELECT group_id FROM signin_members WHERE app=OLD.id);
    END`,
  `CREATE TRIGGER signin_access_lost AFTER UPDATE OF approved ON app_access_members WHEN OLD.approved=1 AND NEW.approved=0 BEGIN
      UPDATE signin_groups SET version=lower(hex(randomblob(16))) WHERE id=(SELECT group_id FROM signin_members WHERE app=OLD.id);
    END`,
  `CREATE TRIGGER signin_block_app AFTER INSERT ON app_restrictions WHEN NEW.restricted=1 BEGIN
      DELETE FROM signin_members WHERE app=NEW.id;
    END`,
  `CREATE TRIGGER signin_restrict_app AFTER UPDATE ON app_restrictions WHEN NEW.restricted=1 BEGIN
      DELETE FROM signin_members WHERE app=NEW.id;
    END`,
]);

export function signInRegistry(db,profileKey) {
  const codec=profileKey?registryCipher(profileKey):null;
  db.exec(`
    CREATE TABLE IF NOT EXISTS signin_groups(
      id TEXT PRIMARY KEY, developer TEXT NOT NULL, label TEXT NOT NULL, version TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS signin_owner ON signin_groups(developer);
    CREATE TABLE IF NOT EXISTS signin_members(app TEXT PRIMARY KEY, group_id TEXT NOT NULL) STRICT;
    CREATE INDEX IF NOT EXISTS signin_group_apps ON signin_members(group_id);
  `);
  for(const sql of registryGroupTriggers)db.exec(sql.replace('CREATE TRIGGER ','CREATE TRIGGER IF NOT EXISTS '));
  const query=sql=>db.prepare(sql);
  const eligible=`c.status='active' AND c.client IS NOT NULL AND d.status='verified'
    AND NOT EXISTS (SELECT 1 FROM app_restrictions x WHERE x.id=c.id AND x.restricted=1)
    AND NOT EXISTS (SELECT 1 FROM app_local_registrations l WHERE l.id=c.id)`;
  const assignments=`FROM clients c JOIN signin_members m ON m.app=c.id
    JOIN signin_groups g ON g.id=m.group_id AND g.developer=c.developer
    JOIN developer_profiles d ON d.owner=g.developer`;
  const match=query(`SELECT g.* ${assignments} WHERE c.client=? AND ${eligible}`);
  const visible=query(`SELECT c.client,c.name ${assignments}
    WHERE g.id=? AND ${eligible} AND (c.developer=? OR
      NOT EXISTS(SELECT 1 FROM app_access_policy p WHERE p.id=c.id AND p.private=1)
      OR EXISTS(SELECT 1 FROM app_access_members a WHERE a.id=c.id AND a.account=? AND a.approved=1))
    ORDER BY c.name COLLATE NOCASE,c.id`);
  const verified=query("SELECT 1 FROM developer_profiles WHERE owner=? AND status='verified'");
  const choices=query(`SELECT c.id,c.name,m.group_id AS groupId FROM clients c
    JOIN developer_profiles d ON d.owner=c.developer LEFT JOIN signin_members m ON m.app=c.id
    WHERE c.developer=? AND ${eligible} ORDER BY c.name COLLATE NOCASE,c.id`);
  const byOwner=query('SELECT * FROM signin_groups WHERE developer=? ORDER BY rowid');
  const label=g=>codec.open('sign-in-group',g.developer,g.id,g.label);
  function portal(owner) {
    if(!codec||!verified.get(owner))return {verified:false,groups:[],apps:[]};
    const apps=choices.all(owner);
    return {verified:true,apps,groups:byOwner.all(owner).map(g=>({
      id:g.id,version:g.version,name:label(g),apps:apps.filter(a=>a.groupId===g.id).map(a=>a.id)
    }))};
  }
  function change(owner,input) {
    if(!input||!['save','delete'].includes(input.action))return null;
    db.exec('BEGIN IMMEDIATE');
    try{
      const current=portal(owner);
      if(!current.verified)return null;
      const previous=current.groups.find(g=>g.id===input.id);
      if(input.id!==undefined&&(!previous||input.version!==previous.version))return null;
      if(input.action==='delete'){
        if(!previous)return null;
        query('DELETE FROM signin_groups WHERE id=? AND developer=?').run(previous.id,owner);
      }else{
        const {apps}=input;
        const name=typeof input.name==='string'?input.name.trim().normalize('NFC'):'';
        if(!name||name.length>60||/[\p{Cc}\p{Cf}]/u.test(name)||(!previous&&current.groups.length>=30)||
           current.groups.some(g=>g.id!==input.id&&g.name.toLowerCase()===name.toLowerCase())||
           !Array.isArray(apps)||apps.length>30||new Set(apps).size!==apps.length||
           apps.some(id=>!current.apps.some(a=>a.id===id&&(!a.groupId||a.groupId===previous?.id))))return null;
        const id=previous?.id??randomUUID();
        const value=codec.seal('sign-in-group',owner,id,name);
        query('DELETE FROM signin_members WHERE group_id=?').run(id);
        query(`INSERT INTO signin_groups VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET
          label=excluded.label, version=excluded.version`).run(id,owner,value,randomUUID());
        const add=query('INSERT INTO signin_members VALUES(?,?)');
        for(const app of apps)add.run(app,id);
      }
      const result=portal(owner);
      db.exec('COMMIT');
      return result;
    }finally{if(db.isTransaction)db.exec('ROLLBACK');}
  }
  function group(client,owner) {
    const row=match.get(client);
    if(!codec||!row)return null;
    const apps=visible.all(row.id,owner,owner);
    if(!apps.some(app=>app.client===client))return null;
    return {id:row.id,version:row.version,developer:row.developer,name:label(row),apps};
  }
  return {portal,change,group};
}

// A hint lives only as long as its browser session AND its exact source grant.
// Store no second copy of a bearer token. Keep account opt-outs across unlink.
export function signInPreferences(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS signin_disabled(owner TEXT NOT NULL,group_id TEXT NOT NULL,
      PRIMARY KEY(owner,group_id)) STRICT;
    CREATE TABLE IF NOT EXISTS signin_choices(session TEXT NOT NULL,group_id TEXT NOT NULL,
      version TEXT NOT NULL,grant_id TEXT NOT NULL,PRIMARY KEY(session,group_id)) STRICT;
    CREATE INDEX IF NOT EXISTS signin_grant ON signin_choices(grant_id);
    CREATE TRIGGER IF NOT EXISTS signin_session_end AFTER DELETE ON account_sessions BEGIN
      DELETE FROM signin_choices WHERE session=OLD.hash;
    END;
    CREATE TRIGGER IF NOT EXISTS signin_grant_end AFTER DELETE ON app_link_grants BEGIN
      DELETE FROM signin_choices WHERE grant_id=OLD.grant_id;
    END;
    CREATE TRIGGER IF NOT EXISTS signin_account_end AFTER DELETE ON identity_profiles BEGIN
      DELETE FROM signin_disabled WHERE owner=OLD.owner;
    END;
    CREATE TRIGGER IF NOT EXISTS signin_optout AFTER INSERT ON signin_disabled BEGIN
      DELETE FROM signin_choices WHERE group_id=NEW.group_id AND session IN
        (SELECT hash FROM account_sessions WHERE owner=NEW.owner);
    END;
  `);
  const disabled=db.prepare('SELECT 1 FROM signin_disabled WHERE owner=? AND group_id=?');
  const off=db.prepare('INSERT OR IGNORE INTO signin_disabled VALUES(?,?)');
  const on=db.prepare('DELETE FROM signin_disabled WHERE owner=? AND group_id=?');
  const recent=db.prepare(`SELECT c.rowid AS sequence,g.client,c.grant_id AS grantId
    FROM signin_choices c JOIN app_link_grants g ON g.grant_id=c.grant_id
    WHERE c.session=? AND c.group_id=? AND c.version=? AND g.owner=?`);
  const any=db.prepare('SELECT 1 FROM signin_choices WHERE session=? LIMIT 1');
  const remember=db.prepare(`INSERT OR REPLACE INTO signin_choices(session,group_id,version,grant_id)
    SELECT s.hash,?,?,g.grant_id FROM account_sessions s JOIN app_link_grants g ON s.owner=g.owner
    WHERE s.hash=? AND g.client=? AND g.grant_id=? AND NOT EXISTS
      (SELECT 1 FROM signin_disabled WHERE owner=s.owner AND group_id=?)`);
  return {
    enabled:(owner,id)=>!disabled.get(owner,id),
    set:(owner,id,enabled)=>(enabled?on:off).run(owner,id),
    any:hash=>!!any.get(hash),
    choice:(session,group)=>recent.get(session.hash,group.id,group.version,session.owner),
    remember:(hash,group,client,grant)=>remember.run(group.id,group.version,hash,client,grant,group.id),
  };
}
