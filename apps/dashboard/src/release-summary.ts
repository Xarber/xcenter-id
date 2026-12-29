// SPDX-License-Identifier: AGPL-3.0-only
import {accountLanguage,accountLocale,releaseText} from './account-locale.ts';

type SummaryRelease={
  version:string;
  title:string;
  features:readonly (readonly string[])[];
  fixes:readonly string[];
};
export type SummaryPlan={language:string;parts:{version:string;notes:string}[]};
export type SummaryCache={read:()=>Promise<string|null>;write:(value:string)=>Promise<void>};
export type SummarySession={generate:(notes:string,language:string)=>Promise<string|null>;close:()=>void};
export type OpenSummarySession=(language:string,signal:AbortSignal)=>Promise<SummarySession|null>;
export type SummaryOutcome={status:'ready';paragraphs:string[]}|{status:'unavailable'|'failed'};
export const summaryCacheKey='xid.release-summary.local.v1';

// The input bound applies per call, never to the history. Keep short releases
// together and never split a word (unless the word itself exceeds the bound).
function splitNote(note:string,limit:number){
  const sections:string[]=[];
  while(note.length>limit){
    let end=note.lastIndexOf(' ',limit);
    if(end<limit/2)end=/[\uD800-\uDBFF]/.test(note[limit-1])?limit-1:limit;
    sections.push(note.slice(0,end));
    note=note.slice(end).trimStart();
  }
  if(note)sections.push(note);
  return sections;
}

export function summaryPlan(releases:readonly SummaryRelease[],locale=accountLocale()):SummaryPlan {
  const local=(value:string)=>releaseText(value,locale).trim();
  const parts:SummaryPlan['parts']=[];
  for(const release of releases){
    const changes=[
      ...release.features.map(([,title,detail])=>[title,detail].filter(Boolean).map(local).join(' — ')),
      ...release.fixes.map(local),
    ].filter(Boolean);
    if(!changes.length&&release.title)changes.push(local(release.title));
    let notes='';
    let count=0;
    const chunks=changes.flatMap(item=>splitNote(item,1400));
    // Give detailed feature rows room in the model's short answer. Pair them,
    // keeping a final three together instead of leaving a single short fix.
    const detailed=chunks.length>=4&&release.features.length>=2;
    for(const [index,change] of chunks.entries()){
      // Prefer a balanced split. A lone short fix is especially likely to be
      // repeated verbatim. Keep a full-size first chunk out of an empty part.
      const remaining=chunks.length-index;
      const balance=detailed ? count===2&&remaining>=2 : count===3&&remaining===2;
      if(count&&(count===4||balance||notes.length+1+change.length>1400)){
        parts.push({version:release.version,notes});
        count=0;
        notes='';
      }
      notes+=(count?'\n':'')+change;
      count++;
    }
    if(notes)parts.push({version:release.version,notes});
  }
  return {language:accountLanguage(locale),parts};
}

const languageNames:Record<string,string>={en:'English',it:'Italian',fr:'French',de:'German',es:'Spanish',pt:'Portuguese'};
export const summaryInstructions=(language:string)=>
  'In your own words, explain what I can do now in X-Center ID. Include every change and fix. '+
  'Combine related benefits in one natural sentence of up to 26 words in '+(languageNames[language]??language)+
  '. Omit headings, introductions, version numbers and lists. Use only facts in the notes.';

function clean(text:unknown){
  if(typeof text!=='string'||text.length>2200)return '';
  return text.replace(/^[\s*•-]+/,'').replace(/\s+/g,' ').trim();
}

function checkActive(signal:AbortSignal){
  if(signal.aborted)throw new Error('Summary canceled');
}

// Availability can hang on a browser with a disabled inference service.
// Resolve each operation at most once and clean up late-created sessions.
export function withDeadline<T>(promise:Promise<T>,signal:AbortSignal,timeout:number,late?:(result:T)=>void){
  return new Promise<T>((resolve,reject)=>{
    let done=false;
    const finish=()=>{
      if(done)return false;
      done=true;
      clearTimeout(timer);
      signal.removeEventListener('abort',cancel);
      return true;
    };
    const cancel=()=>{if(finish())reject(new Error('Summary interrupted'));};
    const timer=setTimeout(cancel,timeout);
    signal.addEventListener('abort',cancel);
    if(signal.aborted)cancel();
    promise.then(result=>{if(finish())resolve(result);else late?.(result);},
      error=>{if(finish())reject(error);});
  });
}

function readCache(raw:string|null,plan:SummaryPlan){
  if(!raw||raw.length>196608)return;
  try{
    const cache=JSON.parse(raw);
    if(cache?.source!=='local-model-v1'||JSON.stringify(cache.plan)!==JSON.stringify(plan)||
      !Array.isArray(cache.result)||cache.result.length!==plan.parts.length||
      !cache.result.every((line:unknown)=>clean(line)))return;
    return cache.result.map(clean) as string[];
  }catch{return;}
}

// One active model context at a time. Never reduce these paragraphs a second
// time. A final lossy "summary of summaries" was dropping entire versions.
export async function generateSummary(plan:SummaryPlan,open:OpenSummarySession,cache:SummaryCache,
  signal:AbortSignal,progress:(done:number)=>void):Promise<SummaryOutcome>{
  if(!plan.parts.length)return {status:'unavailable'};
  let session:SummarySession|null=null;
  try{
    checkActive(signal);
    const cached=readCache(await withDeadline(cache.read(),signal,1500).catch(()=>null),plan);
    checkActive(signal);
    if(cached)return {status:'ready',paragraphs:cached};
    session=await withDeadline(open(plan.language,signal),signal,30000,late=>late?.close());
    checkActive(signal);
    if(!session)return {status:'unavailable'};
    const result:string[]=[];
    for(const {notes} of plan.parts){
      checkActive(signal);
      const text=await withDeadline(session.generate(notes,plan.language),signal,180000);
      checkActive(signal);
      if(text===null)return {status:'unavailable'};
      const paragraph=clean(text);
      if(!paragraph||paragraph===clean(notes))return {status:'failed'};
      result.push(paragraph);
      progress(result.length);
    }
    checkActive(signal);
    const value=JSON.stringify({source:'local-model-v1',plan,result});
    if(value.length<=196608)await withDeadline(cache.write(value),signal,1500).catch(()=>{});
    checkActive(signal);
    return {status:'ready',paragraphs:result};
  }catch{
    return {status:'failed'};
  }finally{session?.close();}
}
