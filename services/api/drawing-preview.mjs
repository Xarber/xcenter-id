// SPDX-License-Identifier: AGPL-3.0-only
// Only numeric geometry is emitted. Never evaluate PostScript or follow DXF
// references. Generated drawings subsequently pass the normal SVG validator.
function invalid(){throw Error('Unsupported or invalid drawing.');}
function number(value){
  if(typeof value!=='string'||value.length>32||!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[Ee][-+]?\d+)?$/.test(value))invalid();
  const result=Number(value);
  if(!Number.isFinite(result)||Math.abs(result)>1e6)invalid();
  return result;
}
function drawing(x,y,w,h,body){
  if(!body.length||!(w>0&&h>0)||body.length>1900)invalid();
  const svg='<svg viewBox="'+[x,-y-h,w,h].join(' ')+'"><g transform="scale(1 -1)">'+body.join('')+'</g></svg>';
  if(svg.length>1048576)invalid();
  return Buffer.from(svg);
}
const commands=new Map([['moveto','M'],['lineto','L'],['curveto','C'],['closepath','Z']]);
function eps(source){
  const box=source.match(/^%%BoundingBox:[ \t]*([^\r\n]+)/m)?.[1].trim().split(/\s+/).map(number);
  if(box?.length!==4)invalid();
  const body=[],args=[];
  let path='',color='#000',width=1;
  const tokens=source.replace(/%[^\r\n]*/g,'').trim().split(/\s+/);
  if(tokens.length>50000)invalid();
  for(const token of tokens){
    if(commands.has(token)){
      const command=commands.get(token);
      if(args.length!==({M:2,L:2,C:6,Z:0})[command]||!path&&command!=='M')invalid();
      path+=command+args.join(' ');
      if(path.length>8192)invalid();
    }else if(token==='stroke'||token==='fill'||token==='eofill'){
      if(!path||args.length||body.length>=1900)invalid();
      const style=token==='stroke'?'fill="none" stroke="'+color+'" stroke-width="'+width+'"':
        'fill="'+color+'" fill-rule="'+(token==='eofill'?'evenodd':'nonzero')+'"';
      body.push('<path d="'+path+'" '+style+'/>');
      path='';
    }else if(token==='setlinewidth'){
      if(args.length!==1||args[0]<0)invalid();
      width=args[0]||0.5;
    }else if(token==='setgray'||token==='setrgbcolor'){
      if(args.length!==(token==='setgray'?1:3)||args.some(n=>n<0||n>1))invalid();
      const hex=args.map(n=>Math.round(n*255).toString(16).padStart(2,'0')).join('');
      color='#'+(hex.length===2?hex.repeat(3):hex);
    }else if(token==='newpath'||token==='showpage'){
      if(args.length)invalid();
      path='';
    }else{
      if(args.length>=6)invalid();
      args.push(number(token));
      continue;
    }
    args.length=0;
  }
  if(args.length||path)invalid();
  return drawing(box[0],box[1],box[2]-box[0],box[3]-box[1],body);
}
function dxf(source){
  const lines=source.trim().split(/\r?\n/).map(x=>x.trim());
  if(lines.length>100000||lines.length%2)invalid();
  const body=[];
  let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity,inEntities=false;
  function point(x,y){
    left=Math.min(left,x);right=Math.max(right,x);bottom=Math.min(bottom,y);top=Math.max(top,y);
    return x+' '+y;
  }
  for(let i=0;i<lines.length;){
    const type=lines[i+1];
    if(lines[i]!=='0')invalid();
    i+=2;
    const fields=new Map();
    for(;i<lines.length&&lines[i]!=='0';i+=2)fields.set(lines[i],lines[i+1]);
    if(type==='SECTION'){inEntities=fields.get('2')==='ENTITIES';continue;}
    if(type==='ENDSEC'){inEntities=false;continue;}
    if(!inEntities)continue;
    if(body.length>=1900)invalid();
    const get=code=>number(fields.get(String(code)));
    const x=get(10),y=get(20);
    if(type==='LINE'){
      body.push('<path d="M'+point(x,y)+'L'+point(get(11),get(21))+'"/>');
    }else if(type==='CIRCLE'){
      const r=get(40);
      if(!(r>0))invalid();
      point(x-r,y-r);point(x+r,y+r);
      body.push('<circle cx="'+x+'" cy="'+y+'" r="'+r+'"/>');
    }else invalid();
  }
  const span=Math.max(right-left,top-bottom);
  if(!(span>0))invalid();
  const pad=span/30;
  return drawing(left-pad,bottom-pad,right-left+2*pad,top-bottom+2*pad,
    ['<g fill="none" stroke="#5486ce" stroke-width="'+span/340+'">'+body.join('')+'</g>']);
}
export function drawingFormat(bytes){
  const header=bytes.subarray(0,128).toString('latin1');
  if(/^%!PS-Adobe-[\d.]+ EPSF-[\d.]+[\r\n]/.test(header))return 'eps';
  if(/^\s*0\s+SECTION\s+2\s+(?:HEADER|ENTITIES)\b/.test(header))return 'dxf';
}
export function drawingSvg(bytes){
  const format=drawingFormat(bytes);
  if(!format)return bytes;
  const source=bytes.toString('latin1');
  return format==='eps'?eps(source):dxf(source);
}
