// SPDX-License-Identifier: AGPL-3.0-only
import {createHash} from 'node:crypto';
import {createListingCache} from './finder-listing-cache.mjs';
import {validEntryId, stageId, recordId, containerId, recordFilename} from './finder-entries.mjs';

const root = 'root';
const workingSet = 'working-set';
const problem = (status, message) => Object.assign(new Error(message), {status});
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('base64url');

function visible(entry) {
  return validEntryId(entry.id) && !stageId(entry.id) && !entry.pending &&
    !entry.secure && !entry.hidden && typeof entry.name === 'string' &&
    entry.name.length > 0 && !/[/\\:\x00-\x1f]/.test(entry.name) &&
    entry.name !== '.' && entry.name !== '..';
}

export function createProviderDomain({client, authorized, name}) {
  const catalog = new Map();
  const snapshots = new Map();
  const observed = new Set();
  const lookup = createListingCache((id, signal) => client.list(id, signal, false));
  const rootItem = {id:root, parent:root, name, directory:true, size:0,
    metadataVersion:digest(name), contentVersion:'directory', canCreate:true};
  let closed = false;

  async function check() {
    if (closed || !await authorized()) throw problem(401, 'File Provider account unavailable.');
  }

  function forget(item) {
    if (!catalog.delete(item.id)) return;
    for (const child of catalog.values()) if (child.parent === item.id) forget(child);
  }

  async function list(parent, signal) {
    await check();
    if (parent !== root && !catalog.get(parent)?.item.directory) {
      // The daemon may ask for a previously known item after the host restarted.
      // A cold catalog is temporary and must not be interpreted as deletion.
      throw problem(503, 'Reopen the account root to refresh discovery.');
    }
    const result = await lookup.get(parent === root ? undefined : parent, signal);
    await check();
    const seen = new Set();
    const entries = [
      ...result.folders.map(entry => ({entry, directory:true})),
      ...result.files.map(entry => ({entry, directory:false})),
    ].filter(({entry}) => visible(entry));
    entries.sort((a,b) => a.entry.id.localeCompare(b.entry.id));
    const reserved = new Set(entries.map(({entry}) => entry.name.normalize('NFC').toLowerCase()));
    const items = entries.map(({entry,directory}) => {
      let filename = entry.name;
      const key = () => filename.normalize('NFC').toLowerCase();
      if (seen.has(key())) {
        filename += ' (' + digest(entry.id).slice(0,8) + ')';
        while (reserved.has(key()) || seen.has(key())) filename += '_';
      }
      seen.add(key());
      const app = containerId(entry.id);
      const record = recordId(entry.id);
      const personal = !app && !record;
      const item = {
        id:entry.id, parent, name:filename, directory, size:entry.size ?? 0,
        modified:entry.updated ?? entry.created ?? null,
        canCreate:directory && (personal || record?.[1] === 'collection' || !!entry.canUpload),
        canReplace:!directory && (personal || (app?!!entry.writable:!!entry.editable)),
        canReparent:personal || !!app && !!entry.writable,
        canRename:personal || !!(app?.[2]||app?.[3]) && !!entry.editable,
        canDelete:!directory ? personal || !!entry.editable : !!app?.[3] && !!entry.editable,
        metadataVersion:digest([parent,filename,entry.icon,entry.manageable,entry.editable,entry.writable,
          entry.canUpload,entry.canCreate,entry.revision,entry.updated,entry.created]),
        contentVersion:directory ? 'directory' : String(entry.revision ?? entry.sha256 ?? digest([entry.size,entry.created])),
      };
      catalog.set(item.id, {id:item.id,parent,item,entry});
      return item;
    });
    const retained = new Set(items.map(item => item.id));
    for (const child of catalog.values()) if (child.parent === parent && !retained.has(child.id)) forget(child);
    return items;
  }

  async function currentItem(id, signal) {
    await check();
    if (id === root) return {item:rootItem};
    const known = catalog.get(id);
    if (!known) throw problem(503, 'Item discovery is temporarily unavailable.');
    await list(known.parent, signal);
    const fresh = catalog.get(id);
    if (!fresh) throw problem(404, 'Item unavailable.');
    return fresh;
  }

  function remember(parent, items) {
    const signatures = items.map(item => [item.id,item.metadataVersion,item.contentVersion]);
    const anchor = digest([parent,signatures]);
    if (snapshots.size >= 128 && !snapshots.has(anchor)) snapshots.delete(snapshots.keys().next().value);
    snapshots.set(anchor, {parent,items});
    return anchor;
  }

  async function snapshot(parent, signal) {
    await check();
    if (parent !== root && parent !== workingSet) {
      observed.delete(parent); observed.add(parent);
      if (observed.size > 16) observed.delete(observed.values().next().value);
    }
    let items;
    if (parent === workingSet) {
      await list(root,signal);
      for (const container of observed) {
        if (catalog.has(container)) await list(container,signal);
      }
      items = [...catalog.values()].map(({item}) => item);
    } else {
      items = await list(parent,signal);
    }
    return {items, anchor:remember(parent,items)};
  }

  function verifyVersion(item, version, metadata) {
    if (item.contentVersion !== version || item.metadataVersion !== metadata) {
      throw problem(409, 'The remote item was edited.');
    }
  }

  async function mutate(parent, signal, operation, otherParent = parent) {
    try {
      const result = await operation();
      lookup.invalidate();
      await check();
      if (!result?.id) return null;
      const refreshed = await list(otherParent,signal);
      const changed = refreshed.find(item => item.id === result.id || item.id === result.providerId);
      if (!changed) throw problem(503, 'Refresh the destination after the upload.');
      return changed;
    } finally { lookup.invalidate(); }
  }

  return {
    snapshot,
    async create(parent, name, directory, body, size, signal) {
      const destination = await currentItem(parent,signal);
      if (!destination.item.canCreate || typeof name !== 'string' || name.length < 1 ||
          name.length > 200 || /[/\\:\x00-\x1f]/.test(name) || name === '.' || name === '..') {
        throw problem(403, 'Cannot create an item here.');
      }
      const parentID = parent === root ? undefined : parent;
      if (directory && containerId(parent) && !destination.entry.canCreate) throw problem(403, 'This app does not allow folders here.');
      if (directory && recordId(parent)) throw problem(403, 'Record collections cannot contain subfolders.');
      if (!directory && recordId(parent) && (!recordFilename.test(name) || !body || size === 0)) throw problem(422, 'A record requires JSON contents.');
      return mutate(parent,signal,() => directory ? client.write.mkdir(parentID,name,signal,{binary:!!containerId(parent)}) :
        client.write.put(parentID,name,undefined,size,body,signal));
    },
    async replace(id, version, metadata, body, size, signal) {
      const {item, entry} = await currentItem(id,signal);
      verifyVersion(item,version,metadata);
      if (!item.canReplace || !body || recordId(id) && size === 0) throw problem(403, 'This item cannot be edited.');
      const parentID = item.parent === root ? undefined : item.parent;
      return mutate(item.parent,signal,async () => {
        await client.write.put(parentID,entry.name,{...entry,directory:false},size,body,signal);
        return {id};
      });
    },
    async move(id, version, metadata, parent, name, signal) {
      const {item, entry} = await currentItem(id,signal);
      verifyVersion(item,version,metadata);
      const destination = await currentItem(parent,signal);
      const sourceApp=containerId(id),destinationApp=containerId(parent);
      if (!item.canRename || (parent !== item.parent && (!item.canReparent || !destination.item.canCreate ||
          sourceApp?.[1]!==destinationApp?.[1] || recordId(parent))) ||
          !destination.item.directory || typeof name !== 'string' || name.length < 1 ||
          name.length > 200 || /[/\\:\x00-\x1f]/.test(name) || name === '.' || name === '..') {
        throw problem(403, 'This item cannot be moved.');
      }
      return mutate(item.parent,signal,async () => {
        await client.write.move({...entry,directory:item.directory},parent === root ? undefined : parent,name,null,signal);
        return {id};
      },parent);
    },
    async remove(id, version, metadata, signal) {
      const {item, entry} = await currentItem(id,signal);
      verifyVersion(item,version,metadata);
      // App-folder removal is nonrecursive. The server verifies that the folder is empty.
      if (!item.canDelete) throw problem(403, 'Remove folders using the account manager.');
      await mutate(item.parent,signal,() => client.write.remove({...entry,directory:item.directory},signal));
    },
    async changes(parent, anchor, signal) {
      await check();
      const previous = snapshots.get(anchor);
      if (previous?.parent !== parent) throw problem(410, 'Finder sync anchor expired.');
      const current = await snapshot(parent, signal);
      const old = new Map(previous.items.map(item => [item.id,item]));
      const updates = current.items.filter(item => {
        const past = old.get(item.id);
        old.delete(item.id);
        return past?.metadataVersion !== item.metadataVersion || past.contentVersion !== item.contentVersion;
      });
      return {anchor:current.anchor, updates, deletions:[...old.keys()]};
    },
    async item(id, signal) { return (await currentItem(id, signal)).item; },
    async download(id, version, signal) {
      const {item, entry} = await currentItem(id, signal);
      if (item.directory) throw problem(405, 'Folder content is unavailable.');
      if (version && item.contentVersion !== version) throw problem(409, 'File version changed.');
      const response = await client.download(id, signal, entry);
      await check();
      return response;
    },
    observedContainers: () => [...observed].filter(id => catalog.has(id)),
    invalidate: () => lookup.invalidate(),
    close() { closed = true; catalog.clear(); snapshots.clear(); observed.clear(); lookup.invalidate(); },
  };
}
