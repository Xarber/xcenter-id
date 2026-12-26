import {accountMessage} from './account-locale';
import {identityOrigin} from './service-domains.ts';
import { AccountEntry } from '@authnjs/expo';
import { openBrowserAsync } from 'expo-web-browser';
import { useState } from 'react';

const accountUrl = process.env.EXPO_PUBLIC_XCENTER_ID_URL ?? identityOrigin+'/';

export default function LiveAccount() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function open(mode: 'signin' | 'signup') {
    setPending(true);
    setError('');
    try { await openBrowserAsync(new URL(mode,accountUrl).href); }
    catch { setError(accountMessage('uiCouldNotOpenTheXCenterIDAccountSite',"Could not open the X-Center ID account site.")); }
    finally { setPending(false); }
  }
  return <AccountEntry onSignIn={() => { void open('signin'); }} onCreateAccount={() => { void open('signup'); }} pending={pending} error={error} />;
}
