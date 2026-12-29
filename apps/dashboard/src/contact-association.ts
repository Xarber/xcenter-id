// SPDX-License-Identifier: AGPL-3.0-only
import type {DirectorySession} from './use-reminders';

type Request=DirectorySession['request'];
export type Friend={id:string;username:string};
type Link={id:string;uid:string;name?:string};
type Index={collection?:string;friends?:Friend[];links?:Link[];matchByTag?:boolean};
type Candidate={name:string;uid:string;ambiguous?:boolean};

export const linkPath=(id:string)=>'friends/'+encodeURIComponent(id)+'/contact-link';
export const bookPath=(id:string,book:string)=>linkPath(id)+'/'+encodeURIComponent(book);

export async function contactAssociations(request:Request,name:string,active:()=>boolean){
  const index:Index=await request('friends/contact-links?view=contacts');
  if(!active())return;
  const byTag=index.matchByTag===true;
  const friends:Friend[]=index.friends??(await request('friends')).friends??[];
  const book=index.collection,links=index.links??[];
  if(!active())return;
  // An older server only understands UID links. Keep its extra lookup
  // confined to that path and reject anything ambiguous.
  let relation:Link|undefined;
  if(byTag)relation=links.find(entry=>entry.name===name);
  else if(book&&links.length&&friends.length){
    const matches:Candidate[]=(await request(bookPath(friends[0].id,book))).contacts;
    const uid=matches.find(entry=>entry.name===name&&!entry.ambiguous)?.uid;
    if(uid)relation=links.find(entry=>entry.uid===uid);
  }
  if(!active())return;
  return {book,byTag,friends,owner:friends.find(entry=>entry.id===relation?.id),
    taken:new Set(links.filter(entry=>entry.id!==relation?.id).map(entry=>entry.id))};
}

export async function contactSelection(request:Request,path:string,draft:{id:string;tag?:string},byTag:boolean){
  if(byTag&&draft.tag)return {name:draft.id,tag:draft.tag,onlyIfAvailable:true};
  const matches:Candidate[]=(await request(path)).contacts;
  const card=matches.find(entry=>entry.name===draft.id&&!entry.ambiguous);
  if(card)return {name:card.name,uid:card.uid,onlyIfAvailable:true};
}
