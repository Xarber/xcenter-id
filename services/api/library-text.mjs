// SPDX-License-Identifier: AGPL-3.0-only
import {createHash} from 'node:crypto';
import {sanitizeVector} from './vector-library.mjs';
import {workbookPreview} from './office-library.mjs';

export const editableLibraryTextLimit=2*1024*1024;
export const supportsLibraryText=(kind,name)=>kind==='notes'||kind==='code'||
  kind==='vector'&&/\.svg$/i.test(name)||kind==='spreadsheets'&&/\.(?:csv|tsv)$/i.test(name);

export function libraryTextDigest(bytes){return createHash('sha256').update(bytes).digest('hex');}

export function acceptsLibraryText(kind,name,bytes){
  if(!supportsLibraryText(kind,name)||bytes.length>editableLibraryTextLimit)return false;
  try{
    if(kind==='vector')sanitizeVector(bytes);
    if(kind==='spreadsheets')workbookPreview(bytes,name,0);
    return true;
  }catch{return false;}
}
