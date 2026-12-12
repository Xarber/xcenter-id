import {useEffect,useState} from 'react';
import type {ModelDocument} from './LibraryModel';

type Workbook={sheets:string[];sheet:number;rows:string[][];truncated:boolean;formulas?:Record<string,string>};
type Rect={x:number;y:number;w:number;h:number;text?:string;preview?:string};
type Presentation={slide:number;count:number;paragraphs:string[];aspect:number;rectangles:Rect[];speakerNotes?:string[]};
type Result=Workbook|Presentation|ModelDocument;

export function useLibraryDocument(path:string,request:(path:string,data?:object,method?:string,signal?:AbortSignal)=>Promise<Result>){
  const [page,setPage]=useState(0);
  const [result,setResult]=useState<Result>();
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);
    setError('');
    void request(path+'?document=1&page='+page,undefined,'GET',controller.signal).then(data=>{
      if(!controller.signal.aborted)setResult(data);
    }).catch(error=>{
      if(!controller.signal.aborted)setError(error instanceof Error?error.message:'Could not open this document.');
    }).finally(()=>{
      if(!controller.signal.aborted)setLoading(false);
    });
    return ()=>controller.abort();
  },[page,path,request]);
  return {page,setPage,result,error,loading};
}
