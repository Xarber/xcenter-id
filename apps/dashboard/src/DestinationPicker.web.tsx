import {useState} from 'react';
import {
  Archive,BookOpen,ChevronLeft,ChevronRight,Code2,
  FileText,Folder,Image,Library,Mic,Music
} from 'lucide-react';
import {
  destinationChildren,
  destinationKindLabel,
  destinationPath,
  eligibleDestinations,
  type DestinationPickerProps
} from './file-destinations';
import {accountMessage} from './account-locale';

function DestinationIcon({kind}:{kind?:string|null}){
  const Icon=kind==='photos'?Image:
    kind==='music'?Music:
    kind==='recordings'?Mic:
    kind==='notes'?FileText:
    kind==='pdfs'?BookOpen:
    kind==='code'?Code2:
    kind==='zip'?Archive:
    kind==='library'?Library:Folder;

  return <Icon size={22}/>;
}

export default function DestinationPicker({
  folders,
  items,
  current,
  incoming=false,
  busy=false,
  actionLabel=accountMessage('dpMoveHere','Move here'),
  onConfirm,
  onCancel
}:DestinationPickerProps){
  const [location,setLocation]=useState<string|null>(
    current??null
  );

  const eligible=eligibleDestinations(
    folders,items,incoming
  );

  const target=location!==null&&
    eligible.some(folder=>folder.id===location)
      ?location:null;

  const path=destinationPath(eligible,target);
  const active=path.at(-1);
  const children=destinationChildren(eligible,target);

  const disabled=busy||!items.length||
    (!incoming&&target===current);

  return <div className="xc-destination-picker">
    <nav className="xc-destination-breadcrumb"
      aria-label={accountMessage('dpDestinationFolder','Destination folder')}>
      <button type="button"
        className="xc-destination-back"
        aria-label={accountMessage('dpParentFolder','Parent folder')}
        disabled={busy||!active}
        onClick={()=>setLocation(active?.parent??null)}>
        <ChevronLeft size={18}/>
      </button>

      <button type="button"
        disabled={busy}
        onClick={()=>setLocation(null)}>
        {accountMessage('fiYourFiles','Your files')}
      </button>

      {path.map(folder=>
        <span key={folder.id}>
          <ChevronRight size={14}/>
          <button type="button"
            disabled={busy}
            onClick={()=>setLocation(folder.id)}>
            {folder.name}
          </button>
        </span>
      )}
    </nav>

    <div className="xc-destination-children">
      {children.length?children.map(folder=>
        <button key={folder.id}
          type="button"
          className="xc-destination-row"
          disabled={busy}
          onClick={()=>setLocation(folder.id)}>
          <span className="xc-destination-icon"
            data-kind={folder.kind??'regular'}>
            <DestinationIcon kind={folder.kind}/>
          </span>
          <span className="xc-destination-name">
            <strong>{folder.name}</strong>
            <small>{destinationKindLabel(folder.kind)}</small>
          </span>
          <ChevronRight size={17}/>
        </button>
      ):<p className="xc-destination-empty">
        {accountMessage('dpNoSubfolders','No compatible subfolders.')}
      </p>}
    </div>

    <div className="xc-destination-current">
      {accountMessage('dpDestination','Destination:')} <strong>{active?.name??accountMessage('fiYourFiles','Your files')}</strong>
    </div>

    <div className="xc-actions xc-destination-actions">
      {onCancel&&<button type="button"
        className="xc-button xc-secondary"
        disabled={busy}
        onClick={onCancel}>{accountMessage('cancel','Cancel')}</button>}
      <button type="button"
        className="xc-button xc-primary"
        disabled={disabled}
        onClick={()=>onConfirm(target)}>
        {actionLabel}
      </button>
    </div>
  </div>;
}
