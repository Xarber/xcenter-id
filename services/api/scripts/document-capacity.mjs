// SPDX-License-Identifier: AGPL-3.0-only
// Exercise a burst of genuine Office XML previews alongside another account's reads.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {setTimeout as delay} from 'node:timers/promises';

const round=n=>Number(n.toFixed(2));
export async function measureDocuments({root,runKey,signal,small,meta,maxResidentMiB,pulse}){
  const sheets=[],owners=small?2:8,perOwner=small?2:4,rows=small?50:200,columns=small?10:32;
  async function file(n,path,method='GET',body,status=200){
    const response=await fetch(root+'/account/files/'+path,{method,signal:AbortSignal.timeout(30000),redirect:'error',
      headers:{'x-fixture-user':String(n),'x-fixture-key':runKey,origin:'https://capacity.invalid',
        'x-authnjs-request':'account-consent','content-type':'application/json'},
      body:body&&JSON.stringify(body)});
    assert.equal(response.status,status,method+' fixture returned '+response.status);
    return response.json();
  }
  for(let n=0;n<owners;n++){
    const {id:folder}=await file(n,'folders','POST',{kind:'spreadsheets',name:'Tables'},201);
    for(let i=0;i<perOwner;i++){
      const tag='Record-'+n+'-'+i;
      const row='<Row>'+('<Cell><Data ss:Type="String">'+tag+'</Data></Cell>').repeat(columns)+'</Row>';
      const content=Buffer.from('<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'+
        '<Worksheet ss:Name="Records"><Table>'+row.repeat(rows)+'</Table></Worksheet></Workbook>');
      const {id,chunkSize}=await file(n,'uploads','POST',{folder,name:'Table'+i+'.xls',size:content.length},201);
      assert.ok(id&&chunkSize>0);
      for(let offset=0;offset<content.length;offset+=chunkSize)
        await file(n,'uploads/'+id,'PUT',{position:offset,content:content.subarray(offset,offset+chunkSize).toString('base64')});
      await file(n,'uploads/'+id,'POST',{},201);
      sheets.push({n,id,tag});
    }
  }
  await file(1,sheets[0].id+'?document=1','GET',undefined,404);
  for(const name of ['officeCold','officeRepeat']){
    const samples=[],pulses=[];
    let done=false;
    await signal('start');
    const start=performance.now();
    const render=Promise.all(sheets.map(async({n,id,tag})=>{
      const before=performance.now();
      const page=await file(n,id+'?document=1');
      assert.equal(page.rows.length,rows);
      assert.equal(page.rows[0][0],tag);
      assert.equal(page.rows.at(-1)[columns-1],tag);
      samples.push(performance.now()-before);
    })).finally(()=>{done=true;});
    const heartbeat=async()=>{
      do{
        await delay(5);
        const before=performance.now();
        await pulse();
        pulses.push(performance.now()-before);
      }while(!done);
    };
    await Promise.all([render,heartbeat()]);
    const metrics=await signal('measure');
    samples.sort((a,b)=>a-b);
    const result={name,concurrency:samples.length,requests:samples.length,errors:0,elapsedMs:round(performance.now()-start),
      concurrentReads:pulses.length,maxReadMs:round(Math.max(...pulses)),p95:round(samples[Math.ceil(.95*samples.length)-1]),...metrics};
    meta.results.push(result);
    console.error(name,result.p95,'ms p95,',pulses.length,'device reads max',result.maxReadMs,'ms, rss',result.rssMiB);
    assert.ok(result.rssMiB<=maxResidentMiB);
  }
}
