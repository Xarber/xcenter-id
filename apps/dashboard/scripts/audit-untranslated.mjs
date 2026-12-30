// SPDX-License-Identifier: AGPL-3.0-only
// Lists user-facing English text in dashboard screens that bypasses the
// account-locale catalog. Heuristic: JSX text, display attributes and the
// arguments of common UI helpers, dialog actions and composed captions.
// Run from apps/dashboard:
//   node scripts/audit-untranslated.mjs [--json] [file...]
import {readdir,readFile} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';

const root=fileURLToPath(new URL('../src/',import.meta.url));
const attributes=new Set(['title','placeholder','aria-label','accessibilityLabel','alt','label','accessibilityHint','heading','subtitle','caption','description','hint','disabledReason']);
const helpers=new Set(['action','button','paragraph','report','setStatus','setNotice','setError','setMessage','setFailure','setBanner','setDownloadError','confirm','confirmAction','alert','dialog','showDialog','field','row','fileAction','heading','label','notice']);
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

// Follow only expressions whose *value* flows to the screen. Do not treat
// comparison operands, route IDs, arguments of arbitrary calls or enum keys
// as messages just because an enclosing element is rendered.
function composedLabel(node){
  for(let child=node,p=node.parent;p;child=p,p=p.parent){
    if(ts.isTemplateSpan(p)||ts.isTemplateExpression(p)||ts.isParenthesizedExpression(p))continue;
    if(ts.isConditionalExpression(p)&&child!==p.condition)continue;
    if(ts.isBinaryExpression(p)&&(
      [ts.SyntaxKind.PlusToken,ts.SyntaxKind.BarBarToken,ts.SyntaxKind.QuestionQuestionToken].includes(p.operatorToken.kind)||
      p.operatorToken.kind===ts.SyntaxKind.AmpersandAmpersandToken&&p.right===child
    ))continue;
    if(ts.isJsxExpression(p))return ts.isJsxAttribute(p.parent)?'accessible text':'caption';
    if(ts.isPropertyAssignment(p)&&p.initializer===child&&/^(label|title|subtitle|text|hint|description|message|placeholder)$/.test(p.name.getText()))return 'field';
    if(ts.isCallExpression(p)&&helpers.has(p.expression.getText().split('.').pop())&&p.arguments.includes(child))return 'action';
    return;
  }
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
    else if(ts.isTemplateHead(node)||ts.isTemplateTail(node)||ts.isTemplateMiddle(node)){
      const kind=composedLabel(node);
      if(kind)add(node,node.text,kind);
    }else if(ts.isStringLiteralLike(node)&&node.parent){
      const parent=node.parent;
      if(ts.isJsxAttribute(parent)&&attributes.has(parent.name.getText()))add(node,node.text,'attribute');
      else if(ts.isJsxExpression(parent)&&ts.isJsxAttribute(parent.parent)&&attributes.has(parent.parent.name.getText()))add(node,node.text,'attribute');
      else if(ts.isJsxExpression(parent)&&!ts.isJsxAttribute(parent.parent))add(node,node.text,'jsx');
      else{
        const kind=composedLabel(node);
        if(kind)add(node,node.text,kind);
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
// The signed-out dashboard imports this component from the local package.
if(!only.length)files.push(join(root,'../../../packages/expo/index.tsx'));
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
