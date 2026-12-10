// SPDX-License-Identifier: AGPL-3.0-only

function validID(value){
  return typeof value==='string'&&
    value.length>0&&
    value.length<=256;
}

// Pure ownership state, independent of Electron.
//
// The future Chromium adapter must supply verified
// frame and loader IDs from trusted browser events.
//
// URL equality is deliberately not document identity.

export function createDocumentOwnership({
  mainFrameId
}){
  if(!validID(mainFrameId))
    throw new Error('Invalid main frame identity');

  let frame=mainFrameId;
  let generation=0;
  let current=null;
  let closed=false;

  function invalidate(){
    generation++;
    current=null;
  }

  function owns(token){
    return !closed&&
      !!current&&
      current.token===token;
  }

  return Object.freeze({
    begin({frameId,loaderId}){
      if(closed)
        throw new Error('Document ownership is closed');

      if(frameId!==frame)
        return null;

      invalidate();

      if(!validID(loaderId))
        return null;

      const token=Object.freeze({
        generation,
        frameId,
        loaderId
      });

      current={
        token,
        mode:'pending'
      };

      return token;
    },

    resolve(token,mode){
      if(!['local','hosted'].includes(mode))
        throw new Error('Invalid document ownership mode');

      if(!owns(token)||
         current.mode!=='pending')
        return false;

      current.mode=mode;

      return true;
    },

    cancel(token){
      if(!owns(token))
        return false;

      invalidate();

      return true;
    },

    replaceMainFrame(frameId){
      if(closed)
        throw new Error('Document ownership is closed');

      if(!validID(frameId))
        throw new Error('Invalid replacement frame');

      invalidate();

      frame=frameId;
    },

    resource({frameId,loaderId}){
      if(closed)
        return 'ambiguous';

      if(!validID(frameId)||
         !validID(loaderId))
        return 'ambiguous';

      if(frameId!==frame)
        return 'network';

      if(!current||
         current.token.loaderId!==loaderId)
        return 'ambiguous';

      if(current.mode==='pending')
        return 'ambiguous';

      return current.mode==='local'
        ?'local'
        :'network';
    },

    isCurrent(token){
      return owns(token);
    },

    snapshot(){
      return Object.freeze({
        frameId:frame,
        generation,
        closed,
        loaderId:current?.token.loaderId??null,
        mode:current?.mode??'none'
      });
    },

    reset(){
      if(!closed)
        invalidate();
    },

    close(){
      if(closed)return;

      invalidate();

      closed=true;
    }
  });
}
