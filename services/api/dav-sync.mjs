// SPDX-License-Identifier: AGPL-3.0-only
// RFC 6578 for the flat default collections. Retain the last 4096 changes
// plus their starting point. Never store deleted vCards or calendar bodies.
import {randomBytes} from 'node:crypto';

const dav='DAV:';
const tokenPrefix='urn:xid:dav:';
const maxBytes=8*1024*1024;
const invalid={status:403,error:'valid-sync-token'};
const malformed={status:400};

function options(root,depth){
  if(root.text.trim())return null;
  const nodes=(parent,name)=>parent.children.filter(node=>node.uri===dav&&node.local===name);
  const tokens=nodes(root,'sync-token'),levels=nodes(root,'sync-level'),props=nodes(root,'prop'),limits=nodes(root,'limit');
  // RFC 6578 appendix A: older clients put scope in Depth instead of
  // sync-level. Collections are flat. Either form still applies to one
  // authenticated owner and one kind. Never combine conflicting forms.
  if(tokens.length!==1||props.length!==1||limits.length>1||tokens[0].children.length)return null;
  if(levels.length===0){
    if(depth!=='1'&&depth!=='infinity')return null;
  }else if(depth!=='0'||levels.length!==1||levels[0].children.length||
    !['1','infinite'].includes(levels[0].text.trim()))return null;
  const token=tokens[0].text.trim();
  let limit=4096;
  if(limits.length){
    const results=nodes(limits[0],'nresults');
    if(results.length!==1||results[0].children.length||!/^\d{1,10}$/.test(results[0].text.trim()))return null;
    limit=Math.min(limit,Number(results[0].text));
    if(!limit)return null;
  }
  return {token,limit,props:props[0].children};
}

export function createDavSync({db,encrypt,decrypt,retention=4096}){
  db.exec(`CREATE TABLE IF NOT EXISTS hosted_dav_changes(
    seq INTEGER PRIMARY KEY AUTOINCREMENT,owner TEXT NOT NULL,kind TEXT NOT NULL,
    token TEXT NOT NULL,encrypted BLOB,UNIQUE(owner,kind,token)) STRICT;
    CREATE INDEX IF NOT EXISTS dav_history ON hosted_dav_changes(owner,kind,seq);`);
  const head=db.prepare('SELECT token FROM hosted_dav_changes WHERE owner=? AND kind=? ORDER BY seq DESC LIMIT 1');
  const start=db.prepare('SELECT seq FROM hosted_dav_changes WHERE owner=? AND kind=? AND token=?');
  const seed=db.prepare(`INSERT INTO hosted_dav_changes(owner,kind,token)
    SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM hosted_dav_changes WHERE owner=? AND kind=?)`);
  const changes=db.prepare('SELECT token,encrypted FROM hosted_dav_changes WHERE owner=? AND kind=? AND seq>? ORDER BY seq');
  const add=db.prepare('INSERT INTO hosted_dav_changes(owner,kind,token,encrypted) VALUES(?,?,?,?)');
  const prune=db.prepare(`DELETE FROM hosted_dav_changes WHERE owner=? AND kind=? AND seq<(
    SELECT seq FROM hosted_dav_changes WHERE owner=? AND kind=? ORDER BY seq DESC LIMIT 1 OFFSET ?)`);
  const purge=db.prepare('DELETE FROM hosted_dav_changes WHERE owner=?');
  const createToken=()=>tokenPrefix+randomBytes(32).toString('base64url');
  function latest(owner,kind){
    const current=head.get(owner,kind);
    if(current)return current.token;
    seed.run(owner,kind,createToken(),owner,kind);
    return head.get(owner,kind).token;
  }
  function record(owner,kind,name){
    const token=createToken();
    add.run(owner,kind,token,encrypt(owner,'changes/'+kind,token,name));
    prune.run(owner,kind,owner,kind,retention);
  }
  function report({owner,kind,root,depth,inventory,item,data}){
    const opts=options(root,depth);
    if(!opts)return malformed;
    const include=opts.props.some(p=>p.uri===data.namespace&&p.local===data.data);
    const [base,cursor,...extra]=opts.token.split('.');
    const point=base&&start.get(owner,kind,base);
    if(extra.length||opts.token&&!point)return invalid;
    let token=base||latest(owner,kind);
    const rows=[];
    let bytes=0;
    function fits(row){
      if(rows.length>=opts.limit)return false;
      if(include)bytes+=row?.size??0;
      return bytes<=maxBytes;
    }
    if(!base||cursor!==undefined){
      // Initial pages walk names in SQLite binary order. Keep the original
      // baseline so writes between pages appear in the following delta.
      let after='';
      if(cursor!==undefined){
        if(!/^[a-zA-Z0-9_-]{39,280}$/.test(cursor))return invalid;
        const encrypted=Buffer.from(cursor,'base64url');
        if(encrypted.toString('base64url')!==cursor)return invalid;
        try{after=decrypt({owner,kind:'cursor/'+kind,name:token,encrypted});}catch{return invalid;}
      }
      for(const row of inventory(after)){
        if(!fits(row)){
          const page=encrypt(owner,'cursor/'+kind,token,rows.at(-1).name).toString('base64url');
          return {rows,token:token+'.'+page,more:true};
        }
        rows.push(row);
      }
    }else{
      // Keep just the last change per resource, ordered by that change. A
      // delete followed by recreation is a changed item, never a tombstone.
      const last=new Map();
      for(const change of changes.all(owner,kind,point.seq)){
        const name=decrypt({owner,kind:'changes/'+kind,name:change.token,encrypted:change.encrypted});
        last.delete(name);
        last.set(name,change.token);
      }
      for(const [name,position] of last){
        const row=item(name);
        if(!fits(row))return {rows,token,more:true};
        rows.push(row??{name,removed:true});
        token=position;
      }
    }
    return {rows,token,more:false};
  }
  return {latest,record,report,revision:(owner,kind)=>head.get(owner,kind)?.token??'',purge:owner=>purge.run(owner)};
}
