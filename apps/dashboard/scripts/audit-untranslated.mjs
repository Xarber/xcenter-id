// SPDX-License-Identifier: AGPL-3.0-only
// Lists user-facing English text in dashboard screens that bypasses the
// account-locale catalog. Heuristic: JSX text, display attributes and the
// first argument of common UI helpers. Run from apps/dashboard:
//   node scripts/audit-untranslated.mjs [--json] [file...]
import {readdir,readFile} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';

const root=fileURLToPath(new URL('../src/',import.meta.url));
const attributes=new Set(['title','placeholder','aria-label','accessibilityLabel','alt','label','accessibilityHint']);
const helpers=new Set(['action','button','paragraph','report','setStatus','setNotice','setError','setMessage','confirm','showDialog','field','row','fileAction','heading','label','notice']);
const words=/[A-Za-z]{2,}.*\s|^[A-Z][a-z]{2,}/;
const ignored=/^(?:[a-z][\w-]*|[A-Z_]{2,}|https?:\/\/\S+|[\w.-]+@[\w.-]+|#[0-9a-f]{3,8}|X-Center ID|OpenStreetMap|OK)$/;

function translated(node){
  for(let parent=node.parent;parent;parent=parent.parent){
    if(ts.isCallExpression(parent)&&/^(?:accountMessage|accountMessageCount|t)$/.test(parent.expression.getText()))return true;
    if(ts.isJsxAttribute(parent)&&!attributes.has(parent.name.getText()))return true;
    if(ts.isJsxElement(parent)&&['pre','code'].includes(parent.openingElement.tagName.getText()))return true;
    if(ts.isJsxAttribute(parent)||ts.isJsxElement(parent)||ts.isBlock(parent))break;
  }
  return false;
}

function scan(file,source){
  const unit=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const found=[];
  const add=(node,text,kind)=>{
    const value=text.replace(/\s+/g,' ').trim();
    // Product and protocol names keep the same spelling in all six locales.
    if(/^(?:· X-Center ID|X-Center ID SDK|Finder|CalDAV|CardDAV)$/.test(value))return;
    if(!value||!words.test(value)||ignored.test(value)||translated(node))return;
    found.push({line:unit.getLineAndCharacterOfPosition(node.getStart()).line+1,kind,text:value});
  };
  const visit=node=>{
    if(ts.isJsxText(node))add(node,node.getText(),'jsx');
    else if((ts.isStringLiteral(node)||ts.isNoSubstitutionTemplateLiteral(node))&&node.parent){
      const parent=node.parent;
      if(ts.isJsxAttribute(parent)&&attributes.has(parent.name.getText()))add(node,node.text,'attribute');
      else if(ts.isJsxExpression(parent)&&ts.isJsxAttribute(parent.parent)&&attributes.has(parent.parent.name.getText()))add(node,node.text,'attribute');
      else if(ts.isJsxExpression(parent)&&!ts.isJsxAttribute(parent.parent))add(node,node.text,'jsx');
      else if(ts.isCallExpression(parent)&&parent.arguments[0]===node){
        const callee=parent.expression.getText().split('.').pop();
        if(helpers.has(callee))add(node,node.text,'call');
      }else if(ts.isConditionalExpression(parent)&&(parent.whenTrue===node||parent.whenFalse===node)){
        let owner=parent.parent;
        while(owner&&(ts.isParenthesizedExpression(owner)||ts.isConditionalExpression(owner)||ts.isBinaryExpression(owner)))owner=owner.parent;
        if(owner&&(ts.isJsxExpression(owner)||ts.isCallExpression(owner)&&helpers.has(owner.expression.getText().split('.').pop())))add(node,node.text,'conditional');
      }
    }
    ts.forEachChild(node,visit);
  };
  visit(unit);
  return found;
}

const args=process.argv.slice(2);
const json=args.includes('--json');
const only=args.filter(arg=>!arg.startsWith('--'));
const files=only.length?only.map(file=>join(root,file)):(await readdir(root)).filter(name=>name.endsWith('.tsx')).map(name=>join(root,name));
const report=[];
for(const file of files.sort()){
  const strings=scan(file,await readFile(file,'utf8'));
  if(strings.length)report.push({file:relative(root,file),count:strings.length,strings});
}
report.sort((a,b)=>b.count-a.count||a.file.localeCompare(b.file));
if(json)console.log(JSON.stringify(report,null,1));
else{
  const total=report.reduce((sum,entry)=>sum+entry.count,0);
  console.log(`${total} untranslated strings in ${report.length} of ${files.length} screens`);
  for(const entry of report)console.log(String(entry.count).padStart(5)+'  '+entry.file);
}
