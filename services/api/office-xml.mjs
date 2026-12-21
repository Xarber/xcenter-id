// SPDX-License-Identifier: AGPL-3.0-only
import {SaxesParser} from 'saxes';
const xmlLimit=1024*1024;
export const children=(node,name)=>node?.children.filter(child=>child.name===name)??[];

export function parseXml(bytes){
  if(!bytes||bytes.length>xmlLimit)throw new Error('Document metadata is missing or exceeds the preview limit.');
  const document={children:[],text:'',content:[]};
  const stack=[document];
  let count=0;
  const parser=new SaxesParser({xmlns:false});
  parser.on('doctype',()=>{throw new Error('Document types are unsupported.');});
  parser.on('opentag',tag=>{
    if(++count>50000||stack.length>48)throw new Error('Document XML exceeds the preview limit.');
    const node={name:tag.name.split(':').at(-1),attributes:tag.attributes,text:'',children:[],content:[]};
    stack.at(-1).children.push(node);
    stack.at(-1).content.push(node);
    stack.push(node);
  });
  const add=content=>{stack.at(-1).text+=content;stack.at(-1).content.push(content);};
  parser.on('text',add);
  parser.on('cdata',add);
  parser.on('closetag',()=>stack.pop());
  parser.write(new TextDecoder('utf-8',{fatal:true}).decode(bytes)).close();
  return document.children[0];
}

export function descendants(node,name){
  const found=[];
  function walk(item){
    if(item.name===name)found.push(item);
    for(const child of item.children)walk(child);
  }
  if(node)walk(node);
  return found;
}
