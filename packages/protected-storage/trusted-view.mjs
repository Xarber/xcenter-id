// SPDX-License-Identifier: AGPL-3.0-only
// Full-page views only. Never place these controls in an untrusted browser,
// dashboard, web approval origin, extension, webview or third-party application.
const paths={
  lock:'M6 10V7a6 6 0 0 1 12 0v3M5 10h14q2 0 2 2v8q0 2-2 2H5q-2 0-2-2v-8q0-2 2-2ZM12 15v2',
  key:'M21 7a5 5 0 0 1-6.8 4.7L10 16H7v3H4v2H2v-5l9.3-9A5 5 0 0 1 21 7ZM17 6h.01',
  device:'M8 2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V4q0-2 2-2ZM11 18h2',
  dismiss:'M6 6l12 12M6 18 18 6',
  verify:'M3 12l6 6L21 5',
  rotate:'M20 6v5h-5M4 18v-5h5M4 9a8 8 0 0 1 16 2M4 13a8 8 0 0 0 16 2',
  browser:'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM2 9h20M6 6.5h.02',
  chevron:'M9 5l7 7-7 7',
  back:'M15 5l-7 7 7 7',
  shield:'M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM8.5 11.5l2 2 5-5',
  remove:'M3 12h18'
};
function icon(name){
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  path.setAttribute('d',paths[name]);
  svg.append(path);
  return svg;
}
function el(tag,kind,...children){
  const node=document.createElement(tag);
  node.className=kind;
  node.append(...children);
  return node;
}
export const note=text=>el('p','trusted-note',text);
export const warning=text=>el('p','trusted-warning',text);
export const group=(...rows)=>el('div','trusted-group',...rows);
export const title=text=>el('h2','trusted-subhead',text);
export function action(label,symbol,run,kind='choice',detail){
  const copy=el('span','trusted-label',label);
  if(detail)copy.append(el('small','',detail));
  const b=el('button',kind,icon(symbol),copy);
  if(kind==='choice')b.append(icon('chevron'));
  b.type='button';
  b.addEventListener('click',run);
  return b;
}
export function displayCode(code,secret=false){
  const output=el('code',secret?'trusted-secret':'trusted-print',code);
  output.dir='ltr';
  output.setAttribute('translate','no');
  return output;
}
export function codeField(label,{secret=false,maximum=80,submit,button,symbol='verify'}){
  const input=el('input','');
  input.type=secret?'password':'text';
  input.autocomplete='off';
  input.setAttribute('autocorrect','off');
  input.setAttribute('autocapitalize','none');
  input.spellcheck=false;
  input.dir='ltr';
  input.maxLength=maximum;
  input.required=true;
  const proceed=action(button,symbol,()=>{},'primary');
  proceed.type='submit';
  const status=el('p','trusted-error');
  status.setAttribute('role','alert');
  const form=el('form','',el('label','',label,input),status,proceed);
  form.autocomplete='off';
  form.addEventListener('submit',e=>{
    e.preventDefault();
    const entry=input.value.trim();
    input.value='';
    const problem=submit(entry);
    if(problem){
      status.textContent=problem;
      input.focus();
    }
  });
  return form;
}

export function trustedView(root){
  root.classList.add('xid-trusted');
  function clear(){
    for(const node of root.querySelectorAll('input'))node.value='';
    for(const node of root.querySelectorAll('code'))node.textContent='';
    root.replaceChildren();
  }
  function show(heading,symbol,...parts){
    clear();
    const label=el('h1','',heading);
    label.tabIndex=-1;
    const screen=el('section','trusted-screen',
      el('header','',el('span','trusted-mark',icon(symbol)),el('span','trusted-eyebrow','X-Center ID · Protection pilot')),
      label,...parts.filter(Boolean));
    root.append(screen);
    label.focus({preventScroll:true});
    if(label.getBoundingClientRect().top<0)screen.scrollIntoView({block:'start',behavior:'instant'});
  }
  return {show,clear};
}
