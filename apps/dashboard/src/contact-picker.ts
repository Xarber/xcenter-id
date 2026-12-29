// SPDX-License-Identifier: AGPL-3.0-only
import {folded} from './directory-list.ts';

export type ContactChoice={name:string;uid:string;label:string;ambiguous:boolean};

// Keep server identifiers out of display-name search. Compare names once
// per book so typing only filters prepared keys.
export function contactPicker(contacts:ContactChoice[],locale:string){
  const compare=typeof Intl!=='undefined'&&typeof Intl.Collator==='function'
    ?new Intl.Collator(locale,{sensitivity:'base',numeric:true}).compare
    :(a:string,b:string)=>a.localeCompare(b);
  const ordered=contacts.slice().sort((a,b)=>compare(a.label,b.label));
  const keys=ordered.map(contact=>folded(contact.label));
  return (query:string)=>{
    const text=folded(query);
    return text?ordered.filter((_,i)=>keys[i].includes(text)):ordered;
  };
}
