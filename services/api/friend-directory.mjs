// SPDX-License-Identifier: AGPL-3.0-only
import {profilePrefix} from './account-metadata.mjs';

// The dashboard reads both relationship lists and their public fields in one
// short SQLite snapshot. The application friends scope has a smaller contract.
export const linksQuery=`SELECT id,CASE WHEN first=? THEN second ELSE first END AS owner,created
  FROM friendships WHERE first=? OR second=? ORDER BY created DESC`;
export const linkQuery=`SELECT id,CASE WHEN first=? THEN second ELSE first END AS owner,created
  FROM friendships WHERE id=? AND (first=? OR second=?)`;

// Keep the relationship ID check even when a caller supplies a list adapter
// that doesn't narrow its query. Never retry a missing or revoked link.
export function selectedFriend(friends,owner,relationship){
  if(!friends||!owner||typeof relationship!=='string'||!relationship)return;
  return friends.list(owner,relationship).find(row=>row.id===relationship);
}
export const requestsQuery=`SELECT id,sender,created FROM friend_requests
  WHERE recipient=? AND created>? ORDER BY created DESC LIMIT 100`;
export const requestLifetime=7*86400_000;

const publicIdentity=`JOIN accounts a ON a.id=r.owner
  JOIN identity_profiles p ON p.owner=r.owner
  LEFT JOIN account_flags f ON f.owner=r.owner
  WHERE NOT EXISTS (SELECT 1 FROM account_restrictions WHERE owner=r.owner)`;

const revisionLength=profilePrefix.length+16; // 12-byte nonce in base64url

export function createFriendDirectory(db,{adminIds,profile,available,clock=()=>performance.now()}){
  // Every encrypted profile write replaces the nonce. Cache only the presence
  // bit for that revision, never the photo, response or a visibility decision.
  const pictures=new Map();
  function hasPicture(row,now){
    if(!row.revision)return false;
    const visible=JSON.parse(row.public_fields);
    if(!Array.isArray(visible)||!visible.includes('picture'))return false;
    const revision=row.revision;
    const sealed=revision.length===revisionLength&&revision.startsWith(profilePrefix);
    const saved=sealed&&pictures.get(row.owner);
    if(saved&&saved.revision===revision&&saved.until>now)return saved.present;
    const present=!!profile(row.owner)?.picture;
    if(sealed){
      pictures.delete(row.owner);
      if(pictures.size>=2048)pictures.delete(pictures.keys().next().value);
      pictures.set(row.owner,{revision,present,until:now+30000});
    }
    return present;
  }
  function person({id,username,admin,verified,owner}){
    return {id,username,verified:verified===1,admin:adminIds.has(owner)||admin===1};
  }
  // openFriends initializes these tables after the accounts service starts.
  let members,incoming;
  return function directory(owner,contactReference){
    members??=db.prepare(`SELECT r.id,r.owner,r.created,p.username,f.verified,f.admin,f.public_fields,
      CASE WHEN instr(f.public_fields,'"picture"')>0 THEN substr(p.given_name,1,?) END AS revision
      FROM (${linksQuery}) r ${publicIdentity} ORDER BY r.created DESC`);
    incoming??=db.prepare(`SELECT r.id,r.owner,p.username,f.verified,f.admin
      FROM (SELECT id,sender AS owner,created FROM (${requestsQuery})) r
      ${publicIdentity} ORDER BY r.created DESC`);
    const now=clock();
    db.exec('BEGIN');
    try {
      if(!available(owner)){
        db.exec('COMMIT');
        return {friends:[],requests:[]};
      }
      const friends=members.all(revisionLength,owner,owner,owner).map(row=>{
        const contactLinkKey=contactReference?.(owner,row.owner,row.id);
        return {...person(row),created:row.created,...(contactLinkKey?{contactLinkKey}:{}),
          avatar:hasPicture(row,now)?'/public/profiles/'+row.username+'/avatar':null};
      });
      const requests=incoming.all(owner,Date.now()-requestLifetime).map(person);
      db.exec('COMMIT');
      return {friends,requests};
    } catch(error) {
      if(db.isTransaction)db.exec('ROLLBACK');
      throw error;
    }
  };
}
