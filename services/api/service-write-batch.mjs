// SPDX-License-Identifier: AGPL-3.0-only
// Coalesce a single event-loop turn of writes for one service or one owner and app. Keep the
// normal journal and synchronous settings. Never hold a transaction over I/O.
export function serviceWriteBatch(db){
  let pending=[],client,turn;
  function flush(){
    if(!pending.length)return;
    clearImmediate(turn);
    const jobs=pending;
    pending=[];
    let active=false;
    try{
      db.exec('BEGIN IMMEDIATE');
      active=true;
      for(const job of jobs){
        db.exec('SAVEPOINT service_write');
        try{
          if(job.write()!==undefined)throw Error('Expected a synchronous write.');
        }catch(error){
          // A conflict or failed credential must not change its neighbours.
          // If SQLite aborted the outer transaction, rollback-to also fails
          // and no client receives an acknowledgement.
          db.exec('ROLLBACK TO service_write');
          job.error=error??Error('Write failed.');
        }
        db.exec('RELEASE service_write');
      }
      db.exec('COMMIT');
      active=false;
    }catch(error){
      if(active&&db.isTransaction){
        try{db.exec('ROLLBACK');}
        catch(rollback){error=new AggregateError([error,rollback],'Service storage did not commit.');}
      }
      for(const job of jobs)job.reject(error);
      return;
    }
    for(const job of jobs){
      if(Object.hasOwn(job,'error'))job.reject(job.error);
      else job.resolve();
    }
  }
  return {
    flush,
    submit(app,write){
      if(pending.length&&client!==app)flush();
      if(!pending.length){
        client=app;
        turn=setImmediate(flush);
      }
      const {promise,resolve,reject}=Promise.withResolvers();
      pending.push({write,resolve,reject});
      if(pending.length>=8)flush();
      return promise;
    },
  };
}
