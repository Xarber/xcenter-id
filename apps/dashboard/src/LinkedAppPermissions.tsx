import {accountMessage,localizedProblem} from './account-locale';
import {accountMessage as t} from './account-locale';
import HostedDataPermissions from './HostedDataPermissions';
import { useConfirmDialog } from './dialog-model';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { administrativePermission, riskyPermission, linkedPermissionPath, permissionDescription, permissionLabel, type LinkedPermission } from './linked-permissions';
import { nativeRequest } from './native-account';

export default function LinkedAppPermissions({client, token, colors,offline}: {
  client:string; token:string;offline:boolean; colors:{ink:string; accent:string; muted:string;line:string};
}) {
  const [items, setItems] = useState<LinkedPermission[] | null>(null);
  const [generation,reload]=useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirm = useConfirmDialog();
  const path = linkedPermissionPath(client);

  useEffect(() => {
    let active = true;
    void nativeRequest(path, token).then(({permissions}) => {
      if (active) setItems(permissions);
    }).catch(failure => { if (active) setError(localizedProblem(failure.message)); });
    return () => { active = false; };
  }, [path, token,offline]);

  async function change(scope:LinkedPermission['scope'], enabled:boolean) {
    const confirmed = enabled && riskyPermission(scope);
    const item = items?.find(permission => permission.scope === scope);
    if (confirmed && !await confirm(permissionLabel(scope) + '?', t('permAllow','Allow access'),
      item && permissionDescription(item))) return;
    setBusy(true);
    setError('');
    try { setItems((await nativeRequest(path, token, {scope, enabled, confirmed}, 'PUT')).permissions);reload(n=>n+1); }
    catch (failure) { setError(failure instanceof Error ? localizedProblem(failure.message) : accountMessage('uiCouldNotUpdatePermission',"Could not update permission.")); }
    finally { setBusy(false); }
  }

  const rows = (permissions: LinkedPermission[]) => permissions.map(item => <View key={item.scope} style={{flexDirection:'row',alignItems:'center',gap:12}}>
      <View style={{flex:1,gap:3}}><Text style={{color:colors.ink}}>{permissionLabel(item.scope)}</Text>
        {!!permissionDescription(item)&&<Text style={{color:colors.muted}}>{permissionDescription(item)}</Text>}</View>
      {item.required ? (item.enabled&&<Ionicons name="checkmark" size={21} color={colors.accent} accessibilityLabel={accountMessage('uiAllowed',"Allowed")}/>) :
        <Switch accessibilityLabel={permissionLabel(item.scope)} value={item.enabled}
          disabled={busy||offline||!item.enabled&&!item.canEnable} onValueChange={enabled=>void change(item.scope,enabled)}/>}
    </View>);
  const administrative = items?.filter(administrativePermission) ?? [];
  return <><View style={{gap:12}}>
    <Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700'}}>{t('permSignIn','Sign-in permissions')}</Text>
    {rows(items?.filter(item => !administrativePermission(item)) ?? [])}
    {!!administrative.length && <View style={{gap:12}}>
      <Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700'}}>{t('permAdmin','Administrative App Permissions')}</Text>
      {rows(administrative)}
    </View>}
    {!items&&!error&&<Text style={{color:colors.muted}}>{accountMessage('uiLoadingSignInPermissions',"Loading sign-in permissions…")}</Text>}
    {!!error&&<Text accessibilityRole="alert" style={{color:colors.ink}}>{error}</Text>}
  </View><HostedDataPermissions key={generation} token={token} colors={colors} client={client} offline={offline}/></>;
}
