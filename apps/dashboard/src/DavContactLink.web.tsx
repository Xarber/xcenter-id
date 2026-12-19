import {api} from './web-account';
import {useDavContactLink} from './dav-contact-link';

export default function DavContactLink({friend}:{friend:string}){
  const link=useDavContactLink(friend,api);
  return <div className="xc-stack">
    <button type="button" className="xc-button xc-secondary xc-self-start" disabled={link.busy}
      aria-expanded={!!link.info} onClick={()=>void link.toggle()}>{link.info?'Close contacts':'Link to X-Center contact'}</button>
    {link.info&&<>
      {link.info.link&&<div className="xc-actions">
        <span>Contact linked</span>
        <button type="button" className="xc-button xc-secondary" disabled={link.busy} onClick={()=>void link.unlink()}>Unlink contact</button>
      </div>}
      <p>Privately associate this friend with a contact in your X-Center address book. Your friend won’t see your contact details.</p>
      {link.bookNote&&<p className="xc-contact-book">{link.bookNote}</p>}
      {link.busy?<p role="status">Loading contacts…</p>:!link.contacts.length&&!link.error&&<p>No contacts available. Sync a contact through Internet Accounts first.</p>}
      {link.truncated&&<p>Showing up to 500 contact choices.</p>}
      {link.contacts.map(contact=><button type="button" className="xc-button xc-secondary xc-self-start"
        key={contact.name} disabled={link.busy||contact.ambiguous}
        aria-pressed={link.info?.link?.collection===link.book&&link.info.link.uid===contact.uid}
        onClick={()=>void link.link(contact)}>{contact.label}{contact.ambiguous?' · Duplicate identifier':''}</button>)}
    </>}
    {link.error&&<p role="alert">{link.error}</p>}
  </div>;
}
