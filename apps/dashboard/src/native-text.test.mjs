// SPDX-License-Identifier: AGPL-3.0-only
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';

// React Native renders a space between adjacent expressions as a text node.
// Check the profile and mail views, including their conditional fragments.
function rawChildren(file,source){
  const tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const lines=[];
  function visit(node){
    if(ts.isJsxText(node)&&(!node.text.includes('\n')||node.text.trim())){
      let parent=node.parent;
      while(parent&&ts.isJsxFragment(parent))parent=parent.parent;
      const tag=parent&&ts.isJsxElement(parent)?parent.openingElement.tagName.getText(tree):'';
      if(tag!=='Text'&&tag!=='Animated.Text')lines.push(tree.getLineAndCharacterOfPosition(node.pos).line+1);
    }
    ts.forEachChild(node,visit);
  }
  visit(tree);
  return lines;
}

test('native profile and mail do not render bare text between controls',()=>{
  assert.deepEqual(rawChildren('example.tsx','<View><>{photo} {name}</></View>'),[1]);
  assert.deepEqual(rawChildren('example.tsx','<Text>{first} {last}</Text>'),[]);
  for(const file of ['NativeSections.tsx','NativeMailReader.tsx','NativeMailbox.tsx','LocalMailDrafts.tsx']){
    const source=readFileSync(new URL(file,import.meta.url),'utf8');
    assert.deepEqual(rawChildren(file,source),[],file);
  }
});
