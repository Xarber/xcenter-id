// SPDX-License-Identifier: AGPL-3.0-only
export function parseEditableSheet(text:string,separator:string){
  const rows:string[][]=[];
  let row:string[]=[],value='',quoted=false,closed=false;
  const finishCell=()=>{row.push(value);value='';closed=false;};
  const finishRow=()=>{finishCell();rows.push(row);row=[];};
  for(let i=0;i<text.length;i++){
    const character=text[i];
    if(quoted){
      if(character==='"'){
        if(text[i+1]==='"'){value+='"';i++;}
        else{quoted=false;closed=true;}
      }else value+=character;
    }else if(character===separator)finishCell();
    else if(character==='\r'||character==='\n'){
      if(character==='\r'&&text[i+1]==='\n')i++;
      finishRow();
    }else if(character==='"'&&!value&&!closed)quoted=true;
    else if(character==='"'||closed)return null;
    else value+=character;
    if(rows.length>40||row.length>=12||value.length>2000)return null;
  }
  if(quoted)return null;
  if(row.length||value||closed||!rows.length)finishRow();
  if(rows.length>40||rows.some(item=>item.length>12))return null;
  return rows;
}

export function columnName(index:number){
  let name='';
  for(let n=index+1;n>0;n=Math.floor((n-1)/26))name=String.fromCharCode(65+(n-1)%26)+name;
  return name;
}

export function previewSlides(text:string){
  const pages=text.split(/^[ \t]*---[ \t]*\r?$/m);
  return pages.length<=200?pages:null;
}

export function serializeGrid(draft:string,separator:string,rows:string[][]){
  const bom=draft.startsWith('\ufeff')?'\ufeff':'';
  const newline=draft.match(/\r\n|\n|\r/)?.[0]??'\n';
  const cell=(value:string)=>value.includes(separator)||/["\r\n]/.test(value)?'"'+value.replace(/"/g,'""')+'"':value;
  return bom+rows.map(row=>row.length===1&&row[0]===''?'""':row.map(cell).join(separator))
    .join(newline)+(/[\r\n]$/.test(draft)?newline:'');
}

export function editSlides(draft:string){
  const bom=draft.startsWith('\ufeff')?'\ufeff':'';
  const source=draft.slice(bom.length);
  const newline=source.includes('\r\n')?'\r\n':'\n';
  const raw=previewSlides(source);
  if(!raw)return null;
  const pages=raw.map((page,i)=>{
    const stripped=i?page.replace(/^\n/,''):page;
    return i===raw.length-1?stripped:stripped.replace(/\r?\n$/,'');
  });
  return {pages,join:(updated:string[])=>bom+updated.join(newline+'---'+newline)};
}
