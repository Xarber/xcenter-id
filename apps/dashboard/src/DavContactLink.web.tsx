import {api} from './web-account';
import {useDavContactLink} from './dav-contact-link';

export default function DavContactLink({friend}:{friend:string}){
  const link=useDavContactLink(friend,api);
  return <div className="xc-stack">
    <button type="button" className="xc-button xc-secondary xc-self-start" disabled={link.busy}
      aria-expanded={!!link.info} onClick={()=>void link.toggle()}>Synced contact</button>
    {link.info&&<>
      {link.info.link&&<div className="xc-actions">
        <span>Contact linked</span>
        <button type="button" className="xc-button xc-secondary" disabled={link.busy} onClick={()=>void link.unlink()}>Unlink contact</button>
      </div>}
      {link.info.collections.length? <label>Address book <select disabled={link.busy} value={link.book}
        onChange={event=>void link.chooseBook(event.currentTarget.value)}>
        <option value="">Choose an address book</option>
        {link.info.collections.map(book=><option key={book.id} value={book.id}>{book.label}</option>)}
      </select></label>:<p>Add a CardDAV address book in Settings.</p>}
      {link.truncated&&<p>Showing up to 500 contact choices.</p>}
      {link.contacts.map(contact=><button type="button" className="xc-button xc-secondary xc-self-start"
        key={contact.name} disabled={link.busy||contact.ambiguous}
        aria-pressed={link.info?.link?.collection===link.book&&link.info.link.uid===contact.uid}
        onClick={()=>void link.link(contact)}>{contact.label} · {contact.name}{contact.ambiguous?' · Duplicate identifier':''}</button>)}
    </>}
    {link.error&&<p role="alert">{link.error}</p>}
  </div>;
}
