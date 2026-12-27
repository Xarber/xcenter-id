import {useEffect,useState} from 'react';
import {api} from './web-account';
import {loadPhotoPreview} from './photo-preview';

export type WebPhotoRendition={
  preview:string;
  duration?:number;
  shootTime?:string;
  location?:string;
};

export type WebPhotoCache=Map<string,WebPhotoRendition>&{tiles?:true};

function remember(
  cache:WebPhotoCache,
  key:string,
  value:WebPhotoRendition
){
  const maxEntries=cache.tiles?96:6;
  const maxEncodedCharacters=(cache.tiles?3:16)*1024*1024;
  if(value.preview.length>maxEncodedCharacters)return;

  cache.delete(key);
  cache.set(key,value);

  let total=0;

  for(const entry of cache.values())
    total+=entry.preview.length;

  while(
    cache.size>maxEntries||
    total>maxEncodedCharacters
  ){
    const oldest=cache.keys().next().value;

    if(oldest===undefined)break;

    total-=cache.get(oldest)?.preview.length??0;
    cache.delete(oldest);
  }
}

export function useWebPhotoRendition(
  id:string,
  full:boolean,
  cache?:WebPhotoCache,
  skip=false
){
  const key=id+':'+(full?'full':'thumbnail');

  const [record,setRecord]=useState<{
    key:string;
    cache?:WebPhotoCache;
    rendition:WebPhotoRendition;
  }|null>(null);

  const cached=skip?undefined:cache?.get(key);

  const rendition=cached??(
    record?.key===key&&record.cache===cache
      ?record.rendition
      :null
  );

  useEffect(()=>{
    if(skip){
      // Scrolling through thousands of tiles must not pin every decoded image.
      if(!full)setRecord(null);
      return;
    }
    const controller=new AbortController();

    const available=cache?.get(key);

    if(available){
      cache?.delete(key);
      cache?.set(key,available);

      setRecord({
        key,cache,rendition:available
      });

      return ()=>controller.abort();
    }

    void loadPhotoPreview(
      controller.signal,
      ()=>api(
        'files/'+encodeURIComponent(id)+
        '?preview='+(full?'full':'1'),
        undefined,
        'GET',
        controller.signal
      ),
      full
    ).then(result=>{
      if(controller.signal.aborted||
         typeof result?.preview!=='string')return;

      const next:WebPhotoRendition={
        preview:result.preview,
        duration:typeof result.duration==='number'
          ?result.duration:undefined,
        shootTime:typeof result.shootTime==='string'
          ?result.shootTime:undefined,
        location:typeof result.location==='string'
          ?result.location:undefined
      };

      if(cache)remember(cache,key,next);

      setRecord({
        key,cache,rendition:next
      });
    }).catch(()=>{});

    return ()=>controller.abort();
  },[id,full,cache,key,skip]);

  return skip?null:rendition;
}
