// SPDX-License-Identifier: AGPL-3.0-only
import {matchAdminQuery,nextSearchBatch,pageBuffer} from './admin-search.mjs';

const visible="NOT EXISTS (SELECT 1 FROM account_restrictions r WHERE r.owner=p.owner AND r.status='deleted')";
const byteLimit=512*1024;
const sliceMs=4;
const batch=128;
function fullName(person){
  const {givenName,surname}=person;
  return givenName&&surname?givenName+' '+surname:givenName||surname||'';
}

// Usernames are ASCII. SQLite can determine those hits without returning
// an encrypted name or portrait to JS. Other rows still need the same
// case-insensitive, Unicode-aware display-name match as the dashboard.
export function adminProfileSearch(db,open){
  const scan=db.prepare(`SELECT p.owner,p.username,p.surname,
    CASE WHEN instr('@'||lower(p.username),?)=0 THEN p.given_name END AS givenName
    FROM identity_profiles p WHERE p.username>? AND ${visible}
    ORDER BY p.username LIMIT ${batch}`);
  const detail=db.prepare(`SELECT p.owner,p.username,p.given_name AS givenName,p.surname
    FROM identity_profiles p WHERE p.owner=? AND p.username=? AND ${visible}`);
  scan.setReturnArrays(true);
  return async function searchAdminUserPage(query,aborted,page,size){
    const hits=pageBuffer(page,size);
    let cursor='';
    do{
      const deadline=performance.now()+sliceMs;
      let count=0,bytes=0;
      let interrupted=false;
      for(const [owner,username,surname,givenName] of scan.iterate(query,cursor)){
        if(givenName===null||matchAdminQuery(query,fullName(open({owner,username,givenName,surname}))))
          hits.add({owner,username});
        cursor=username;
        count++;
        bytes+=givenName?.length??0;
        if(bytes>=byteLimit||(count%8===0&&performance.now()>=deadline)){
          interrupted=true;
          break;
        }
      }
      if(count<batch&&!interrupted)break;
    }while(await nextSearchBatch(aborted));

    // Keep only identifiers across yields. A renamed or removed account
    // must not be resolved to a different owner who now holds that name.
    const result=hits.result(),items=[];
    let bytes=0,deadline=performance.now()+sliceMs;
    if(!aborted())for(const {owner,username} of result.items){
      const row=detail.get(owner,username);
      if(!row)continue;
      const name=fullName(open(row)),handle='@'+username;
      if(matchAdminQuery(query,handle,name))
        items.push({id:username,title:name||handle,description:handle,username});
      bytes+=row.givenName.length;
      if(bytes>=byteLimit||performance.now()>=deadline){
        if(!await nextSearchBatch(aborted))break;
        bytes=0;
        deadline=performance.now()+sliceMs;
      }
    }
    return {...result,items};
  };
}
