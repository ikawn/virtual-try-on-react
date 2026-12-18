import React, {useEffect, useRef, useState} from 'react';
import {createTryOnController} from './controller.mjs';

// Vite-compatible URL import; pin a release after validating it for your deployment.
const SDK_URL = 'https://api.ikawn.com/sdk/mirror.js';
let sdkPromise;
const loadSDK = () => sdkPromise ||= import(/* @vite-ignore */ SDK_URL).catch(error => {
  sdkPromise = undefined; throw error;
});

export default function TryOn({ready}) {
  const [displayed,setDisplayed] = useState(false);
  const [loading,setLoading] = useState(false);
  const [selected,setSelected] = useState('');
  const frame = useRef(null);
  function watchFrame() {
    const v = output.current;
    if (v.requestVideoFrameCallback && frame.current === null) {
      frame.current = v.requestVideoFrameCallback(() => {
        frame.current = null;
        if (v.srcObject) setDisplayed(true);
      });
    }
  }
  const output = useRef(null), controller = useRef(null), busy = useRef(false);
  const [file, setFile] = useState(null), [state, setState] = useState('idle');
  const [error, setError] = useState('');
  useEffect(() => {
    let mounted = true;
    const c = createTryOnController({
      loadSDK, video: output.current,
      getCamera: () => navigator.mediaDevices.getUserMedia({video:{width:640,height:480},audio:false}),
      // Key is generated once per Start, so SDK retries do not duplicate a session.
      sessionProvider: async ({capability, queue, requestKey}) => {
        const response = await fetch('/api/mirror/session', {
          method:'POST', credentials:'same-origin', cache:'no-store',
          headers:{'Content-Type':'application/json','Idempotency-Key':requestKey},
          body:JSON.stringify({capability,queue})
        });
        if (!response.ok) throw new Error('Could not start. Check access or try again shortly.');
        return response.json(); // Preserve full HTTP 202 queue response.
      },
      report: (next, message = '') => {
        if (!mounted) return;
        if (['connecting','error','idle'].includes(next)) {
          setDisplayed(false);
          if (frame.current !== null) output.current.cancelVideoFrameCallback(frame.current);
          frame.current = null;
        }
        setState(next); if(message) setError(message);
        busy.current = !['idle','error'].includes(next);
      }
    });
    controller.current = {
      start: c.start,
      stop: c.stop, change:c.change
    };
    const hide = () => { if(document.hidden) void c.stop().catch(() => {}); };
    const leave = () => { void c.stop().catch(() => {}); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', leave);
    return () => {
      mounted=false; busy.current=false; controller.current=null;
      document.removeEventListener('visibilitychange',hide);
      window.removeEventListener('pagehide',leave);
      void c.stop().catch(() => {});
    };
  }, []);
  async function start() {
    if(!file || busy.current) return;
    busy.current=true; setError('');
    await controller.current.start(file);
  }
  const active = !['idle','error'].includes(state);
  const locked = loading || (active && !['live','update-error','play-required'].includes(state));
  async function choose(id) {
    setLoading(true);
    setError('');
    try {
      const r = await fetch('/sample/'+id);
      if (!r.ok) throw Error();
      const next = new File([await r.blob()], id+'.jpg', {type:'image/jpeg'});
      setSelected(id);
      setFile(next);
      if (active) await controller.current.change(next);
    } catch {setError('Could not load sample. Choose a local product image.');}
    finally {setLoading(false);}
  }
  return <section aria-label="Live virtual try-on">
    <div>{[['ivory-satin-v-neck-blouse','Ivory blouse'],['light-blue-oxford-shirt','Blue Oxford shirt']].map(([id,name]) =>
      <button key={id} disabled={locked} aria-pressed={selected===id} onClick={()=>choose(id)}>
        <img src={'/sample/'+id} alt=""/>{name}
      </button>)}</div>
    <label>Or use your own image <input type="file" accept="image/jpeg,image/png,image/webp" disabled={locked}
      onChange={e=>{
        const f=e.target.files?.[0];
        if(!f)return;
        setSelected('');setFile(f);setError('');
        if(active)void controller.current.change(f);
        e.target.value='';
      }} /></label>
    {file && !selected && <p>{file.name}</p>}
    {active && <p role="status">{displayed ? 'First video frame displayed' :
      state==='queued' ? 'Waiting for a session' : state==='play-required' ? 'Press play to view the stream' : 'Waiting for the first frame…'}</p>}
    <video ref={output} autoPlay muted playsInline controls onLoadedMetadata={watchFrame}
      onPlaying={e=>{if(!e.target.requestVideoFrameCallback && e.target.videoWidth)setDisplayed(true);}}
      aria-label="Live try-on preview" />
    <p>{ready ? 'Start uses your camera and Platform credits. Your microphone stays off.' :
      'To start the camera, set IKAWN_API_KEY in your local .env file and restart the server.'}</p>
    {error && <p role="alert">{error}</p>}
    <div><button data-primary="" onClick={start} disabled={!ready||!file||active||loading}>Start try-on</button>
    <button disabled={!active} onClick={()=>controller.current.stop().catch(()=>setError('Check usage before restarting.'))}>Stop</button></div>
  </section>;
}
