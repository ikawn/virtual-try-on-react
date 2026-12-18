// No credentials belong in this module. Injecting the SDK keeps lifecycle tests deterministic.
export function createTryOnController({loadSDK, getCamera, video, sessionProvider, report}) {
  let current = null;
  const stopTracks = stream => stream?.getTracks().forEach(track => track.stop());
  async function stop() {
    const run = current;
    if (!run) return;
    current = null;
    run.abort.abort();
    stopTracks(run.camera);
    video.srcObject = null;
    report('idle');
    await run.live?.disconnect();
  }
  async function start(referenceImage) {
    if (current) return;
    const run = {abort: new AbortController(), camera: null, live: null, requestKey: crypto.randomUUID()};
    current = run;
    report('connecting');
    const active = () => current === run && !run.abort.signal.aborted;
    try {
      // Start permission from the click handler, before waiting for SDK/network work.
      run.camera = await getCamera();
      if (!active()) { stopTracks(run.camera); return; }
      const {createMirrorClient, prepareMirrorRuntime} = await loadSDK();
      await prepareMirrorRuntime();
      if (!active()) return;
      const client = createMirrorClient({
        sessionProvider: options => sessionProvider({...options, requestKey:run.requestKey}),
        onQueue: q => { if (active()) report(q.status === 'admitted' ? 'connecting' : 'queued'); },
        onError: () => { if (active()) { report('error', 'The connection was interrupted. Start the try-on again.'); void stop().catch(() => {}); } }
      });
      run.live = await client.connect(run.camera, {
        capability: 'tryon', referenceImage, signal: run.abort.signal,
        onRemoteStream: stream => {
          if (!active()) return;
          video.srcObject = stream;
          video.play().catch(() => { if (active()) report('play-required'); });
        }
      });
      if (!active()) { await run.live.disconnect(); return; }
      report('live');
    } catch (e) {
      if (active()) {
        current = null;
        run.abort.abort();
        video.srcObject = null;
        const message = e?.name === 'NotAllowedError' ? 'Allow camera access and try again.'
          : e?.name === 'NotFoundError' ? 'Connect a camera and try again.'
          : 'Could not start the try-on. Check camera access and your API key, then retry.';
        report('error', message);
      }
    } finally {
      if (!active()) stopTracks(run.camera);
    }
  }
  async function change(referenceImage) {
    const run = current;
    if (!run?.live) return;
    try { await run.live.set({referenceImage}); }
    catch { if (current === run) report('update-error', 'Could not change the garment. Choose another image or retry.'); }
  }
  return {start, stop, change};
}
