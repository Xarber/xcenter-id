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
