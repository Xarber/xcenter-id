import LibraryModel from './LibraryModel';
import {api} from './web-account';
import {useLibraryDocument} from './library-document';
import {useState} from 'react';
import {accountMessage} from './account-locale';

export default function LibraryDocument({path,request=api}: {path:string;request?:Parameters<typeof useLibraryDocument>[1]}){
  const {page,setPage,result,error,loading,thumbnails}=useLibraryDocument(path,request);
  const [formulas,setFormulas]=useState(false);
  return <section className="xc-stack" aria-busy={loading}>
    {error&&<p role="alert">{error}</p>}
    {!result&&loading&&<p role="status">{accountMessage('ldLoading','Loading preview…')}</p>}
    {result&&'triangles' in result&&<LibraryModel model={result}/>}
    {result&&'rows' in result&&<>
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
    {result&&'paragraphs' in result&&<>
      <div className="xc-actions">
        <button type="button" className="xc-button xc-secondary" disabled={loading||page<1} onClick={()=>setPage(value=>value-1)}>{accountMessage('ldPrevSlide','Previous slide')}</button>
        <span role="status">{accountMessage('ldSlideOf','Slide {current} of {total}').replace('{current}',String(result.slide+1)).replace('{total}',String(result.count))}</span>
        <button type="button" className="xc-button xc-secondary" disabled={loading||page+1>=result.count} onClick={()=>setPage(value=>value+1)}>{accountMessage('ldNextSlide','Next slide')}</button>
      </div>
      {thumbnails.length>1&&<div className="xc-actions" aria-label={accountMessage('ldThumbnails','Slide thumbnails')}>
        {thumbnails.map(item=><button type="button" className="xc-button xc-secondary" key={item.slide}
          aria-label={accountMessage('ldSlide','Slide {number}').replace('{number}',String(item.slide+1))} aria-current={item.slide===result.slide?'true':undefined}
          disabled={loading} onClick={()=>setPage(item.slide)}
          style={{display:'grid',width:116,maxWidth:'100%',gap:4}}>
          <span aria-hidden="true" style={{position:'relative',display:'block',overflow:'hidden',aspectRatio:item.aspect,
            width:'100%',background:'#fff',color:'#223044',fontSize:7,textAlign:'left'}}>
            {item.rectangles.length?item.rectangles.map((rect,index)=><span key={index} style={{position:'absolute',
              overflow:'hidden',backgroundColor:rect.fill,color:rect.ink,left:rect.x*100+'%',top:rect.y*100+'%',width:rect.w*100+'%',height:rect.h*100+'%'}}>
              {rect.preview?<img src={'data:image/png;base64,'+rect.preview} alt="" style={{width:'100%',height:'100%',objectFit:'contain'}}/>:rect.text}
            </span>):item.paragraphs[0]}
          </span>
          <span>{item.slide+1}</span>
        </button>)}
      </div>}
      {!!result.rectangles.length&&<div aria-label={accountMessage('ldLayout','Slide layout preview')} style={{position:'relative',overflow:'hidden',
        aspectRatio:result.aspect,backgroundColor:'#fff',color:'#223044',border:'1px solid #d5dce1'}}>
        {result.rectangles.map((rect,index)=><div key={index} style={{position:'absolute',overflow:'hidden',
          left:rect.x*100+'%',top:rect.y*100+'%',width:rect.w*100+'%',height:rect.h*100+'%',whiteSpace:'pre-wrap'}}>
          {rect.preview?<img src={'data:image/png;base64,'+rect.preview} alt="" style={{width:'100%',height:'100%',objectFit:'contain'}}/>:rect.text}
        </div>)}
      </div>}
      <article aria-label={accountMessage('ldText','Slide text')} className="xc-card xc-pad xc-stack" style={{minHeight:240}}>
        {result.paragraphs.length?result.paragraphs.map((text,index)=><p key={index}>{text}</p>):<p>{accountMessage('ldNoText','This slide has no text to preview.')}</p>}
      </article>
      {!!result.speakerNotes?.length&&<details><summary>{accountMessage('ldNotes','Speaker notes')}</summary>
        {result.speakerNotes.map((text,index)=><p key={index}>{text}</p>)}
      </details>}
    </>}
  </section>;
}
