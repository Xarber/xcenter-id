// SPDX-License-Identifier: AGPL-3.0-only
export const fileId=/^[a-f0-9-]{36}$/;
export const containerId=id=>/^app:([A-Za-z0-9_-]{1,100})(?::([a-f0-9-]{36})|:folder:([a-f0-9-]{36}))?$/.exec(id??'');
export const recordId=id=>/^(collection|record):([A-Za-z0-9_-]{1,100}):([A-Za-z0-9_-]{1,80})(?::([A-Za-z0-9_-]{1,120}))?$/.exec(id??'');
export const stageId=id=>/^stage:([A-Za-z0-9_-]{1,100}):([A-Za-z0-9_-]{1,80}):([a-f0-9-]{36})$/.exec(id??'');
export const validEntryId=id=>typeof id==='string'&&(fileId.test(id)||!!containerId(id)||!!recordId(id)||!!stageId(id));
export const collectionName=/^[A-Za-z0-9_-]{1,80}$/;
export const recordFilename=/^([A-Za-z0-9_-]{1,120})\.json$/;
export const recordsBase=client=>'/account/file-containers/'+client;
export const recordPath=id=>{
  const match=recordId(id);
  if(!match)throw new Error('Invalid record path.');
  return recordsBase(match[2])+'/'+match[3]+(match[4]?'/'+match[4]:'');
};
