import {Platform} from 'react-native';
import {requireNativeModule} from 'expo';
import {nativeRequest} from './native-account';

type Credential={
  credential:string;
  expires:number;
  username:string;
};

type Bridge={
  readShareUploadCredential:()=>string|null;
  writeShareUploadCredential:(value:string)=>void;
  clearShareUploadCredential:()=>void;
};

let bridge:Bridge|null=null;

if(Platform.OS==='ios'){
  try{
    const candidate=requireNativeModule<Bridge>(
      'XIDIncomingDocument'
    );

    if(
      typeof candidate.readShareUploadCredential==='function'&&
      typeof candidate.writeShareUploadCredential==='function'&&
      typeof candidate.clearShareUploadCredential==='function'
    )bridge=candidate;
  }catch{}
}

let generation=0;
let activeToken:string|null=null;
let operations:Promise<unknown>=Promise.resolve();

function readCredential():Credential|null{
  try{
    const raw=bridge?.readShareUploadCredential();

    if(!raw)return null;

    const value=JSON.parse(raw);

    if(
      typeof value.username!=='string'||
      typeof value.credential!=='string'||
      !/^[A-Za-z0-9_-]{43}$/.test(value.credential)||
      !Number.isSafeInteger(value.expires)||
      value.expires<=Date.now()
    )return null;

    return value;
  }catch{
    return null;
  }
}

export function invalidateShareUploadSession(){
  if(!bridge)return;

  generation++;

  const previous=activeToken;
  activeToken=null;

  try{
    bridge.clearShareUploadCredential();
  }catch{
    console.warn('[XIDShare] credential-clear-failed');
  }

  if(previous){
    operations=operations.catch(()=>{}).then(async()=>{
      await nativeRequest(
        'files/share-extension/credential',
        previous,undefined,'DELETE',
        AbortSignal.timeout(8000)
      ).catch(()=>{});
    });
  }
}

export function provisionShareUploadSession(
  token:string,
  username:string
){
  if(!bridge||!username)return;

  if(activeToken&&activeToken!==token)
    invalidateShareUploadSession();

  activeToken=token;

  const requestGeneration=++generation;

  operations=operations.catch(()=>{}).then(async()=>{
    if(
      !bridge||
      requestGeneration!==generation||
      token!==activeToken
    )return;

    const existing=readCredential();

    if(existing&&existing.username!==username){
      bridge.clearShareUploadCredential();
    }

    const compatible=existing?.username===username
      ?existing:null;

    try{
      const response=await nativeRequest(
        'files/share-extension/credential',
        token,
        compatible
          ?{credential:compatible.credential}
          :{},
        'POST',
        AbortSignal.timeout(10000)
      );

      if(
        requestGeneration!==generation||
        token!==activeToken
      )return;

      if(
        typeof response?.credential!=='string'||
        !/^[A-Za-z0-9_-]{43}$/.test(response.credential)||
        !Number.isSafeInteger(response.expires)||
        response.expires<=Date.now()||
        response.expires>Date.now()+7*86400000+60000
      )throw new Error('Invalid upload credential');

      bridge.writeShareUploadCredential(
        JSON.stringify({
          credential:response.credential,
          expires:response.expires,
          username
        })
      );

      console.info('[XIDShare] credential-ready');

    }catch{
      // Do not log account tokens, scoped credentials,
      // HTTP bodies, usernames or shared file contents.
      console.warn('[XIDShare] credential-unavailable');
    }
  });
}
