// SPDX-License-Identifier: AGPL-3.0-only
// The hosted book and legacy DAV adapter agree on group and UID handling.
export function cardProperties(card){
  const lines=card.replace(/\r?\n[ \t]/g,'').split(/\r?\n/);
  const property=name=>{
    const prefix=new RegExp('^'+name+'(?:;[^:]*)?:','i');
    const matches=lines.filter(line=>prefix.test(line));
    if(matches.length!==1)return null;
    const value=matches[0].replace(prefix,'').trim();
    return value&&value.length<=512&&!/[\x00-\x1f\x7f]/.test(value)?value:null;
  };
  // Contact groups (vCard 4 KIND, Apple's X-ADDRESSBOOKSERVER-KIND) cannot be a friend.
  const group=lines.some(line=>/^(?:KIND|X-ADDRESSBOOKSERVER-KIND)(?:;[^:]*)?:\s*group\s*$/i.test(line));
  return {uid:group?null:property('UID'),label:property('FN')?.replace(/\\([\\,;])/g,'$1')};
}

export function contactChoice(row,decrypt){
  const {uid,label}=cardProperties(decrypt(row));
  if(uid)return {name:row.name,uid,label:label??row.name,tag:row.tag};
}

export function markDuplicates(entries){
  const unique=new Set(),duplicates=new Set();
  for(const entry of entries){
    if(unique.has(entry.uid))duplicates.add(entry.uid);
    else unique.add(entry.uid);
  }
  return entries.map(entry=>({...entry,ambiguous:duplicates.has(entry.uid)}));
}
