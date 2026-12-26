import {accountMessage} from './account-locale';
import NativeActionButton from './NativeActionButton';
import ListPages from './ListPages';
import {useListPage} from './list-page';
import AppIcon from './AppIcon';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import TrustBadges from './TrustBadges';
import { nativeRequest } from './native-account';
import { Surface, SurfaceTitle, type DashboardTheme } from './native-surfaces';
import { useDialog } from './dialog-model';
import { formatBytes } from './storage-summary';

type Developer = { owner: string; name: string; status: string; githubProfile?: string };
type Registration = { icon?:string|null; id: string; name: string; status: string; callback: string; developerName?: string; repository?: string; verified: boolean; administration?:boolean; local?:boolean };
type Volume = { id: string; label: string; status: 'available' | 'unavailable' | 'read-only' | 'full'; free?: number; total?: number; freeFiles?: number };
const volumeStatus = { available: 'Available', unavailable: 'Temporarily unavailable', 'read-only': 'Read-only', full: 'Full' };

export default function NativeAdminInventory({ token, colors, openStorage, openApp, selectedApp, active, volumesOnly=false }: {
  token: string; colors: DashboardTheme; openStorage: (id: string) => void; openApp:(id:string)=>void; selectedApp?:string; active:boolean; volumesOnly?: boolean;
}) {
  const showDialog=useDialog();
  const [inventory, setInventory] = useState<{ apps: Registration[]; developers: Developer[] }>();
  const [volumes, setVolumes] = useState<Volume[]>();
  const [inventoryError, setInventoryError] = useState('');
  const [volumeError, setVolumeError] = useState('');
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const registered=inventory?.apps.filter(app=>app.status!=='revoked');
  const appPage=useListPage(registered?.length??0);
  const developerPage=useListPage(inventory?.developers.length??0);
  const api = (path: string, payload?: object) => nativeRequest(path, token, payload);

  async function refreshStorage() {
    setChecking(true);
    setVolumeError('');
    try { setVolumes((await api('admin/storage-volumes')).volumes); }
    catch { setVolumeError(accountMessage('uiStorageStatusUnavailable','Storage status unavailable.')); }
    finally { setChecking(false); }
  }

  useEffect(() => {
    if(!active)return;
    let mounted = true;
    if(!volumesOnly)void api('admin/apps').then(data => {
      if (mounted) setInventory(data);
    }).catch(() => {
      if (mounted) setInventoryError(accountMessage('uiDeveloperRegistrationsError','Could not load developer registrations.'));
    });
    if(!selectedApp)void refreshStorage();
    return () => { mounted = false; };
  }, [token,volumesOnly,selectedApp,active]);

  async function verify(type: 'app' | 'developer' | 'administration', id: string, verified: boolean) {
    setBusy(true);
    setInventoryError('');
    try {
      await api('admin/apps', { type, id, verified });
      setInventory(await api('admin/apps'));
    } catch { setInventoryError(accountMessage('uiVerifyUpdateError','Could not update verification.')); }
    finally { setBusy(false); }
  }

  function action(label:string,onPress:()=>void,disabled=busy){return <NativeActionButton label={label} onPress={onPress} colors={colors} disabled={disabled}/>;}

  function review(label: string, url: string) {
    if (!url.startsWith('https://github.com/')) return null;
    return action(label, () => void Linking.openURL(url).catch(() => setInventoryError(accountMessage('dpGithubFailed','Could not open GitHub.'))), false);
  }

  const line = [styles.row, { borderColor: colors.line }];

  return <>
    {!selectedApp&&<Surface colors={colors}>
      <SurfaceTitle colors={colors} title={accountMessage('uiServerStorage',"Server storage")} icon="server-outline" tint="mint" />
      <Text style={{ color: colors.muted }}>{accountMessage('uiStorageStatusHint',"Capacity and health of storage connected to X-Center ID.")}</Text>
      {volumes?.map(volume => <View key={volume.id} style={line}>
        <Text style={{ color: colors.ink, fontWeight: '700' }}>{volume.label}</Text>
        <Text style={{ color: volume.status === 'available' ? colors.mintInk : colors.danger }}>{volumeStatus[volume.status]}</Text>
        {volume.free !== undefined && volume.total !== undefined && <Text style={{ color: colors.muted }}>
          {formatBytes(volume.free)} {accountMessage('uiFree',"free ·")} {formatBytes(volume.total)} total{volume.freeFiles === 0 ? accountMessage('uiNoFreeFileEntries',"· No free file entries") : ''}
        </Text>}
      </View>)}
      {!!volumeError && <Text accessibilityRole="alert" style={{ color: colors.danger }}>{volumeError}</Text>}
      {action(checking ? accountMessage('uiCheckingStorage',"Checking storage…") : accountMessage('uiRefreshStorageStatus',"Refresh storage status"), () => void refreshStorage(), checking)}
    </Surface>}
    {!volumesOnly&&<>
    {!selectedApp&&<Surface colors={colors}>
      <SurfaceTitle colors={colors} title={accountMessage('uiDeveloperVerification',"Developer verification")} icon="shield-checkmark-outline" tint="lavender" />
      {inventory?.developers.length === 0 && <Text style={{ color: colors.muted }}>{accountMessage('uiNoDeveloperReviews',"No developer reviews.")}</Text>}
      {inventory?.developers.slice(developerPage.start,developerPage.end).map(developer => {
        const verified = developer.status === 'verified';
        return <View key={developer.owner} style={line}>
          <Text style={{ color: colors.ink, fontWeight: '700' }}>{developer.name}</Text>
          <TrustBadges verified={verified} kind="developer" color={colors.accent} />
          {!verified && <Text style={{ color: colors.muted }}>{developer.status === 'requested' ? accountMessage('uiReviewRequested',"Review requested") : accountMessage('uiUnverified',"Unverified")}</Text>}
          <View style={styles.actions}>
            {developer.githubProfile && review(accountMessage('uiReviewGitHubProfile','Review GitHub profile'), developer.githubProfile)}
            {action(verified ? accountMessage('uiRemoveVerification',"Remove verification") : accountMessage('auVerifyDeveloper',"Verify developer"), () => void verify('developer', developer.owner, !verified))}
          </View>
        </View>;
      })}
      <ListPages state={developerPage} label={accountMessage('uiDevelopers',"Developers")} colors={colors}/>
    </Surface>}
    <Surface colors={colors}>
      {!selectedApp&&<SurfaceTitle colors={colors} title={accountMessage('dpRegisteredApps',"Registered apps")} icon="apps-outline" />}
      {registered?.length === 0 && <Text style={{ color: colors.muted }}>{accountMessage('uiNoRegisteredDeveloperApps',"No registered developer apps.")}</Text>}
      {selectedApp&&registered&&!registered.some(app=>app.id===selectedApp)&&<Text style={{color:colors.muted}}>{accountMessage('uiThisAppIsUnavailable',"This app is unavailable.")}</Text>}
      {(selectedApp?registered?.filter(app=>app.id===selectedApp):registered?.slice(appPage.start,appPage.end))?.map(app => !selectedApp?
        <View key={app.id} style={line}>{action(app.name,()=>openApp(app.id))}</View>:<View key={app.id} style={line}>
        <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
          <AppIcon icon={app.icon} color={colors.accent}/>
          <Text style={{ color: colors.ink, fontWeight: '700',flex:1 }}>{app.name}</Text>
        </View>
        <Text style={{ color: colors.muted }}>{app.developerName ?? accountMessage('uiDeveloperRole','Developer')} · {app.status}</Text>
        <TrustBadges verified={app.verified} kind="app" color={colors.accent} />
        <View style={styles.actions}>
          {app.repository && review(accountMessage('uiReviewRepository','Review repository'), app.repository)}
          {app.status === 'active' && app.verified && action(accountMessage('dpManageStorage',"Manage app storage"), () => openStorage(app.id))}
          {!app.local&&app.status==='active'&&(app.verified||app.administration)&&action(
            app.administration?accountMessage('uiRemoveAdministrationAppTrust',"Remove Administration app trust"):accountMessage('uiEnableAdministrationApp',"Enable Administration app"),()=>showDialog(
              app.administration?accountMessage('uiRemoveAdministrationAppTrust2',"Remove Administration app trust?"):accountMessage('uiEnableAdministrationApp2',"Enable Administration app?"),
              accountMessage('uiApproveOverviewHint','Users must separately approve access to account overview or settings.'),
              [{text:accountMessage('cancel','Cancel'),style:'cancel'},{text:accountMessage('dlgConfirm','Confirm'),onPress:()=>void verify('administration',app.id,!app.administration)}]))}
          {action(app.verified ? accountMessage('uiRemoveVerification',"Remove verification") : accountMessage('auVerifyApp',"Verify app"), () => void verify('app', app.id, !app.verified))}
        </View>
      </View>)}
      {!selectedApp&&<ListPages state={appPage} label={accountMessage('dpRegisteredApps',"Registered apps")} colors={colors}/>}
    </Surface>
    </>}
    {!!inventoryError && <Text accessibilityRole="alert" style={{ color: colors.danger }}>{inventoryError}</Text>}
  </>;
}

const styles = StyleSheet.create({
  row: { borderTopWidth: 1, paddingTop: 12, gap: 6 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  action: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', borderWidth: 1, borderRadius: 10, paddingHorizontal: 10 },
});
