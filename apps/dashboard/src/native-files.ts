import {Image} from 'react-native';
import {launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync, UIImagePickerPreferredAssetRepresentationMode} from 'expo-image-picker';
import { randomUUID } from 'expo-crypto';
import { getDocumentAsync } from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import {fetch} from 'expo/fetch';
import { accountHost, AccountRequestError, nativeRequest } from './native-account';

export function clearInterruptedPhotoImports(){
  try{for(const item of Paths.cache.list()){
    if(/^xid-(preview|drop)-[0-9a-f-]{36}$/i.test(item.name))item.delete();
  }}catch{/* Cache cleanup is best effort; storage errors are reported at import. */}
}
export async function pickDocumentAsync(maxBytes=2*1024**2) {
  const result=await getDocumentAsync({copyToCacheDirectory:true});
  if(result.canceled)return null;
  const asset=result.assets[0];
  const file=new File(asset.uri);
  try {
    if(!file.size||file.size>maxBytes)throw new Error('Choose a file within the stated size limit.');
    return {name:asset.name,content:await file.base64()};
  } finally {
    if(file.exists)file.delete();
  }
}

export async function pickDocumentsAsync(multiple=true) {
  const result=await getDocumentAsync({copyToCacheDirectory:true,multiple});
  return result.canceled?[]:result.assets.map(asset=>transferAsset(asset.uri,asset.name,true));
}
export async function pickPhotosAsync(){
  const result=await launchImageLibraryAsync({mediaTypes:['images','videos'],allowsMultipleSelection:true,allowsEditing:false,quality:1,preferredAssetRepresentationMode:UIImagePickerPreferredAssetRepresentationMode.Current});
  return result.canceled?[]:result.assets.map(asset=>transferAsset(asset.uri,asset.fileName??asset.uri.split('/').pop()??'photo.jpg',asset.uri.startsWith(Paths.cache.uri)));
}
export function droppedTransfer(uri:string,name:string){
  const prefix=Paths.cache.uri.replace(/\/?$/,'/')+'xid-drop-';
  if(!uri.startsWith(prefix)||!/^xid-drop-[0-9a-f-]{36}$/i.test(uri.slice(prefix.length-'xid-drop-'.length)))throw new Error('Invalid dropped file.');
  return transferAsset(uri,name,true);
}
function transferAsset(uri:string,name:string,dispose:boolean){

    const file=new File(uri);
    return {
      name,
      size:file.size,
      async read(offset:number,length:number){
        const handle=file.open();
        try {
          handle.offset=offset;
          const bytes=await handle.readBytes(length);
          if(bytes.length!==length)throw new Error('The selected file changed.');
          let raw='';
          for(let start=0;start<bytes.length;start+=8192)raw+=String.fromCharCode(...bytes.subarray(start,start+8192));
          return btoa(raw);
        }finally{handle.close();}
      },
      dispose(){if(dispose&&file.exists)file.delete();},
    };
}

export type ProfilePhotoSource = 'library' | 'camera' | 'files';

export async function pickProfilePhoto(source: ProfilePhotoSource, dimension=256) {
  if(source==='camera' && !(await requestCameraPermissionsAsync()).granted){
    throw new Error('Allow camera access in Settings to take a photo.');
  }

  const response=source==='files'
    ? await getDocumentAsync({type:'image/*',copyToCacheDirectory:true})
    : source==='camera'
      ? await launchCameraAsync({mediaTypes:['images'],quality:1})
      : await launchImageLibraryAsync({mediaTypes:['images'],quality:1});
  if(response.canceled)return null;
  const original=new File(response.assets[0].uri);
  try{
    if(!original.size||original.size>40*1024**2)throw new Error('Choose an image under 40 MB.');
    const image=ImageManipulator.manipulate(original.uri);
    const input=await image.renderAsync();
    const side=Math.min(input.width,input.height);
    const output=await ImageManipulator.manipulate(input)
      .crop({originX:Math.floor((input.width-side)/2),originY:Math.floor((input.height-side)/2),width:side,height:side})
      .resize({width:dimension,height:dimension}).renderAsync();
    const saved=await output.saveAsync({format:SaveFormat.JPEG,compress:.7,base64:true});
    const cache=new File(saved.uri);
    try{
      if(!saved.base64||saved.base64.length>45_000)throw new Error('Choose a smaller profile photo.');
      return saved.base64;
    }finally{if(cache.exists)cache.delete();}
  }finally{
    const cachePrefix=Paths.cache.uri.replace(/\/?$/,'/');
    if((source==='files'||original.uri.startsWith(cachePrefix))&&original.exists)original.delete();
  }
}

export async function shareDownload(path:string,name:string,token:string) {
  if(!await isAvailableAsync())throw new Error('Sharing files is unavailable on this device.');
  const response=await fetch(accountHost+'/account/'+path,{credentials:'omit',redirect:'error',headers:{
    Authorization:'Bearer '+token,'X-AuthNJS-Native':'account-manager',
  }});
  if(!response.ok)throw new AccountRequestError(response.status,'This item is unavailable.');
  const folder=new Directory(Paths.cache,'authnjs-'+randomUUID());
  folder.create();
  const safeName=name.replace(/[\\/:\u0000-\u001f]/g,'_');
  const file=new File(folder,safeName==='.'||safeName==='..'?'download':safeName);
  try {
    file.create();
    if(!response.body)throw new Error('No file content was returned.');
    const reader=response.body.getReader();
    const handle=file.open();
    try{
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        if(value)await handle.writeBytes(value);
      }
    }finally{
      handle.close();
      await reader.cancel().catch(()=>{});
      reader.releaseLock();
    }
    await shareAsync(file.uri);
  } finally {if(folder.exists)folder.delete();}
}

// Native OS decoders can handle HEIC originals that the server's AVIF-only
// libheif build cannot decode. Keep the fallback private and ephemeral.
export async function nativePhotoRendition(id:string,token:string,full:boolean,signal:AbortSignal){
  try{
    const result=await nativeRequest('files/'+id+'?preview='+(full?'full':'1'),token,undefined,'GET',signal);
    if(typeof result?.preview==='string'&&result.preview)return {preview:result.preview as string,shootTime:result.shootTime as string|undefined,location:result.location as string|undefined,duration:result.duration as number|undefined};
    throw new AccountRequestError(422,'No preview returned.');
  }catch(error){
    if(signal.aborted||!(error instanceof AccountRequestError)||![422,503].includes(error.status))throw error;
  }
  const response=await fetch(accountHost+'/account/files/'+encodeURIComponent(id),{credentials:'omit',redirect:'error',signal,headers:{
    Authorization:'Bearer '+token,'X-AuthNJS-Native':'account-manager',
  }});
  if(!response.ok)throw new AccountRequestError(response.status,'Photo unavailable.');
  const size=Number(response.headers.get('content-length'));
  if(!Number.isSafeInteger(size)||size<=0||size>32*1024**2||!response.body)throw new Error('Photo is too large for an inline preview.');
  const filename=response.headers.get('content-disposition')?.match(/filename\*=UTF-8''([^;]+)/i)?.[1]??'';
  const ext=filename.match(/\.(?:jpe?g|png|gif|webp|heic|heif|avif|tiff?|bmp)$/i)?.[0]??'.heic';
  const directory=new Directory(Paths.cache,'xid-preview-'+randomUUID());directory.create();
  const file=new File(directory,'original'+ext);
  try{file.create();}catch(error){directory.delete();throw error;}
  try{
    const reader=response.body.getReader(),handle=file.open();let received=0;
    try{
      for(;;){
        const {done,value}=await reader.read();if(done)break;
        if(signal.aborted)throw new Error('Preview canceled.');
        received+=value.length;if(received>size)throw new Error('Invalid photo size.');
        await handle.writeBytes(value);
      }
      if(received!==size)throw new Error('Incomplete photo.');
    }finally{handle.close();await reader.cancel().catch(()=>{});reader.releaseLock();}
    if(signal.aborted)throw new Error('Preview canceled.');
    const dimensions=await Image.getSize(file.uri);
    if(dimensions.width*dimensions.height>40_000_000)throw new Error('Photo exceeds the preview pixel limit.');
    const decoded=await ImageManipulator.manipulate(file.uri).renderAsync();
    const max=full?2048:320;
    const scale=Math.min(1,max/Math.max(decoded.width,decoded.height));
    const result=await ImageManipulator.manipulate(decoded).resize({width:Math.max(1,Math.round(decoded.width*scale)),height:Math.max(1,Math.round(decoded.height*scale))}).renderAsync();
    const output=await result.saveAsync({format:SaveFormat.JPEG,compress:full?.88:.75,base64:true});
    try{if(signal.aborted||!output.base64)throw new Error('Preview unavailable.');return {preview:output.base64};}
    finally{const saved=new File(output.uri);if(saved.exists)saved.delete();}
  }finally{if(directory.exists)directory.delete();}
}
