// SPDX-License-Identifier: AGPL-3.0-only
// Only shapes and re-encoded in-package rasters are returned. The client
// receives no XML, paths, package URLs, scripts or external references.
import sharp from 'sharp';
import {children,descendants,parseXml} from './office-xml.mjs';

const unit={cm:1,mm:0.1,in:2.54,pt:2.54/72,pc:2.54/6,px:2.54/96};
function length(value){
  const match=/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(cm|mm|in|pt|pc|px)$/.exec(value);
  return match?Number(match[1])*unit[match[2]]:value==='0'?0:NaN;
}
const color=value=>/^#[\da-f]{6}$/i.test(value)?value:undefined;
function bounded(x,y,w,h){
  return [x,y,w,h].every(n=>Number.isFinite(n)&&Math.abs(n)<=4)&&w>0&&h>0?{x,y,w,h}:null;
}

export function slideImageReader(member){
  let attempts=0;
  return async path=>{
    if(!/^(?:Pictures|ppt\/media)\/[a-z0-9_-][a-z0-9._-]*\.(?:png|jpe?g)$/i.test(path)||attempts>=4)return;
    attempts++;
    try{
      const data=member(path,1024*1024);
      if(!data||data.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'&&data.subarray(0,3).toString('hex')!=='ffd8ff')return;
      return (await sharp(data,{limitInputPixels:16000000})
        .resize({width:512,height:512,fit:'inside',withoutEnlargement:true}).png().toBuffer()).toString('base64');
    }catch{return;}
  };
}

function styleIndex(document,member){
  const sources=[document];
  try{
    const styles=member('styles.xml');
    if(styles)sources.unshift(parseXml(styles));
  }catch{/* Optional styles may be unavailable in older documents. */}
  function index(tag){
    const map=new Map();
    for(const source of sources)for(const node of descendants(source,tag)){
      const name=node.attributes['style:name'];
      if(name)map.set(name,node);
    }
    return map;
  }
  const styles=index('style');
  const pages=index('page-layout');
  const masters=index('master-page');
  const props=new Map();
  function properties(name){
    if(!name)return {};
    if(props.has(name))return props.get(name);
    let node=styles.get(name);
    const result={};
    for(let depth=0;node&&depth<8;depth++){
      for(const entry of node.children){
        if(!entry.name.endsWith('-properties'))continue;
        for(const [key,value] of Object.entries(entry.attributes)){
          if(!Object.hasOwn(result,key)&&/^(?:fo:|draw:)/.test(key))result[key]=value;
        }
      }
      node=styles.get(node.attributes['style:parent-style-name']);
    }
    props.set(name,result);
    return result;
  }
  return {properties,pages,masters};
}

export async function odpLayout(document,page,member,text){
  const {properties,pages,masters}=styleIndex(document,member);
  const master=masters.get(page.attributes['draw:master-page-name']);
  const layout=pages.get(master?.attributes['style:page-layout-name']);
  const dims=children(layout,'page-layout-properties')[0]?.attributes;
  const w=length(dims?.['fo:page-width']),h=length(dims?.['fo:page-height']);
  const valid=w>0&&h>0&&w<2000&&h<2000&&w/h>=.5&&w/h<=4;
  const width=valid?w:28,height=valid?h:15.75;
  const definition=properties(page.attributes['draw:style-name']);
  const background=color(definition['draw:fill-color'])??color(properties(master?.attributes['draw:style-name'])['draw:fill-color']);
  const image=slideImageReader(member);
  const rectangles=[];
  let visits=0;
  async function visit(node){
    if(++visits>150)return;
    if(node.name==='g'||node===page){
      for(const item of node.children){
        if(visits>=150)break;
        await visit(item);
      }
      return;
    }
    if(!['frame','rect','custom-shape','ellipse'].includes(node.name))return;
    const a=node.attributes;
    const bounds=bounded(length(a['svg:x']??'0')/width,length(a['svg:y']??'0')/height,
      length(a['svg:width'])/width,length(a['svg:height'])/height);
    if(!bounds)return;
    const path=children(node,'image')[0]?.attributes['xlink:href'];
    const preview=path?await image(path):undefined;
    const paragraphs=descendants(node,'p').slice(0,25);
    const value=paragraphs.map(p=>text(p).slice(0,2000)).join('\n');
    const style={...properties(a['presentation:style-name']),...properties(a['draw:style-name']),
      ...properties(paragraphs[0]?.attributes['text:style-name']),
      ...properties(descendants(paragraphs[0],'span')[0]?.attributes['text:style-name'])};
    const fill=style['draw:fill']!=='none'?color(style['draw:fill-color']):undefined;
    const alignment=style['fo:text-align'];
    const align=alignment==='center'?'center':['right','end'].includes(alignment)?'right':'left';
    const title=a['presentation:class']==='title';
    const font=Math.min(.35,Math.max(.012,length(style['fo:font-size'])/height||(title ? .085 : .05)));
    if(value||fill||preview)rectangles.push({...bounds,text:value,font,align,bold:title||style['fo:font-weight']==='bold',
      fill,ink:color(style['fo:color']),preview,ellipse:node.name==='ellipse'});
  }
  await visit(page);
  return {aspect:width/height,rectangles,...(background?{background}:{})};
}

// DrawingML group coordinates have their own origin and extent. Convert
// child positions into the slide's coordinate space without reordering them.
export function slideShapes(tree,width,height){
  const result=[];
  let visited=0;
  function walk(node,ox,oy,sx,sy){
    for(const shape of node?.children??[]){
      if(++visited>200||result.length>=100)break;
      if(shape.name!=='grpSp'){
        if(['sp','pic','graphicFrame'].includes(shape.name))result.push({shape,project:box=>box&&
          bounded(ox+sx*box.x,oy+sy*box.y,sx*box.w,sy*box.h)});
        continue;
      }
      const transform=children(children(shape,'grpSpPr')[0],'xfrm')[0];
      const attrs=name=>children(transform,name)[0]?.attributes;
      const origin=attrs('off'),extent=attrs('ext'),base=attrs('chOff'),size=attrs('chExt');
      if(!origin||!extent||!base||!size){walk(shape,ox,oy,sx,sy);continue;}
      const dx=Number(extent.cx)/Number(size.cx),dy=Number(extent.cy)/Number(size.cy);
      if(!(dx>0&&dy>0&&Number.isFinite(dx)&&Number.isFinite(dy)))continue;
      walk(shape,ox+sx*(Number(origin.x)-dx*Number(base.x))/width,
        oy+sy*(Number(origin.y)-dy*Number(base.y))/height,sx*dx,sy*dy);
    }
  }
  walk(tree,0,0,1,1);
  return result;
}

export function slideTable(table,box,fillOf,text,capacity){
  const rows=children(table,'tr').slice(0,40);
  const columns=children(children(table,'tblGrid')[0],'gridCol').slice(0,32);
  if(!rows.length||!columns.length||capacity<=0)return [];
  function sizes(nodes,key){
    const values=nodes.map(node=>{
      const size=Number(node.attributes[key]);
      return Number.isFinite(size)&&size>0&&size<=1e10?size:1;
    });
    const total=values.reduce((sum,n)=>sum+n,0);
    return values.map(n=>n/total);
  }
  const widths=sizes(columns,'w'),heights=sizes(rows,'h');
  const result=[];
  let y=box.y;
  for(const [row,tr] of rows.entries()){
    let x=box.x;
    for(const [col,tc] of children(tr,'tc').slice(0,widths.length).entries()){
      if(result.length>=capacity)return result;
      if(!['1','true'].includes(tc.attributes.hMerge)&&!['1','true'].includes(tc.attributes.vMerge)){
        const span=(values,index,n)=>values.slice(index,index+Math.max(1,Math.min(values.length,Number(n)||1))).reduce((a,b)=>a+b,0);
        const w=span(widths,col,tc.attributes.gridSpan)*box.w,h=span(heights,row,tc.attributes.rowSpan)*box.h;
        result.push({x,y,w,h,cell:true,text:text(tc,8).join('\n'),font:Math.min(.045,h*.45),
          ink:fillOf(descendants(tc,'rPr')[0])??'#172033',bold:row===0,
          fill:fillOf(children(tc,'tcPr')[0])??(row===0?'#dce7fe':row%2?'#ffffff':'#f1f5fb')});
      }
      x+=widths[col]*box.w;
    }
    y+=heights[row]*box.h;
  }
  return result;
}
