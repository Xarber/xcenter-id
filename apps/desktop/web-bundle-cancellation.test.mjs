// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';

import {
  createInterceptionLifecycle
} from './web-bundle-lifecycle.mjs';

function imageRequest(overrides={}){
  return {
    requestId:'fetch-1',
    networkId:'network-1',
    resourceType:'Image',
    request:{method:'GET'},
    ...overrides
  };
}

function canceledImage(overrides={}){
  return {
    requestId:'network-1',
    type:'Image',
    canceled:true,
    errorText:'net::ERR_ABORTED',
    ...overrides
  };
}

async function scenario({
  event=imageRequest(),
  failure=canceledImage(),
  allow=true,
  command='Fetch.fulfillRequest',
  responseCode=200,
  message='Invalid InterceptionId',
  cancellationDuringCommand=false,
  cancellationBeforeDispatch=false,
  acknowledge=false
}={}){
  const debug=new EventEmitter();
  const contents=new EventEmitter();

  const commands=[];
  const failures=[];

  let release;
  let entered;
  let lifecycle;

  const gate=new Promise(resolve=>{
    release=resolve;
  });

  const commandEntered=new Promise(resolve=>{
    entered=resolve;
  });

  let releaseCommand;

  const commandGate=new Promise(resolve=>{
    releaseCommand=resolve;
  });

  let delivery;
  let evidenceAccepted=false;

  debug.sendCommand=async(command,parameters)=>{
    commands.push({
      command,
      requestId:parameters.requestId
    });

    entered();

    if(cancellationDuringCommand)
      await commandGate;

    if(!acknowledge)
      throw new Error(message);

    return {};
  };

  lifecycle=createInterceptionLifecycle({
    debug,
    contents,

    async handle(event){
      await gate;

      delivery=await lifecycle.send(
        command,
        {
          requestId:event.requestId,
          responseCode,
          body:'fixture'
        },
        {allowCanceledImage:allow}
      );
    },

    onInvalidate(){},

    onFatal(reason){
      failures.push(reason);
    }
  });

  if(cancellationBeforeDispatch&&failure)
    evidenceAccepted=lifecycle.noteNetworkFailure(
      failure
    );

  const result=lifecycle.dispatch(event);

  if(!cancellationDuringCommand&&
     !cancellationBeforeDispatch&&failure){

    evidenceAccepted=lifecycle.noteNetworkFailure(
      failure
    );
  }

  release();

  if(cancellationDuringCommand){
    await commandEntered;

    if(failure)
      evidenceAccepted=lifecycle.noteNetworkFailure(
        failure
      );

    releaseCommand();
  }

  const settled=await result;
  const snapshot=lifecycle.snapshot();

  lifecycle.close();

  return {
    settled,
    snapshot,
    failures,
    commands,
    delivery,
    evidenceAccepted
  };
}

function assertCanceled(result){
  assert.equal(result.settled,true);

  assert.equal(result.snapshot.state,'active');

  assert.equal(result.snapshot.pending,0);

  assert.equal(
    result.snapshot.canceledImageFulfillments,
    1
  );

  assert.equal(result.delivery,false);
  assert.equal(result.evidenceAccepted,true);

  assert.equal(result.commands.length,1);

  assert.deepEqual(result.failures,[]);
}

function assertFatal(result){
  assert.equal(result.settled,false);

  assert.equal(result.snapshot.state,'failed');

  assert.equal(
    result.snapshot.reason,
    'interception-handler-failed'
  );

  assert.equal(
    result.snapshot.canceledImageFulfillments,
    0
  );

  assert.equal(result.commands.length,1);

  assert.deepEqual(
    result.failures,
    ['interception-handler-failed']
  );
}

test(
  'exact canceled verified image is not delivered or retried',
  async()=>{
    assertCanceled(await scenario());
  }
);

test(
  'cancellation during terminal acknowledgement is recognized',
  async()=>{
    assertCanceled(await scenario({
      cancellationDuringCommand:true
    }));
  }
);

test(
  'optional punctuation in exact CDP error is recognized',
  async()=>{
    assertCanceled(await scenario({
      message:'Invalid InterceptionId.'
    }));
  }
);

test(
  'successfully acknowledged response remains delivered',
  async()=>{
    const result=await scenario({
      acknowledge:true
    });

    assert.equal(result.settled,true);

    assert.deepEqual(result.delivery,{});

    assert.equal(result.snapshot.state,'active');

    assert.equal(
      result.snapshot.canceledImageFulfillments,
      0
    );

    assert.equal(result.commands.length,1);
  }
);

const negative=[
  [
    'missing cancellation evidence',
    {failure:null}
  ],
  [
    'wrong Network request identity',
    {
      failure:canceledImage({
        requestId:'another-network-id'
      })
    }
  ],
  [
    'Fetch ID cannot substitute for Network ID',
    {
      failure:canceledImage({
        requestId:'fetch-1'
      })
    }
  ],
  [
    'request was not canceled',
    {
      failure:canceledImage({
        canceled:false
      })
    }
  ],
  [
    'different network failure',
    {
      failure:canceledImage({
        errorText:'net::ERR_FAILED'
      })
    }
  ],
  [
    'blocked resource cannot use cancellation exception',
    {
      failure:canceledImage({
        blockedReason:'csp'
      })
    }
  ],
  [
    'CORS failure cannot use cancellation exception',
    {
      failure:canceledImage({
        corsErrorStatus:{
          corsError:'fixture'
        }
      })
    }
  ],
  [
    'wrong resource type in cancellation event',
    {
      failure:canceledImage({
        type:'Script'
      })
    }
  ],
  [
    'script fulfillment remains fatal',
    {
      event:imageRequest({
        resourceType:'Script'
      }),
      failure:canceledImage({
        type:'Script'
      })
    }
  ],
  [
    'document fulfillment remains fatal',
    {
      event:imageRequest({
        resourceType:'Document'
      }),
      failure:canceledImage({
        type:'Document'
      })
    }
  ],
  [
    'POST request remains fatal',
    {
      event:imageRequest({
        request:{method:'POST'}
      })
    }
  ],
  [
    'redirected request remains fatal',
    {
      event:imageRequest({
        redirectedRequestId:'old-fetch-id'
      })
    }
  ],
  [
    'request without Network identity remains fatal',
    {
      event:imageRequest({
        networkId:undefined
      })
    }
  ],
  [
    'missing verified fulfillment permission remains fatal',
    {allow:false}
  ],
  [
    'continueRequest error remains fatal',
    {command:'Fetch.continueRequest'}
  ],
  [
    'failRequest error remains fatal',
    {command:'Fetch.failRequest'}
  ],
  [
    'non-successful local response remains fatal',
    {responseCode:503}
  ],
  [
    'different protocol error remains fatal',
    {message:'Target closed'}
  ],
  [
    'partial error message match is insufficient',
    {
      message:'Unexpected Invalid InterceptionId failure'
    }
  ],
  [
    'old cancellation cannot authorize a future request',
    {cancellationBeforeDispatch:true}
  ]
];

for(const [name,options] of negative){
  test(name,async()=>{
    assertFatal(await scenario(options));
  });
}

test(
  'ambiguous pending Network identity is not accepted',
  async()=>{
    const debug=new EventEmitter();
    const contents=new EventEmitter();

    let release;

    const gate=new Promise(resolve=>{
      release=resolve;
    });

    const commands=[];

    debug.sendCommand=async()=>{
      commands.push('attempt');

      throw new Error('Invalid InterceptionId');
    };

    let lifecycle;

    lifecycle=createInterceptionLifecycle({
      debug,
      contents,

      async handle(event){
        await gate;

        return lifecycle.send(
          'Fetch.fulfillRequest',
          {
            requestId:event.requestId,
            responseCode:200
          },
          {allowCanceledImage:true}
        );
      },

      onInvalidate(){},
      onFatal(){}
    });

    const first=lifecycle.dispatch(
      imageRequest()
    );

    const second=lifecycle.dispatch(
      imageRequest({
        requestId:'fetch-2'
      })
    );

    assert.equal(
      lifecycle.noteNetworkFailure(
        canceledImage()
      ),
      false
    );

    release();

    await Promise.all([first,second]);

    assert.equal(
      lifecycle.snapshot().state,
      'failed'
    );

    assert.equal(
      lifecycle.snapshot().canceledImageFulfillments,
      0
    );

    assert.ok(commands.length<=2);

    lifecycle.close();
  }
);
