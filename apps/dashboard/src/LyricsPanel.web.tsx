import {accountMessage,formatAccountMessage} from './account-locale';
import {useEffect,useRef} from 'react';
import {useConfirmDialog} from './dialog-model';
import {api} from './web-account';
import {lyricFormat,lyricSegments,supplementalActive,useLyrics} from './lyrics-player';

export default function LyricsPanel({path,time,onSeek,offlineRead}:{
  offlineRead?:Parameters<typeof useLyrics>[2];
  path:string;time:number;onSeek:(seconds:number)=>void;
}){
  const player=useLyrics(path,time,offlineRead??api);
  const {catalog}=player;
  const confirm=useConfirmDialog();
  const scroll=useRef<HTMLDivElement>(null);
  const rows=useRef(new Map<number,HTMLDivElement>());
  useEffect(()=>{
    const node=rows.current.get(player.active);
    const parent=scroll.current;
    if(!node||!parent||!player.following)return;
    parent.scrollTo({top:node.offsetTop-parent.clientHeight*.35,
      behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  },[player.active,player.following]);
  const button=(label:string,action:()=>void)=><button type="button" className="xc-button xc-secondary" onClick={action}>{label}</button>;
  return <section aria-label={accountMessage('uiLyrics',"Lyrics")} className="xc-stack" style={{width:'100%'}} aria-busy={player.loading}>
    <div className="xc-actions">
      {!offlineRead&&<><label className="xc-button xc-secondary">{accountMessage('uiImportLyrics',"Import lyrics")}<input type="file" hidden accept=".lrc,.ttml,.dfxp,.txt"
        disabled={player.loading} onChange={event=>{
          const file=event.currentTarget.files?.[0];
          event.currentTarget.value='';
          if(!file)return;
          if(file.size>128*1024){player.setError(accountMessage('uiChooseALyricsFileUnder128KB',"Choose a lyrics file under 128 KB."));return;}
          void file.text().then(content=>player.importLyrics({format:lyricFormat(file.name),content})).catch(()=>{
            player.setError(accountMessage('uiCouldNotReadTheLyricsFile',"Could not read the lyrics file."));
          });
        }}/></label>
      {player.document?.source==='imported'&&button(accountMessage('uiRemoveImportedLyrics',"Remove imported lyrics"),()=>void player.removeImport())}
      {catalog&&<button type="button" className="xc-button xc-secondary" disabled={player.loading}
        onClick={async()=>{if(await confirm(accountMessage('uiTrackMetadataTitle','Share track metadata?'),
          accountMessage('search','Search'),formatAccountMessage('uiTrackMetadataQuestion',{catalog}),false))void player.searchCatalog();}}>{accountMessage('uiSearchLyricsCatalog',"Search lyrics catalog")}</button>}</>}
      {!player.following&&button(accountMessage('uiFollowPlayback',"Follow playback"),()=>player.setFollowing(true))}
    </div>
    {!player.loading&&!player.document&&<p>{accountMessage('uiNoEmbeddedOrImportedLyricsAreAvailable',"No embedded or imported lyrics are available.")}</p>}
    {player.error&&<p role="alert">{player.error}</p>}
    {player.document&&<>
      {player.document.provider&&<p>{accountMessage('uiLyricsFrom',"Lyrics from")} {player.document.provider}</p>}
      {player.document.timing!=='plain'&&<div className="xc-actions">
        {button(accountMessage('uiLyrics01SLater',"Lyrics 0.1 s later"),()=>player.changeOffset(-.1))}
        <span>{accountMessage('uiTimingOffset',"Timing offset")} {player.offset.toFixed(1)} s</span>
        {button(accountMessage('uiLyrics01SEarlier',"Lyrics 0.1 s earlier"),()=>player.changeOffset(.1))}
      </div>}
      <div ref={scroll} aria-label={accountMessage('uiLyricsLines',"Lyrics lines")} style={{position:'relative',overflowY:'auto',maxHeight:'min(45vh, 360px)'}}
        onWheel={()=>player.setFollowing(false)} onTouchMove={()=>player.setFollowing(false)}>
        {player.document.lines.map((line,index)=>{
          const active=player.active===index;
          const segments=lyricSegments(line,player.clock);
          const parts=segments.map((item,key)=><span key={key} style={{opacity:active && !item.highlight ? 0.55 : 1}}>{item.text}</span>);
          const style={display:'block',textAlign:'start' as const,fontSize:'clamp(18px, 3.2vw, 29px)',
            fontWeight:active?800:600,opacity:player.document?.timing==='plain'||active?1:.64,padding:'8px 0'};
          return <div key={index} ref={node=>{if(node)rows.current.set(index,node);else rows.current.delete(index);}}>
            {line.start===null?<div dir="auto" style={style}>{parts}</div>:
              <button type="button" dir="auto" aria-current={active?'true':undefined}
                style={{...style,border:0,color:'inherit',background:'transparent',cursor:'pointer',width:'100%'}}
                onClick={()=>{onSeek(Math.max(0,line.start!-player.offset));player.setFollowing(true);}}>{parts}</button>}
            {line.supplemental?.map((item,key)=><div key={key} lang={item.language} dir="auto"
              style={{opacity:supplementalActive(item,active,player.clock)?1:.64,
                fontStyle:item.kind==='background'?'italic':undefined,paddingBottom:4}}>{item.text}</div>)}
          </div>;
        })}
      </div>
    </>}
  </section>;
}
