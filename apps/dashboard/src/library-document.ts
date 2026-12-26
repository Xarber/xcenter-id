import {useEffect,useState} from 'react';
import {accountMessage,localizedProblem} from './account-locale';
import type {ModelDocument} from './LibraryModel';

export type Workbook={sheets:string[];sheet:number;rows:string[][];truncated:boolean;formulas?:Record<string,string>};
type Rect={cell?:boolean;ellipse?:boolean;font?:number;bold?:boolean;align?:'left'|'center'|'right';x:number;y:number;w:number;h:number;text?:string;preview?:string;fill?:string;ink?:string};
export type Presentation={background?:string;slide:number;count:number;paragraphs:string[];aspect:number;rectangles:Rect[];speakerNotes?:string[]};
export type DocumentPage=Workbook|Presentation|ModelDocument;

export function useLibraryDocument(path:string,request:(path:string,data?:object,method?:string,signal?:AbortSignal)=>Promise<DocumentPage>){
  const [page,setPage]=useState(0);
  const [result,setResult]=useState<DocumentPage>();
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const [thumbnails,setThumbnails]=useState<Presentation[]>([]);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);
    setError('');
    void request(path+'?document=1&page='+page,undefined,'GET',controller.signal).then(data=>{
      if(!controller.signal.aborted)setResult(data);
    }).catch(error=>{
      if(!controller.signal.aborted)setError(error instanceof Error?localizedProblem(error.message):accountMessage('ldOpenFailed','Could not open this document.'));
    }).finally(()=>{
      if(!controller.signal.aborted)setLoading(false);
    });
    return ()=>controller.abort();
  },[page,path,request]);
  const [first,showFrom]=useState(0);
  const slide=result&&'paragraphs' in result?result:undefined;
  useEffect(()=>{
    if(!slide)return;
    const controller=new AbortController();
    const around=[...new Set([slide.slide-1,slide.slide+1,...Array.from({length:9},(_,i)=>first+i)])]
      .filter(index=>index>=0&&index<slide.count&&index!==slide.slide&&!thumbnails.some(p=>p.slide===index));
    setThumbnails(old=>[slide,...old.filter(p=>p.slide!==slide.slide)].slice(0,14));
    async function loadNeighbors(){
      for(const index of around){
        try{
          const data=await request(path+'?document=1&page='+index,undefined,'GET',controller.signal);
          if(controller.signal.aborted)return;
          if('paragraphs' in data)setThumbnails(rows=>[data,...rows.filter(p=>p.slide!==index)].slice(0,14));
        }catch{if(controller.signal.aborted)return;}
      }
    }
    void loadNeighbors();
    return ()=>controller.abort();
  },[slide,path,request,first]);
  return {page,setPage,result,error,loading,thumbnails,showFrom};
}
