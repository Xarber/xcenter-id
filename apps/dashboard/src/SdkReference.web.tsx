import {accountMessage,formatAccountMessage} from './account-locale';
import { useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, BookOpen, Code2, Copy, Database, FolderOpen, Globe2, KeyRound, Search, Settings2, UserRound, Workflow } from 'lucide-react';
import { groups, reference, sdkSource, type Reference } from './sdk-reference';
import { exampleFor, languages, parseLanguage, type Language } from './sdk-reference-languages';
import DeveloperDocumentation from './DeveloperDocumentation.web';
import dates from './sdk-dates.json';
import './sdk-docs.css';

const root = '/docs/sdk';
const preferenceKey='xcenter.sdk.language';
const languageEntries=Object.entries(languages) as [Language,string][];

function readLanguage(): Language {
  const fromUrl=parseLanguage(new URLSearchParams(window.location.search).get('lang'));
  if(fromUrl)return fromUrl;
  try { return parseLanguage(window.localStorage.getItem(preferenceKey))??'javascript'; }
  catch { return 'javascript'; }
}

function referenceUrl(language:Language,entry?:Reference,group?:string){
  return root+(entry?'/'+entry.id:'')+'?lang='+language+(group?'#'+group:'');
}
const icons = {setup:Settings2, identity:KeyRound, profile:UserRound, data:Database, files:FolderOpen, components:Globe2, advanced:Code2};
const collections = Object.entries(groups).map(([group, label])=>({
  group:group as keyof typeof groups, label, entries:reference.filter(entry=>entry.group===group),
}));
const highlights = ['install', 'begin-sign-in', 'user-records-put', 'account-overview'];

export function SdkReferenceLink() {
  return <a className="xc-button xc-primary xc-self-start" href={root}><BookOpen size={17} aria-hidden="true"/> {accountMessage('uiBrowseSDKReference',"Browse SDK reference")} <ArrowRight size={16} aria-hidden="true"/></a>;
}

function CodeBlock({label, value, copy=false}:{label:string;value:string;copy?:boolean}) {
  const [status,setStatus]=useState('');
  async function copyExample(){
    try {
      await navigator.clipboard.writeText(value);
      setStatus(accountMessage('diagCopied',"Copied"));
    } catch {
      setStatus(accountMessage('uiSelectTheCodeToCopyIt',"Select the code to copy it."));
    }
  }
  return <section className="xid-code">
    <div className="xid-code-head"><h2>{label}</h2>
      {copy&&<div><span aria-live="polite">{status}</span><button type="button" className="xc-button xc-secondary" onClick={()=>void copyExample()} aria-label={formatAccountMessage('uiCopyField',{name:label})} title={accountMessage('uiCopyExample',"Copy example")}><Copy size={16} aria-hidden="true"/></button></div>}
    </div>
    <pre tabIndex={0} aria-label={label}><code>{value}</code></pre>
  </section>;
}

function FlowDiagram({entry}:{entry:Reference}){
  const FeatureIcon=icons[entry.group];
  const steps=[{label:accountMessage('uiSdkInputLabel','Input'),Icon:FeatureIcon},{label:accountMessage('uiSdkOperationLabel','Operation'),Icon:Workflow},{label:accountMessage('uiSdkResultLabel','Result'),Icon:ArrowRight}];
  return <figure className="xid-flow">
    <figcaption>{accountMessage('uiHowItWorks',"How it works")}</figcaption>
    <ol>{entry.flow.map((step,index)=>{
      const {label,Icon}=steps[index];
      return <li key={label}>
        <div className="xid-step"><span className={'xc-symbol xc-small '+(['xc-sky','xc-lavender','xc-mint'][index])}><Icon size={17} aria-hidden="true"/></span><small>{label}</small><strong>{step}</strong></div>
        {index<2&&<span className="xid-flow-arrow" aria-hidden="true"><ArrowRight className="xid-horizontal" size={18}/><ArrowDown className="xid-vertical" size={18}/></span>}
      </li>;
    })}</ol>
  </figure>;
}

function ReferenceArticle({entry,language}:{entry:Reference;language:Language}){
  const related=reference.find(item=>item.id===entry.related);
  const example=exampleFor(entry,language);
  const index=referenceUrl(language);
  return <article className="xid-article" aria-labelledby="sdk-heading">
    <div className="xid-crumb"><a href={index}>{accountMessage('uiSDKReference',"SDK reference")}</a><span aria-hidden="true">/</span><a href={referenceUrl(language,undefined,entry.group)}>{groups[entry.group]}</a></div>
    <header className="xc-page-title">
      <h1 id="sdk-heading">{entry.title}</h1>
      <small>{accountMessage('uiAddedOn',"Added on")} {dates[entry.id as keyof typeof dates]?.added} {accountMessage('uiLastUpdated',"· Last updated")} {dates[entry.id as keyof typeof dates]?.updated}</small>
      {'signature' in example&&<code className="xid-signature">{example.signature}</code>}
      <p>{entry.description}</p>
    </header>
    {entry.access&&<div className="xid-access"><KeyRound size={16} aria-hidden="true"/><strong>{accountMessage('uiAccess',"Access")}</strong><span>{entry.access}</span></div>}
    <FlowDiagram entry={entry}/>
    {'unavailable' in example?<section className="xc-card xc-pad" aria-labelledby="sdk-availability">
      <h2 id="sdk-availability">{languages[language]} availability</h2><p>{example.unavailable}</p>
      <div className="xid-available-languages">
        {languageEntries.filter(([value])=>!('unavailable' in exampleFor(entry,value))).map(([value,label])=>
          <a className="xc-button xc-secondary" key={value} href={referenceUrl(value,entry)}>{accountMessage('uiView',"View")} {label}</a>)}
      </div>
    </section>:<>
      <section aria-labelledby="sdk-arguments"><h2 id="sdk-arguments">{accountMessage('uiArgumentsAndOptions',"Arguments and options")}</h2>
        {example.args.length?<dl className="xid-args">{example.args.map(([name,type,description])=><div key={name}>
          <dt><code>{name}</code><span>{type}</span></dt><dd>{description}</dd>
        </div>)}</dl>:<p>{accountMessage('uiThisCallTakesNoArguments',"This call takes no arguments.")}</p>}
      </section>
      <CodeBlock key={language+'-example'} label={accountMessage('uiExample',"Example")} value={example.example} copy/>
      <CodeBlock label={accountMessage('uiSampleOutput',"Sample output")} value={example.output??entry.output}/>
      {(example.note||((language==='javascript'||language==='typescript')&&entry.variants))&&<section>
        <h2>{accountMessage('uiPlatformNotes',"Platform notes")}</h2>
        <p>{example.note??entry.variants}</p>
        <a href={sdkSource+'/docs/CONFIGURATION.md'}>{accountMessage('uiPlatformConfigurationAndPackageLinks',"Platform configuration and package links")}</a>
      </section>}
    </>}
    {related&&<a className="xid-related" href={referenceUrl(language,related)}><span><small>{accountMessage('uiRelatedGuide',"Related guide")}</small><strong>{related.title}</strong></span><ArrowRight size={19} aria-hidden="true"/></a>}
  </article>;
}

export default function SdkReference({slug}:{slug?:string}){
  const [query,setQuery]=useState('');
  const [language,setLanguage]=useState(readLanguage);
  const index=referenceUrl(language);
  function selectLanguage(value:Language){
    setLanguage(value);
    const url=new URL(window.location.href);
    url.searchParams.set('lang',value);
    window.history.replaceState(window.history.state,'',url);
    try { window.localStorage.setItem(preferenceKey,value); } catch { /* URL still preserves selection. */ }
  }
  const current=reference.find(entry=>entry.id===slug);
  const search=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matching=collections.map(group=>({...group,entries:group.entries.filter(entry=>{
    const example=exampleFor(entry,language);
    const text=[group.label,entry.title,'signature' in example?example.signature:entry.signature,entry.description,entry.access].join(' ').toLowerCase();
    return search.every(word=>text.includes(word));
  })})).filter(group=>group.entries.length);
  return <div className="xid-doc-shell">
    <header className="xid-doc-header">
      <a className="xc-brand" href="/"><img src="/assets/branding/xcenter-id-icon.svg" alt=""/>X-Center <b>ID</b></a>
      <div><a href="/docs/sdk#guides">{accountMessage('uiDeveloperGuides',"Developer guides")}</a><a href="/developer">{accountMessage('ddNavPortal',"Developer portal")} <ArrowRight size={15} aria-hidden="true"/></a></div>
    </header>
    <div className="xid-doc-grid">
      <aside className="xid-doc-sidebar">
        <nav aria-label={accountMessage('uiSDKTopics',"SDK topics")}>
          <a className="xid-doc-index" href={index}><BookOpen size={17} aria-hidden="true"/> {accountMessage('uiSDKReference',"SDK reference")}</a>
          {collections.map(({group,label,entries})=>{
            const Icon=icons[group];
            return <details key={group} open={group===current?.group||undefined}>
              <summary><Icon size={16} aria-hidden="true"/>{label}</summary>
              <ul>{entries.map(entry=><li key={entry.id}><a href={referenceUrl(language,entry)} aria-current={current?.id===entry.id?'page':undefined}>{entry.title}</a></li>)}</ul>
            </details>;
          })}
        </nav>
      </aside>
      <main className="xid-doc-main">
        <fieldset className="xid-language">
          <legend>{accountMessage('uiCodeLanguage',"Code language")}</legend>
          <div>{languageEntries.map(([value,label])=><label key={value}>
            <input type="radio" name="sdk-language" checked={language===value} onChange={()=>selectLanguage(value)}/>
            <span>{label}</span>
          </label>)}</div>
        </fieldset>
        {current?<ReferenceArticle key={current.id} entry={current} language={language}/>:slug?<div className="xc-page-title">
          <h1>{accountMessage('uiGuideUnavailable',"Guide unavailable")}</h1><a className="xc-button xc-secondary" href={index}><ArrowLeft size={17} aria-hidden="true"/> {accountMessage('uiSDKReference',"SDK reference")}</a>
        </div>:<>
          <div className="xid-doc-hero">
            <div className="xc-page-title"><h1>X-Center ID SDK</h1><small>{accountMessage('uiLastUpdated2',"Last updated")} {Object.values(dates).map(d=>d.updated).sort().at(-1)}</small><p>{accountMessage('uiSdkIntroduction',"Install the SDK, sign users in, and work with their consented data. Every operation includes a flow diagram, arguments, an example, and sample output.")}</p></div>
            <Code2 className="xid-doc-hero-icon" size={68} strokeWidth={1.15} aria-hidden="true"/>
          </div>
          <label className="xid-doc-search"><Search size={20} aria-hidden="true"/><span className="xc-sr">{accountMessage('uiSearchSDKGuides',"Search SDK guides")}</span>
            <input type="search" placeholder={accountMessage('uiSearchFunctionsAndGuides',"Search functions and guides")} value={query} onChange={event=>setQuery(event.target.value)}/>
          </label>
          {!search.length&&<div className="xid-feature-links">
            {highlights.map(id=>reference.find(entry=>entry.id===id)!).map(entry=>{
              const Icon=icons[entry.group];
              return <a key={entry.id} href={referenceUrl(language,entry)}><span className="xc-symbol xc-small xc-sky"><Icon size={17} aria-hidden="true"/></span>{entry.title}<ArrowRight size={16} aria-hidden="true"/></a>;
            })}
          </div>}
          <div className="xid-doc-results" aria-live="polite">
            {!matching.length&&<p>{accountMessage('uiNoGuidesMatch',"No guides match “")}{query.trim()}”.</p>}
            {matching.map(({group,label,entries})=>{
              const Icon=icons[group];
              return <section key={group} id={group}><h2><Icon size={20} aria-hidden="true"/>{label}</h2>
                <ul>{entries.map(entry=>{
                  const example=exampleFor(entry,language);
                  return <li key={entry.id}><a href={referenceUrl(language,entry)}>
                    <strong>{entry.title}</strong>
                    {'signature' in example?<code>{example.signature}</code>:<small>{accountMessage('uiSeePlatformAvailability',"See platform availability")}</small>}
                    <ArrowRight size={16} aria-hidden="true"/>
                  </a></li>;
                })}</ul>
              </section>;
            })}
          </div>
        </>}
        {!slug&&!query&&<DeveloperDocumentation/>}
        <footer className="xid-doc-footer"><a href={sdkSource}>{accountMessage('uiSDKSource',"SDK source")}</a><a href="/docs/sdk#manual">{accountMessage('uiManualOpenIDConnectGuide',"Manual OpenID Connect guide")}</a></footer>
      </main>
    </div>
  </div>;
}
