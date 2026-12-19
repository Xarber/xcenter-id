import {api} from './web-account';
import {accountMessage} from './account-locale';
import {useDavContactLink} from './dav-contact-link';

export default function DavContactLink({friend}:{friend:string}){
  const link=useDavContactLink(friend,api);
  return <div className="xc-stack">
    <button type="button" className="xc-button xc-secondary" style={{textAlign:"center",justifyContent:"center"}} disabled={link.busy}
      aria-expanded={!!link.info} onClick={()=>void link.toggle()}>{link.info?accountMessage('clClose','Close contacts'):accountMessage('clLink','Link to X-Center contact')}</button>
    {link.info&&<>
      {link.info.link&&<div className="xc-actions">
        <span>{accountMessage('clLinked','Contact linked')}</span>
        <button type="button" className="xc-button xc-secondary" disabled={link.busy} onClick={()=>void link.unlink()}>{accountMessage('clUnlink','Unlink contact')}</button>
      </div>}
      <p>{accountMessage('clExplain','Privately associate this friend with a contact in your X-Center address book. Your friend won’t see your contact details.')}</p>
      {link.bookNote&&<p className="xc-contact-book">{link.bookNote}</p>}
      {link.busy?<p role="status">{accountMessage('clLoading','Loading contacts…')}</p>:!link.contacts.length&&!link.error&&<p>{accountMessage('clEmpty','No contacts available. Sync a contact through Internet Accounts first.')}</p>}
      {link.truncated&&<p>{accountMessage('clTruncated','Showing up to 500 contact choices.')}</p>}
      {link.contacts.map(contact=><button type="button" className="xc-button xc-secondary xc-self-start"
        key={contact.name} disabled={link.busy||contact.ambiguous}
        aria-pressed={link.info?.link?.collection===link.book&&link.info.link.uid===contact.uid}
        onClick={()=>void link.link(contact)}>{contact.label}{contact.ambiguous?' · '+accountMessage('clDuplicate','Duplicate identifier'):''}</button>)}
    </>}
    {link.error&&<p role="alert">{link.error}</p>}
  </div>;
}
