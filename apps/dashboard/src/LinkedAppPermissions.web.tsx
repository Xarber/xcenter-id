import {accountMessage,localizedProblem} from './account-locale';
import {accountMessage as t} from './account-locale';
import HostedDataPermissions from './HostedDataPermissions.web';
import Skeleton from './Skeleton.web';
import { useConfirmDialog } from './dialog-model';
import { Check, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { administrativePermission, riskyPermission, linkedPermissionPath, permissionDescription, permissionLabel, type LinkedPermission } from './linked-permissions';
import { api } from './web-account';

export default function LinkedAppPermissions({client,offline}: {client:string;offline:boolean}) {
  const [items, setItems] = useState<LinkedPermission[] | null>(null);
  const [generation,reload]=useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirm = useConfirmDialog();
  const path = linkedPermissionPath(client);

  useEffect(() => {
    let active = true;
    void api(path).then(({permissions}) => {
      if (active) setItems(permissions);
    }).catch(failure => { if (active) setError(localizedProblem(failure.message)); });
    return () => { active = false; };
  }, [path,offline]);

  async function change(scope:LinkedPermission['scope'], enabled:boolean) {
    const confirmed = enabled && riskyPermission(scope);
    const item = items?.find(permission => permission.scope === scope);
    if (confirmed && !await confirm(permissionLabel(scope) + '?', t('permAllow','Allow access'),
      item && permissionDescription(item))) return;
    setBusy(true);
    setError('');
    try { setItems((await api(path, {scope, enabled, confirmed}, 'PUT')).permissions);reload(n=>n+1); }
    catch (failure) { setError(failure instanceof Error ? localizedProblem(failure.message) : accountMessage('uiCouldNotUpdatePermission',"Could not update permission.")); }
    finally { setBusy(false); }
  }

  const rows = (permissions: LinkedPermission[]) => permissions.map(item => <div key={item.scope} className="xc-list-row">
      <div><strong>{permissionLabel(item.scope)}</strong>{permissionDescription(item)&&<p>{permissionDescription(item)}</p>}</div>
      {item.required ? (item.enabled&&<Check size={19} role="img" aria-label={accountMessage('uiAllowed',"Allowed")}/>) :
        <button type="button" role="switch" aria-checked={item.enabled} aria-label={permissionLabel(item.scope)}
          className="xc-permission-switch" disabled={busy||offline||!item.enabled&&!item.canEnable}
          onClick={() => void change(item.scope, !item.enabled)}><span aria-hidden="true"/></button>}
    </div>);
  const administrative = items?.filter(administrativePermission) ?? [];
  return <><section className="xc-card xc-pad">
    <div className="xc-row-head"><ShieldCheck size={20} aria-hidden="true"/><h2>{t('permSignIn','Sign-in permissions')}</h2></div>
    {rows(items?.filter(item => !administrativePermission(item)) ?? [])}
    {!!administrative.length && <section>
      <h3>{t('permAdmin','Administrative App Permissions')}</h3>
      {rows(administrative)}
    </section>}
    {!items&&!error&&<Skeleton card={false} label={accountMessage('uiLoadingSignInPermissions2',"Loading sign-in permissions")}/>}
    {error&&<p role="alert">{error}</p>}
  </section><HostedDataPermissions key={generation} client={client} offline={offline}/></>;
}
