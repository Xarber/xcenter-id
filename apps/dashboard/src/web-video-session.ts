type VideoDetails={
  name:string;
  poster?:string;
};

const actions:MediaSessionAction[]=[
  'play','pause','stop','seekto',
  'seekforward','seekbackward',
  'nexttrack','previoustrack'
];

export type VideoControls={
  update:(details:VideoDetails)=>void;
  dispose:()=>void;
};

/**
 * The caller must own the exclusive account media lease.
 * Disposal is idempotent and all callbacks become inert.
 */
export function attachVideoControls(
  video:HTMLVideoElement,
  session:MediaSession|undefined,
  createMetadata:(details:MediaMetadataInit)=>MediaMetadata,
  initial:VideoDetails,
  canPlay:()=>boolean
):VideoControls{
  let active=true;

  function position(){
    if(!active||!session)return;

    try{
      session.playbackState=
        video.paused?'paused':'playing';

      if(
        Number.isFinite(video.duration)&&
        video.duration>0
      ){
        session.setPositionState({
          duration:video.duration,
          position:Math.max(
            0,Math.min(
              video.duration,
              video.currentTime||0
            )
          ),
          playbackRate:video.playbackRate||1
        });
      }
    }catch{}
  }

  function seek(value:number){
    if(
      !active||
      !Number.isFinite(value)||
      !Number.isFinite(video.duration)
    )return;

    try{
      video.currentTime=Math.max(
        0,Math.min(video.duration,value)
      );

      position();
    }catch{}
  }

  const handlers:Partial<
    Record<MediaSessionAction,MediaSessionActionHandler>
  >={
    play:()=>{
      if(active&&canPlay())
        void video.play().catch(()=>{});
    },

    pause:()=>{
      if(active)video.pause();
    },

    stop:()=>{
      if(active){
        video.pause();
        seek(0);
      }
    },

    seekto:details=>{
      if(typeof details.seekTime==='number')
        seek(details.seekTime);
    },

    seekforward:details=>{
      seek(
        video.currentTime+
        (details.seekOffset??10)
      );
    },

    seekbackward:details=>{
      seek(
        video.currentTime-
        (details.seekOffset??10)
      );
    }
  };

  function update(details:VideoDetails){
    if(!active||!session)return;

    const title=details.name.replace(/\.[^.]+$/,'');

    video.title=title;

    try{
      session.metadata=createMetadata({
        title,
        artwork:details.poster
          ?[{
            src:details.poster,
            type:'image/jpeg'
          }]
          :[]
      });
    }catch{}
  }

  const events=[
    'play','pause','ended',
    'timeupdate','durationchange',
    'loadedmetadata','ratechange'
  ];

  for(const event of events)
    video.addEventListener(event,position);

  if(session){
    for(const action of actions){
      try{
        session.setActionHandler(
          action,handlers[action]??null
        );
      }catch{}
    }
  }

  update(initial);
  position();

  function dispose(){
    if(!active)return;

    active=false;

    for(const event of events)
      video.removeEventListener(event,position);

    if(session){
      for(const action of actions){
        try{
          session.setActionHandler(action,null);
        }catch{}
      }

      try{session.metadata=null;}catch{}
      try{session.playbackState='none';}catch{}
      try{session.setPositionState();}catch{}
    }
  }

  return {update,dispose};
}
