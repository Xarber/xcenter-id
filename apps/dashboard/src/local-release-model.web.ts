// SPDX-License-Identifier: AGPL-3.0-only
import {summaryCacheKey,summaryInstructions,withDeadline,type SummaryCache,type OpenSummarySession} from './release-summary';

type BrowserSession={summarize:(input:string,options:{signal:AbortSignal})=>Promise<string>;destroy:()=>void};
type PromptSession={prompt:(input:string,options:{signal:AbortSignal})=>Promise<string>;destroy:()=>void};
type LocalModels={
  Summarizer?:{
    availability:(options:object)=>Promise<string>;
    create:(options:object)=>Promise<BrowserSession>;
  };
  LanguageModel?:{
    availability:(options:object)=>Promise<string>;
    create:(options:object)=>Promise<PromptSession>;
  };
  xidReleaseModel?:{
    generate:(id:string,notes:string,language:string)=>Promise<string|null>;
    cancel:(id:string)=>void;
  };
};
export const summaryCache:SummaryCache={
  async read(){return localStorage.getItem(summaryCacheKey);},
  async write(value){localStorage.setItem(summaryCacheKey,value);},
};

export const openSummarySession:OpenSummarySession=async(language,signal)=>{
  const {Summarizer:engine,LanguageModel:prompt,xidReleaseModel:desktop}=globalThis as typeof globalThis & LocalModels;
  if(desktop){
    const id=crypto.randomUUID();
    return {generate:(notes,lang)=>desktop.generate(id,notes,lang),close:()=>desktop.cancel(id)};
  }
  const options={outputLanguage:language,type:'tldr',format:'plain-text',length:'medium',
    sharedContext:summaryInstructions(language)};
  // A downloadable browser model can consume gigabytes. Never trigger its
  // installation as a side effect of opening a release announcement.
  if(engine&&await withDeadline(engine.availability(options),signal,10000)==='available'){
    const session=await withDeadline(engine.create({...options,signal}),signal,18000,late=>late.destroy());
    return {
      generate:notes=>session.summarize(notes,{signal}),
      close:()=>session.destroy(),
    };
  }
  // Some browsers expose their installed model only through the Prompt API.
  // Start each group with an empty context so older notes cannot be evicted
  // or mixed into a subsequent answer.
  const expectations=[{type:'text',languages:[language]}];
  const settings={expectedInputs:expectations,expectedOutputs:expectations};
  if(!prompt||await withDeadline(prompt.availability(settings),signal,10000)!=='available')return null;
  let current:PromptSession|undefined;
  const close=()=>{current?.destroy();current=undefined;};
  return {
    async generate(notes){
      current=await withDeadline(prompt.create({...settings,signal}),signal,18000,late=>late.destroy());
      try{
        if(signal.aborted)return null;
        return await current.prompt(notes+'\n\n'+summaryInstructions(language),{signal});
      }finally{close();}
    },
    close,
  };
};
