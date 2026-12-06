// SPDX-License-Identifier: AGPL-3.0-only
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createFinderAccounts,sessionName,switcherName} from './finder-accounts.mjs';
import {openFinderClient} from './finder-client.mjs';
import {openProviderBroker} from './file-provider-broker.mjs';
import {createProviderDomain} from './file-provider-domain.mjs';
import {issuer} from './navigation.mjs';

export function providerDomainID(owner) {
  return 'xid-' + createHash('sha256').update(owner).digest('hex');
}

export function nativeProviderControl(executable) {
  return command => new Promise((resolve,reject) => {
    const child = spawn(executable,[],{stdio:['pipe','pipe','pipe']});
    const timer = setTimeout(() => child.kill(),15_000);
    let output = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data',data => {
      output += data;
      if (output.length > 8_192) child.kill();
    });
    // The launcher only emits an error domain and code. Do not retain arbitrary
    // helper output, account identifiers, or connection configuration in logs.
    child.stderr.resume();
    child.stdin.on('error',() => {});
    child.on('error',reject);
    child.on('close',code => {
      clearTimeout(timer);
      if (code !== 0) { reject(new Error('macOS File Provider operation failed.')); return; }
      try { resolve(output ? JSON.parse(output) : null); }
      catch { reject(new Error('macOS File Provider returned invalid metadata.')); }
    });
    child.stdin.end(JSON.stringify(command));
  });
}

export function createProviderHost(session,{control,openPath,onMounts,onError=()=>{},send=fetch}) {
  const identities = createFinderAccounts(session,send);
  const domains = new Map();
  // Retain a removal request after an OS error until Finder confirms it.
  const removals = new Set();
  let stopped = false;
  let enabled = true;
  let timer;
  let debounce;
  let pending = Promise.resolve();
  function queue(task) {
    const work = pending.then(task);
    pending = work.catch(() => {});
    return work;
  }

  async function close(entry, action) {
    domains.delete(entry.account.id);
    entry.broker.close();
    if (action === 'remove') removals.add(entry.id);
    await entry.client.close();
    await control({action,id:entry.id});
    removals.delete(entry.id);
  }

  async function reconcile() {
    if (stopped || !enabled) return;
    const {saved,accounts,unavailable,temporary} = await identities.discover();
    for (const entry of [...domains.values()]) {
      const current = accounts.find(account => account.id === entry.account.id);
      if (unavailable.includes(entry.account.cookie) || !saved.includes(entry.account.cookie)) {
        await close(entry,current ? 'offline' : 'remove').catch(onError);
      }
    }
    const desired = new Set(accounts.map(account => providerDomainID(account.id)));
    if (!temporary) {
      try {
        const registered = await control({action:'list',id:providerDomainID('')});
        for (const id of registered ?? []) {
          if (/^xid-[a-f0-9]{64}$/.test(id) && !desired.has(id)) removals.add(id);
        }
      } catch (error) { onError(error); }
    }
    for (const id of removals) {
      if (desired.has(id)) { removals.delete(id); continue; }
      try { await control({action:'remove',id}); removals.delete(id); }
      catch (error) { onError(error); }
    }

    for (const account of accounts) {
      const id = providerDomainID(account.id);
      let entry = domains.get(account.id);
      if (entry) {
        try {
          await entry.client.ping();
        } catch (error) {
          if (![401,403].includes(error.status)) {
            onError(error);
            continue;
          }
          // A server restart invalidates its in-memory mount grant. Reconnect
          // the same OS domain with a fresh grant without discarding its files.
          await close(entry,'offline').catch(onError);
          entry = undefined;
        }
      }
      if (entry && entry.account.label !== account.label) {
        try {
          await control({action:'connect',id,name:account.label,port:entry.broker.port,credential:entry.broker.credential});
          entry.account = account;
        } catch (error) { onError(error); }
      }
      if (!entry) {
        let client;
        let broker;
        try {
          const authorized = async () => !stopped && (await identities.tokens()).includes(account.cookie);
          // Independent server mount scope. File Provider never asks it to unlock
          // secure folders, so protected contents cannot enter its disk cache.
          client = await openFinderClient(account.request,{allowReveal:false});
          const domain = createProviderDomain({client,authorized,name:account.label});
          await domain.snapshot('root');
          broker = await openProviderBroker(domain);
          await control({action:'connect',id,name:account.label,port:broker.port,credential:broker.credential});
          entry = {id,account,client,broker,domain};
          domains.set(account.id,entry);
        } catch (error) {
          broker?.close();
          await client?.close();
          onError(error);
          continue;
        }
      }
      try {
        entry.domain.invalidate();
        await control({action:'signal',id,containers:entry.domain.observedContainers()});
      } catch (error) { onError(error); }
    }
    onMounts?.(domains.size);
    if (temporary && !domains.size) onError(new Error('Account service unavailable.'));
  }

  function cookiesChanged(_event,cookie) {
    if (stopped || !enabled || cookie.domain !== new URL(issuer).hostname || ![sessionName,switcherName].includes(cookie.name)) return;
    clearTimeout(debounce);
    debounce = setTimeout(() => void queue(reconcile).catch(onError),400);
  }
  session.cookies.on('changed',cookiesChanged);

  return {
    async setEnabled(value) {
      if (stopped) return;
      enabled = value;
      clearTimeout(debounce);
      if (value) {
        timer ??= setInterval(() => void queue(reconcile).catch(onError),60_000);
        return queue(reconcile);
      }
      clearInterval(timer);
      timer = undefined;
      return queue(async () => {
        for (const entry of [...domains.values()]) await close(entry,'remove');
        onMounts?.(0);
      });
    },
    start() {
      timer ??= setInterval(() => void queue(reconcile).catch(onError),60_000);
      return queue(reconcile);
    },
    async openFiles() {
      await queue(reconcile);
      const [selected] = await identities.tokens();
      const entry = [...domains.values()].find(domain => domain.account.cookie === selected) ?? domains.values().next().value;
      if (!entry) throw new Error('No account is available in Finder.');
      const path = await control({action:'location',id:entry.id});
      if (typeof path !== 'string' || !path.startsWith('/') || await openPath(path)) {
        throw new Error('Finder could not open the account.');
      }
    },
    async disconnect() {
      stopped = true;
      clearInterval(timer);
      clearTimeout(debounce);
      session.cookies.removeListener('changed',cookiesChanged);
      await queue(async () => {
        await Promise.allSettled([...domains.values()].map(entry => close(entry,'offline')));
      });
    },
  };
}
