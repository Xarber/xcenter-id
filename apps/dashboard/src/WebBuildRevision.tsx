import {useEffect,useState} from 'react';

export default function WebBuildRevision(){
  const [revision,setRevision]=useState('');
  useEffect(()=>{
    const request=new AbortController();
    void fetch('/revision.txt',{cache:'no-store',signal:request.signal})
      .then(response=>response.ok?response.text():'')
      .then(value=>{
        const hash=value.trim();
        if(!request.signal.aborted&&/^[a-f0-9]{40}$/.test(hash))setRevision(hash);
      }).catch(()=>{});
    return ()=>request.abort();
  },[]);
  return <p>Build revision {revision?<code title={revision}>{revision.slice(0,12)}</code>:'unavailable'}</p>;
}
