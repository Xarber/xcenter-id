// SPDX-License-Identifier: AGPL-3.0-only
// Project only named properties from the immediate DAV:prop child. Nested
// elements (for example a REPORT filter) never grant access to resource data.
import {createHash} from 'node:crypto';
import {mailboxHost} from './service-domains.mjs';

const namespaces={d:'DAV:',c:'urn:ietf:params:xml:ns:caldav',a:'urn:ietf:params:xml:ns:carddav',cs:'http://calendarserver.org/ns/',i:'http://apple.com/ns/ical/'};
const prefix=new Map(Object.entries(namespaces).map(([name,value])=>[value,name]));
export const escapeXML=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));
const principal='<d:href>/dav/</d:href>';
const privileges=(...names)=>names.map(name=>'<d:privilege><d:'+name+'/></d:privilege>').join('');
const readable=privileges('read','read-current-user-privilege-set');
const membership=readable+privileges('bind','unbind');
const writable=membership+privileges('write','write-properties');
const editable=readable+privileges('write-content');
const propstat=(values,status)=>'<d:propstat><d:prop>'+values+'</d:prop><d:status>HTTP/1.1 '+status+'</d:status></d:propstat>';

export function davProperties({root,format,kind,username,token,content,report,preferences,identifier}){
  const instruction=root?.children.find(node=>node.uri==='DAV:'&&['prop','propname','allprop'].includes(node.local));
  const namesOnly=instruction?.local==='propname';
  const requested=instruction?.local==='prop'?new Map():null;
  if(requested){
    for(const {uri,local} of instruction.children){
      // Saxes validates local names. Bound reflected namespaces, including a
      // request for a large set of missing properties on a depth-one listing.
      const key=(prefix.get(uri)??uri+'#')+':'+local;
      const element=prefix.has(uri)?'<'+key+'/>':uri?'<p:'+local+' xmlns:p="'+escapeXML(uri)+'"/>':'<'+local+'/>';
      requested.set(key,element);
    }
    if([...requested.values()].join('').length>8192)throw RangeError('Too many requested properties');
  }
  const wants=key=>!requested||requested.has(key);
  const tasks=kind==='reminders',calendar=kind==='calendar'||tasks;
  const namespace=calendar?'c':'a';
  const dataKey=namespace+':'+format?.data;
  const includeBody=Boolean(report&&requested?.has(dataKey));
  const start='<d:multistatus '+Object.entries(namespaces).map(([k,v])=>'xmlns:'+k+'="'+v+'"').join(' ')+'>';
  let syncToken;
  function response(target,type,row){
    const missing=requested&&new Map(requested);
    let ok='';
    function add(key,value,language){
      if(!wants(key))return;
      missing?.delete(key);
      const name=key==='cs:getctag'?key+' xmlns:cs="'+namespaces.cs+'"':key;
      const lang=language?' xml:lang="'+escapeXML(language)+'"':'';
      ok+=namesOnly||value===null?'<'+name+'/>':'<'+name+lang+'>'+value+'</'+key+'>';
    }
    if(type!=='item'&&identifier&&wants('d:resource-id'))add('d:resource-id',namesOnly?null:'<d:href>'+identifier(target)+'</d:href>');
    add('d:current-user-principal',principal);
    add('d:owner',principal);
    add('d:current-user-privilege-set',type==='item'?editable:type==='collection'?(preferences?writable:membership):readable);
    if(type==='principal'){
      add('d:resourcetype','<d:principal/>');
      add('d:principal-URL',principal);
      add('d:displayname',escapeXML(username||'X-Center ID'));
      add('d:alternate-URI-set',null);
      add('d:group-membership',null);
      add('c:calendar-home-set','<d:href>/dav/calendar/</d:href>');
      add('a:addressbook-home-set','<d:href>/dav/contacts/</d:href>');
      add('c:calendar-user-type','INDIVIDUAL');
      if(username)add('c:calendar-user-address-set','<d:href>mailto:'+escapeXML(username+'@'+mailboxHost)+'</d:href>');
    }else if(type==='item'){
      add('d:resourcetype',null);
      add('d:getetag',escapeXML(row.tag));
      add('d:getcontenttype',format.media);
      add('d:getcontentlength',row.size);
      if(wants('d:getlastmodified'))add('d:getlastmodified',new Date(row.modified).toUTCString());
      if(includeBody)add(dataKey,escapeXML(content(row)));
    }else{
      const collection=type==='collection';
      const values=collection&&preferences&&['d:displayname','i:calendar-color','i:calendar-order','c:calendar-description','a:addressbook-description'].some(wants)
        ?preferences():{};
      add('d:displayname',collection?escapeXML(values.title?.text??format.name):'X-Center ID',values.title?.lang);
      add('d:resourcetype','<d:collection/>'+(collection?'<'+namespace+':'+format.resource+'/>':''));
      // Some existing clients begin discovery directly on their configured home.
      if(type==='home')add(namespace+':'+format.home,'<d:href>'+target+'</d:href>');
      if(collection){
        if(preferences){
          const description=values.description;
          add(calendar?'c:calendar-description':'a:addressbook-description',escapeXML(description?.text??('X-Center ID '+format.name)),description?.lang);
          if(calendar){
            add('i:calendar-color',escapeXML(values.color?.text??(tasks?'#9370DBFF':'#3666EBFF')));
            add('i:calendar-order',escapeXML(values.order?.text??(tasks?'1':'0')));
          }
        }
        if(wants('cs:getctag')||wants('d:sync-token')){
          if(!namesOnly)syncToken??=token();
          add('cs:getctag',namesOnly?null:createHash('sha256').update(syncToken).digest('hex'));
          add('d:sync-token',syncToken);
        }
        add('d:supported-report-set',['d:sync-collection',namespace+':'+format.resource+'-query',namespace+':'+format.resource+'-multiget']
          .map(report=>'<d:supported-report><d:report><'+report+'/></d:report></d:supported-report>').join(''));
        if(calendar){
          add('c:supported-calendar-component-set',tasks?'<c:comp name="VTODO"/>':'<c:comp name="VEVENT"/>');
          add('c:supported-calendar-data','<c:calendar-data content-type="text/calendar" version="2.0"/>');
        }else add('a:supported-address-data','<a:address-data-type content-type="text/vcard" version="3.0"/><a:address-data-type content-type="text/vcard" version="4.0"/>');
      }
    }
    return '<d:response><d:href>'+escapeXML(target)+'</d:href>'+
      (ok||!missing?.size?propstat(ok,'200 OK'):'')+
      (missing?.size?propstat([...missing.values()].join(''),'404 Not Found'):'')+'</d:response>';
  }
  return {start,response,includeBody};
}
