// SPDX-License-Identifier: AGPL-3.0-only
import {searchDetails} from './directory-fields.ts';
import type {DirectoryEntry} from './pending-directory.ts';

export const contactName=(item:DirectoryEntry)=>item.title||item.company||item.email||item.id;
export function folded(value:string){
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLocaleLowerCase();
}

// One collator per address book, not one setup per comparison or keystroke.
// Only build the searchable projections when somebody actually searches.
export function directoryList(items:DirectoryEntry[],calendar:boolean,locale:string){
  const compare=!calendar&&typeof Intl!=='undefined'&&typeof Intl.Collator==='function'
    ?new Intl.Collator(locale,{sensitivity:'base'}).compare:(a:string,b:string)=>a.localeCompare(b);
  let ordered:DirectoryEntry[]|undefined;
  const index=new WeakMap<DirectoryEntry,string[]>();
  return (key:string)=>{
    ordered??=items.slice().sort(calendar?(a,b)=>(a.start??'').localeCompare(b.start??''):
      (a,b)=>compare(contactName(a),contactName(b)));
    if(!key)return ordered;
    return ordered.filter(item=>{
      let values=index.get(item);
      if(!values){
        const fields=[item.title,item.phone,item.email,item.company,item.location,item.start,item.notes,...searchDetails(item)];
        values=fields.flatMap(value=>value?[folded(value)]:[]);
        index.set(item,values);
      }
      return values.some(text=>text.includes(key));
    });
  };
}
