// SPDX-License-Identifier: AGPL-3.0-only
export const addressKeys=['box','extension','street','city','region','postalCode','country'] as const;
export type ContactAttribute={
  id?:number;kind:'phone'|'email'|'address'|'url'|'date'|'related'|'custom';label:string;value:string;
}&Partial<Record<typeof addressKeys[number],string>>;
const detailKeys=['nickname','department','jobTitle','birthday','firstName','lastName','middleName','namePrefix','nameSuffix',
  'phoneLabel','emailLabel','url','availability','status','privacy','priority','categories'] as const;
export type Details=Partial<Record<typeof detailKeys[number],string>>&{
  email?:string;phone?:string;
  attributes?:ContactAttribute[];moreAttributes?:boolean;photo?:string|null;hasPhoto?:boolean;reminderMinutes?:number|null;
};
export function searchDetails(entry:Details){
  return [entry.nickname,entry.department,entry.jobTitle,entry.firstName,entry.lastName,entry.categories,entry.url,
    ...(entry.attributes??[]).flatMap(row=>[row.label,row.value,...addressKeys.map(name=>row[name])])];
}
// Partial updates are important for synchronized vCards. Never round-trip all
// client fields, remove unprojected entries, or send a thumbnail as the original.
export function detailPatch(current:Details,prior?:Details):Record<string,unknown>{
  const delta:Record<string,unknown>={};
  for(const key of [...detailKeys,'photo','reminderMinutes'] as const){
    const value=current[key];
    if(value!==undefined&&value!==prior?.[key])delta[key]=value;
  }
  const attributes=current.attributes??[],saved=prior?.attributes??[];
  const changes:Partial<ContactAttribute & {remove:boolean}>[]=[];
  for(const original of saved){
    if(!attributes.some(item=>item.id===original.id))changes.push({kind:original.kind,id:original.id,remove:true});
  }
  for(const item of attributes){
    if(item.id===undefined){
      if(item.value.trim()||item.label.trim()||addressKeys.some(k=>item[k]?.trim()))changes.push({...item});
      continue;
    }
    const original=saved.find(other=>other.id===item.id);
    const change:Partial<ContactAttribute>={id:item.id,kind:item.kind};
    for(const key of ['label','value',...addressKeys] as const)if(item[key]!==original?.[key])change[key]=item[key];
    if(Object.keys(change).length>2)changes.push(change);
  }
  if(changes.length)delta.attributeChanges=changes;
  return delta;
}
export function localBirthday(value?:string){
  if(!value||!/^\d{4}-\d\d-\d\d$/.test(value))return;
  const date=new Date(value+'T12:00:00');
  return Number.isFinite(+date)?date:undefined;
}
export type DirectoryContact=Details & {
  id:string;tag?:string;title:string;notesTruncated?:boolean;company?:string;notes?:string;
  additionalMethods?:number;
};
export function additionalMethods(item:DirectoryContact){
  return item.additionalMethods??item.attributes?.filter(row=>row.kind==='email'||row.kind==='phone').length??0;
}
export function contactAction(key:string,value:string,web:boolean){
  if(key==='email'&&/^[^\s@,;:?<>]+@[^\s@,;:?<>]+$/.test(value))return 'mailto:'+encodeURIComponent(value).replace('%40','@');
  const tel=value.replace(/^tel:/i,'').replace(/[ ().-]/g,'');
  if(key==='phone'&&!web&&/^\+?\d{3,18}$/.test(tel))return 'tel:'+tel;
  if(key==='url'&&/^https?:\/\/\S+$/i.test(value)){
    try{const url=new URL(value);if(!url.username&&!url.password&&url.hostname)return url.href;}catch{}
  }
  return '';
}
export function completeFields(item:Details,prior?:Details){
  if(item.emailLabel?.trim()&&!item.email?.trim()&&!prior?.email)return false;
  if(item.phoneLabel?.trim()&&!item.phone?.trim()&&!prior?.phone)return false;
  if(item.url&&item.url!==prior?.url&&!contactAction('url',item.url,true))return false;
  return (item.attributes??[]).every(row=>{
    if(row.id!==undefined&&prior?.attributes?.includes(row))return true;
    if(row.kind==='address')return addressKeys.some(k=>row[k]?.trim());
    if(!row.value.trim()&&!row.label.trim())return row.id===undefined;
    if(row.kind==='custom'&&!row.label.trim())return false;
    return !!row.value.trim()&&(row.kind!=='url'||!!contactAction('url',row.value,true));
  });
}
