// SPDX-License-Identifier: AGPL-3.0-only
import {useState,type ReactNode} from 'react';
import {BadgeCheck,ExternalLink,LetterText,ShieldCheck,UserRound} from 'lucide-react';
import {accountMessage,formatAccountMessage} from './account-locale';
import {mailContent,mailLink,mailPerson,plainMail,type MailBlock,type MailRun} from './mail-reader';
import type {MailDetail} from './mail-message';

export function MailPortrait({person}:{person:ReturnType<typeof mailPerson>}){
  return <span className="xc-mail-portrait" aria-hidden="true">
    {person.service?<img alt="" src="/authnjs-192.png"/>:person.picture?<img alt="" src={person.picture}/>:person.initials||<UserRound size={19}/>}
  </span>;
}

function Run({run}:{run:MailRun}){
  let text:ReactNode=run.text;
  if(run.code)text=<code>{text}</code>;
  if(run.bold)text=<strong>{text}</strong>;
  if(run.italic)text=<em>{text}</em>;
  if(run.underline)text=<u>{text}</u>;
  if(run.strike)text=<s>{text}</s>;
  const target=mailLink(run.href);
  return target?<a href={target.url} rel="noreferrer noopener" target="_blank">{text}{!target.local&&<small> ({target.host})</small>}</a>:text;
}

function Block({block,footer,notice=false}:{block:MailBlock;footer:boolean;notice?:boolean}){
  const first=block.runs[0];
  const target=block.kind==='action'&&block.runs.length===1&&mailLink(first.href);
  if(target)return <div className="xc-mail-link-row">
    <a className="xc-button xc-primary" href={target.url} target="_blank" rel="noreferrer noopener">{first.text}{(!notice||!target.local)&&<ExternalLink size={16}/>}</a>
    {!target.local&&<small>{target.host}</small>}
  </div>;
  const content=block.runs.map((r,i)=><Run key={i} run={r}/>);
  switch(block.kind){
    case 'heading':return <h4>{content}</h4>;
    case 'quote':return <blockquote>{content}</blockquote>;
    case 'bullet':return <div className="xc-mail-bullet"><span aria-hidden="true">•</span><div>{content}</div></div>;
    case 'pre':return <pre>{content}</pre>;
    case 'rule':return <hr/>;
    default:return <p className={footer?'xc-mail-footnote':undefined}>{content}</p>;
  }
}

export function MailReader({message,children}:{message:MailDetail;children:ReactNode}){
  const person=mailPerson(message);
  const {blocks,notice}=mailContent(message,person.service);
  const [plain,setPlain]=useState(false);
  const label=plain?accountMessage('mailShowFormatted','Show formatted message'):accountMessage('mailShowText','Show plain text');
  return <>
    <header className="xc-mail-envelope">
      <h3>{message.subject||accountMessage('noSubject','(No subject)')}</h3>
      <div className="xc-mail-sender">
        <MailPortrait person={person}/>
        <div className="xc-mail-identity">
          <div className="xc-mail-byline">
            <strong><bdi>{person.name||accountMessage('nfUnknownSender','Unknown sender')}</bdi></strong>
            {person.verified&&<BadgeCheck aria-label={accountMessage('nfVerifiedSender','Verified sender')} role="img" size={17}/>}
            {person.admin&&<ShieldCheck aria-label={accountMessage('nfAdministrator','Administrator')} role="img" size={17}/>}
          </div>
          {person.name!==person.address&&person.address&&<bdi>{person.address}</bdi>}
          {message.to&&<span>{formatAccountMessage('nfToAddress',{address:message.to})}</span>}
        </div>
        {message.received>0&&<time dateTime={new Date(message.received).toISOString()}>{new Date(message.received).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}</time>}
      </div>
    </header>
    {children}
    {blocks.length>0&&!plain?<section className={'xc-mail-document'+(notice?' xc-mail-notice':'')} dir="auto">
      {notice?<><div className="xc-mail-notice-card">
        <strong>{notice.brand}</strong>
        <h4>{notice.title}</h4>
        {blocks.map((block,i)=><Block key={i} block={block} notice footer={false}/>)}
      </div>
      <p className="xc-mail-footnote">{notice.footer}</p></>:
        blocks.map((block,i)=><Block key={i} block={block} footer={person.service&&block.runs[0]?.text==='X-Center ID · Account services'}/>)}
    </section>:<div dir="auto" className="xc-mail-body">{plainMail(message,person.service)||accountMessage('uiMessageNoBody','This message has no text body.')}</div>}
    {blocks.length>0&&<button type="button" className="xc-mail-format" onClick={()=>setPlain(!plain)}><LetterText size={16}/>{label}</button>}
  </>;
}
