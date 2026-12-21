import OfficeCopyEditor from './OfficeCopyEditor';
import type {CopyOptions} from './office-copy';
import SlideDeck from './SlideDeck';
import LibraryModel from './LibraryModel';
import {api} from './web-account';
import {useLibraryDocument} from './library-document';
import {useState} from 'react';
import {accountMessage} from './account-locale';

export default function LibraryDocument({path,request=api,copy}: {path:string;copy?:CopyOptions;request?:Parameters<typeof useLibraryDocument>[1]}){
  const {page,setPage,result,error,loading,thumbnails,showFrom}=useLibraryDocument(path,request);
  const [editing,toggle]=useState(false);
  const [formulas,setFormulas]=useState(false);
  return <section className="xc-stack" aria-busy={loading}>
    {error&&<p role="alert">{error}</p>}
    {!result&&loading&&<p role="status">{accountMessage('ldLoading','Loading preview…')}</p>}
    {result&&copy&&<OfficeCopyEditor options={copy} colors={{ink:'var(--ink)',muted:'var(--muted)',accent:'var(--blue)',line:'var(--line)',danger:'#c24040'}}
      request={(query,signal)=>request(path+'?'+query,undefined,'GET',signal)}
      initial={result} editing={editing} toggle={toggle}/>}
    {result&&'triangles' in result&&<LibraryModel model={result}/>}
    {(!editing||!copy)&&result&&'rows' in result&&<>
      <label>{accountMessage('ldWorksheet','Worksheet')} <select value={page} disabled={loading} onChange={event=>setPage(Number(event.currentTarget.value))}>
        {result.sheets.map((sheet,index)=><option key={index} value={index}>{sheet}</option>)}
      </select></label>
      {result.formulas&&<label><input type="checkbox" checked={formulas}
        onChange={event=>setFormulas(event.currentTarget.checked)}/> {accountMessage('ldShowFormulas','Show formulas')}</label>}
      {result.truncated&&<p>{accountMessage('ldTruncated','Showing the first 200 rows and 40 columns.')}</p>}
      <div style={{overflow:'auto',maxHeight:'60vh'}}>
        <table className="xc-file-table xc-sheet-table" aria-label={result.sheets[result.sheet]}><tbody>
          {result.rows.map((row,index)=><tr key={index}>
            <th scope="row">{index+1}</th>
            {row.map((cell,column)=><td key={column} style={{whiteSpace:'pre-wrap',minWidth:80}}>
              {formulas?result.formulas?.[`${index},${column}`]??cell:cell}</td>)}
          </tr>)}
        </tbody></table>
      </div>
    </>}
    {(!editing||!copy)&&result&&'paragraphs' in result&&<>
      <SlideDeck slide={result} neighbors={thumbnails} go={setPage} showFrom={showFrom} failed={!!error}/>
      {!!result.speakerNotes?.length&&<details><summary>{accountMessage('ldNotes','Speaker notes')}</summary>
        {result.speakerNotes.map((text,index)=><p key={index}>{text}</p>)}
      </details>}
    </>}
  </section>;
}
