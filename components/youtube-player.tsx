'use client';
import { useEffect, useRef, useState } from 'react';
import { Headphones, RefreshCw } from 'lucide-react';
import { playbackPosition, type Room } from '@/lib/model';
type Player = { loadVideoById: (options: { videoId: string; startSeconds: number }) => void; cueVideoById: (options: { videoId: string; startSeconds: number }) => void; playVideo: () => void; pauseVideo: () => void; seekTo: (time: number, allow: boolean) => void; getCurrentTime: () => number; getPlayerState: () => number; setVolume: (v: number) => void; destroy: () => void };
type YTAPI = { Player: new (element: HTMLElement, options: Record<string, unknown>) => Player };
declare global { interface Window { YT?: YTAPI; onYouTubeIframeAPIReady?: () => void } }
let youtubeReady: Promise<YTAPI> | undefined;
function loadYouTube(): Promise<YTAPI> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  return youtubeReady ??= new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    const script = document.createElement('script'); script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = () => { youtubeReady = undefined; reject(new Error('The YouTube player could not load. Check your connection.')); };
    document.head.appendChild(script);
  });
}
type AudioDurationHandler = (metadata: { id: string; duration: number }) => void;
export function YouTubePlayer(props: Parameters<typeof EmbeddedPlayer>[0] & { onAudioDuration: AudioDurationHandler }) {
  const track = props.room.queue[props.room.current];
  if (track?.audioAttachment) return <SharedAudio key={track.audioAttachment} {...props} source={`/api/rooms/${props.room.id}/audio?file=${track.audioAttachment}`}/>;
  if (track?.id.startsWith('https://')) return <SharedAudio key={track.id} {...props} source={track.id}/>;
  return <EmbeddedPlayer {...props}/>;
}

function SharedAudio({ source, room, offset, onEnded, volume, onAudioDuration }: Parameters<typeof EmbeddedPlayer>[0] & { source: string; onAudioDuration: AudioDurationHandler }) {
  const media = useRef<HTMLAudioElement>(null);
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const audio = media.current;
    if (!audio || !enabled) return;
    function sync() {
      if (!audio || audio.readyState < 1) return;
      const position = playbackPosition(room, Date.now() + offset);
      if (Number.isFinite(audio.duration) && Math.abs(audio.currentTime - position) > 1.5) {
        audio.currentTime = Math.min(position, audio.duration);
      }
      if (!room.playing) audio.pause();
      else if (audio.paused && !audio.ended) void audio.play().catch(() => setEnabled(false));
    }
    sync();
    audio.addEventListener('loadedmetadata', sync);
    const timer = setInterval(sync, 2000);
    return () => { clearInterval(timer); audio.removeEventListener('loadedmetadata', sync); };
  }, [room, offset, enabled]);
  useEffect(() => { if (media.current) media.current.volume = volume / 100; }, [volume, enabled]);
  return <div className="player-consent"><Headphones/><h3>Room audio</h3>
    <audio ref={media} src={enabled ? source : undefined} onEnded={onEnded}
      onLoadedMetadata={({ currentTarget }) => {
        if (Number.isFinite(currentTarget.duration)) onAudioDuration({ id: room.queue[room.current].id, duration: currentTarget.duration });
      }}
      onError={() => setError('The audio host could not play this file. Check that the link opens the audio directly.')}/>
    {enabled ? <p>{error || (room.playing ? 'Listening with the room' : 'Waiting for the host')}</p> :
      <button className="button button-primary" onClick={() => {
        setError('');
        const audio = media.current;
        if (audio) { audio.src = source; void audio.play().then(() => { if (!room.playing) audio.pause(); }).catch(() => {}); }
        setEnabled(true);
      }}>Enable room audio</button>}
  </div>;
}

function EmbeddedPlayer({ room, offset, onEnded, onUnavailable, onPlayable, onResolutionFailed = () => {}, onSkip, onRemove, isHost, volume }: { room: Room; offset: number; onEnded: () => void; onUnavailable: (videoId: string) => void; onPlayable: (videoId: string) => void; onResolutionFailed?: () => void; onSkip: () => void; onRemove: () => void; isHost: boolean; volume: number }) {
  const [consent, setConsent] = useState(false); const [ready, setReady] = useState(false); const [message, setMessage] = useState(''); const [resolving, setResolving] = useState(false);
  const mount = useRef<HTMLDivElement>(null); const player = useRef<Player | null>(null);
  const latest = useRef({ room, offset, onEnded, onUnavailable, onPlayable, onResolutionFailed, volume, isHost }); latest.current = { room, offset, onEnded, onUnavailable, onPlayable, onResolutionFailed, volume, isHost };
  const failed = useRef(false);
  const resolvingRef = useRef(false);
  const loaded = useRef(''); const lastRevision = useRef(-1); const ended = useRef('');
  const track = room.queue[room.current]; const playbackId = track?.playbackId || track?.id;
  async function resolveAlternative(videoId: string, reason: string) {
    if (!latest.current.isHost || resolvingRef.current) return;
    resolvingRef.current = true;
    setResolving(true);
    try {
      const response = await fetch(`/api/rooms/${latest.current.room.id}/resolve`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ failedVideoId: videoId, resume: latest.current.room.playing }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No playable alternative was found.');
      const canonicalId = latest.current.room.queue[latest.current.room.current]?.id;
      if (canonicalId) latest.current.onPlayable(canonicalId);
      setMessage('A playable upload was found. Loading the same song from that source…');
    } catch (error) { latest.current.onResolutionFailed(); setMessage(`${reason} ${(error as Error).message}`); }
    finally { resolvingRef.current = false; setResolving(false); }
  }
  useEffect(() => {
    if (!consent || !track) return;
    let disposed = false;
    loadYouTube().then(YT => {
      if (disposed || !mount.current) return;
      const element = document.createElement('div'); mount.current.replaceChildren(element);
      player.current = new YT.Player(element, { width: '100%', height: '100%', host: 'https://www.youtube-nocookie.com', playerVars: { playsinline: 1, origin: location.origin, controls: 1, autoplay: 0 }, events: {
        onReady: () => { if (disposed) return; player.current?.setVolume(latest.current.volume); setReady(true); },
        onAutoplayBlocked: () => setMessage('Your browser needs a tap. Press play inside the YouTube player, then re-sync.'),
        onError: (event: { data: number }) => {
          failed.current = true;
          const reason = event.data === 101 || event.data === 150
            ? 'The video owner does not allow this upload to play on other websites.'
            : event.data === 153 ? 'YouTube could not verify this browser’s playback identity. Try opening this room in Chrome or Edge.'
            : event.data === 100 ? 'YouTube says this upload is unavailable or private. Choose another upload.'
            : 'YouTube could not play this upload in this browser or region. Try another upload, or open the room in Chrome or Edge.';
          setMessage(`${reason} (YouTube error ${event.data})`);
          const currentTrack = latest.current.room.queue[latest.current.room.current];
          const failedVideoId = currentTrack?.playbackId || currentTrack?.id;
          if (currentTrack && failedVideoId) { latest.current.onUnavailable(currentTrack.id); void resolveAlternative(failedVideoId, reason); }
        },
        onStateChange: (event: { data: number }) => {
          const current = latest.current.room; const key = `${current.queue[current.current]?.id}:${current.updatedAt}`;
          if (event.data === 0 && current.playing && ended.current !== key) { ended.current = key; latest.current.onEnded(); }
          if (event.data === 1) {
            failed.current = false; setMessage('');
            const videoId = latest.current.room.queue[latest.current.room.current]?.id;
            if (videoId) latest.current.onPlayable(videoId);
          }
        }
      } });
    }).catch(e => setMessage(e.message));
    return () => { disposed = true; player.current?.destroy(); player.current = null; loaded.current = ''; lastRevision.current = -1; setReady(false); };
  // Player is persistent across tracks; official API handles cueing.
  }, [consent, !!track]);
  useEffect(() => {
    if (!ready || !player.current || !track) return;
    const p = player.current; const position = playbackPosition(room, Date.now() + offset);
    if (loaded.current !== playbackId) {
      loaded.current = playbackId; failed.current = false; setMessage('');
      if (room.playing) p.loadVideoById({ videoId: playbackId, startSeconds: position });
      else p.cueVideoById({ videoId: playbackId, startSeconds: position });
    } else if (!failed.current && lastRevision.current !== room.revision) {
      if (Math.abs(p.getCurrentTime() - position) > 1.5) p.seekTo(position, true);
      if (room.playing) p.playVideo(); else p.pauseVideo();
    }
    lastRevision.current = room.revision;
  }, [room, ready, offset, track, playbackId]);
  useEffect(() => { if (ready) player.current?.setVolume(volume); }, [volume, ready]);
  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(() => {
      const { room, offset } = latest.current; const p = player.current;
      // Do not force playback while the player is buffering or blocked. No ad detection or interception.
      if (p && !failed.current && room.playing && p.getPlayerState() === 1) {
        const target = playbackPosition(room, Date.now() + offset);
        if (Math.abs(p.getCurrentTime() - target) > 2.5) p.seekTo(target, true);
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [ready]);
  return <div className="youtube-section">{!track ? <div className="player-empty"><Headphones size={32}/><h3>A little quiet, for now.</h3><p>Add the first song to your shared queue.</p></div> : !consent ? <div className="player-consent"><div className="consent-record"><MusicDisc/></div><h3>Ready when you are.</h3><p>Enable the YouTube player to listen. YouTube receives your IP and device data and may show its own ads.</p><button className="button button-primary" onClick={() => setConsent(true)}><Headphones size={17}/> Enable YouTube player</button><a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">YouTube privacy policy ↗</a></div> : <div className="youtube-mount" ref={mount}/>}{message && <div className="player-failure" role="alert"><p>{message}</p>{resolving ? <p>Looking for another upload…</p> : failed.current && track && (isHost && room.id !== 'demo' ? <AttachRecording key={track.id} roomId={room.id} trackId={track.id}/> : <p>The host can attach a recording for everyone.</p>)}</div>}{consent && track && !message && <button className="resync-button" onClick={() => { const p = player.current; if (p) { p.seekTo(playbackPosition(room, Date.now() + offset), true); if (room.playing) p.playVideo(); else p.pauseVideo(); } }}><RefreshCw size={12}/> Re-sync my player</button>}</div>;
}
function MusicDisc() { return <div className="small-record"><i/></div>; }

function AttachRecording({ roomId, trackId }: { roomId: string; trackId: string }) {
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  async function upload(file: File) {
    setBusy(true);
    setFeedback('Uploading room audio…');
    try {
      if (file.size > 4194304) throw new Error('Choose a file up to 4 MiB.');
      const response = await fetch(`/api/rooms/${roomId}/audio`, { method: 'POST',
        headers: { 'Content-Type': file.type, 'x-track-id': trackId }, body: file });
      if (!response.ok) throw new Error((await response.json()).error);
      setFeedback('Recording attached. Connecting the room…');
    } catch (error) { setFeedback((error as Error).message); }
    finally { setBusy(false); }
  }
  return <div><a href={`https://www.youtube.com/watch?v=${encodeURIComponent(trackId)}`} target="_blank" rel="noreferrer">Open original on YouTube ↗</a>
    <label style={{display: 'grid', gap: 8, marginTop: 12}}>Attach a recording you can share (up to 4 MiB)
    <input type="file" accept=".mp3,.m4a,.ogg,.wav" disabled={busy} onChange={event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = '';
      if (file) void upload(file);
    }}/></label><p role="status">{feedback}</p></div>;
}
