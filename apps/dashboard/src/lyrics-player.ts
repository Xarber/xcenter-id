import {accountMessage,localizedProblem} from './account-locale.ts';
import {useEffect,useState} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

type TimedWord={start:number;end?:number;text:string};
type SupplementalLyric={
  kind:'background'|'translation'|'romanization';text:string;start?:number;end?:number;language?:string;
};
export type LyricLine={text:string;start:number|null;end?:number;speaker?:string;tokens?:TimedWord[];
  supplemental?:SupplementalLyric[]};
export type LyricDocument={lines:LyricLine[];timing:'plain'|'line'|'word';source:'embedded'|'imported'|'catalog';provider?:string};
type Request=(path:string,data?:object,method?:string,signal?:AbortSignal)=>Promise<{lyrics?:LyricDocument|null;catalog?:string}>;

export function timedLine(lines:readonly LyricLine[],time:number){
  let low=0,high=lines.length-1,active=-1;
  while(low<=high){
    const mid=(low+high)>>>1;
    const start=lines[mid].start;
    if(start===null||start>time)high=mid-1;
    else{active=mid;low=mid+1;}
  }
  return active>=0&&lines[active].end!==undefined&&time>=lines[active].end!?-1:active;
}

export function lyricSegments(line:LyricLine,time:number){
  const groups:{text:string;highlight:boolean}[]=[];
  let cursor=0;
  for(const token of line.tokens??[]){
    const position=line.text.indexOf(token.text,cursor);
    if(position<0)continue;
    if(position>cursor)groups.push({text:line.text.slice(cursor,position),highlight:false});
    groups.push({text:token.text,highlight:time>=token.start});
    cursor=position+token.text.length;
  }
  if(cursor<line.text.length)groups.push({text:line.text.slice(cursor),highlight:!groups.length});
  return groups;
}

export function supplementalActive(item:SupplementalLyric,lineActive:boolean,time:number){
  return lineActive&&(item.start===undefined||time>=item.start)&&(item.end===undefined||time<item.end);
}

export function lyricFormat(name:string){
  return /\.(ttml|dfxp)$/i.test(name)?'ttml':/\.lrc$/i.test(name)?'lrc':'text';
}

export function useLyrics(path:string,time:number,request:Request){
  const [document,setDocument]=useState<LyricDocument|null>();
  const [catalog,setCatalog]=useState<string>();
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const [offset,setOffset]=useState(0);
  const [following,setFollowing]=useState(true);
  const offsetKey='xid.lyrics.offset.'+path;
  useEffect(()=>{
    let current=true;
    void AsyncStorage.getItem(offsetKey).then(value=>{
      const number=Number(value);
      if(current&&Math.abs(number)<=10)setOffset(number);
    }).catch(()=>{});
    return ()=>{current=false;};
  },[offsetKey]);
  useEffect(()=>{
    const controller=new AbortController();
    void request(path+'?lyrics=1',undefined,'GET',controller.signal).then(result=>{
      if(!controller.signal.aborted){setDocument(result.lyrics??null);setCatalog(result.catalog);}
    }).catch(error=>{
      if(!controller.signal.aborted)setError(error instanceof Error?localizedProblem(error.message):accountMessage('uiLyricsLoadError','Could not load lyrics.'));
    }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[path,request]);

  async function importLyrics(data:{format:string;content?:string;base64?:string}){
    setLoading(true);
    setError('');
    try{setDocument((await request(path+'?lyrics=1',data,'PUT')).lyrics??null);}
    catch(error){setError(error instanceof Error?localizedProblem(error.message):accountMessage('uiLyricsImportError','Could not import lyrics.'));}
    finally{setLoading(false);}
  }
  async function removeImport(){
    setLoading(true);
    setError('');
    try{
      await request(path+'?lyrics=1',{},'DELETE');
      setDocument((await request(path+'?lyrics=1')).lyrics??null);
    }catch(error){setError(error instanceof Error?localizedProblem(error.message):accountMessage('uiLyricsRemoveError','Could not remove the imported lyrics.'));}
    finally{setLoading(false);}
  }
  async function searchCatalog(){
    setLoading(true);
    setError('');
    try{
      const result=await request(path+'?lyricsCatalog=1',{shareMetadata:true},'POST');
      if(result.lyrics)setDocument(result.lyrics);
      else setError(accountMessage('uiLyricsNoMatch','No matching catalog lyrics are available.'));
    }catch(error){setError(error instanceof Error?localizedProblem(error.message):accountMessage('uiLyricsSearchError','Could not search the lyrics catalog.'));}
    finally{setLoading(false);}
  }
  function changeOffset(delta:number){
    const next=Math.max(-10,Math.min(10,Math.round((offset+delta)*10)/10));
    setOffset(next);
    void AsyncStorage.setItem(offsetKey,String(next)).catch(()=>{});
  }
  const clock=time+offset;
  return {document,error,setError,loading,following,setFollowing,offset,changeOffset,clock,
    active:document?timedLine(document.lines,clock):-1,importLyrics,removeImport,catalog,searchCatalog};
}
