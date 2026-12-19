import {accountMessage} from './account-locale';

export const introduction = [
  {feature:'overview',get title(){return accountMessage('inOverviewTitle','Your X-Center ID');}, get description(){return accountMessage('inOverview','Manage your profile, passkeys and trusted devices in one account.');}},
  {feature:'apps',get title(){return accountMessage('inAppsTitle','Connect your apps');}, get description(){return accountMessage('inApps','When an app asks to sign in, review its publisher and choose Link app. Find the connection in Apps.');}},
  {feature:'permissions',get title(){return accountMessage('inPermissionsTitle','Control permissions');}, get description(){return accountMessage('inPermissions','Choose which optional details and records each app can use. Review grants in Permissions or unlink an app to end its access.');}},
  {feature:'developers',get title(){return accountMessage('inDevTitle','Build with X-Center ID');}, get description(){return accountMessage('inDev','Register your app and its return address in the developer portal. Use OpenID Connect from any supported platform.');}},
];
