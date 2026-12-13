'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import * as Ably from 'ably';
import { ArrowLeft, ArrowRight, AudioLines, Check, ChevronRight, Crown, Headphones, Heart, Link2, ListMusic, Loader2, LockKeyhole, LogOut, Music2, Pause, Play, Plus, Search, Settings2, Share2, SkipForward, Sparkles, Trash2, Users, Volume2, X } from 'lucide-react';
import { Action, avatarIds, formatTime, Member, moods, parseYouTube, playbackPosition, Room, Track, transition } from '@/lib/model';
import { demoRoom } from '@/lib/demo';
import { isAudioLink } from '@/lib/model';
import { Avatar, Logo, Modal, ShareLinks } from './ui';
import { YouTubePlayer } from './youtube-player';
import { AdSlot } from './ad-slot';

type Snapshot = { room: Room; userId: string; serverTime: number; transport: 'poll' | 'ably'; onlineIds?: string[] };
async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', ...options?.headers }, cache: 'no-store' });
  const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Unable to connect. Try again.'); return data;
}
export function ListeningRoom({ id }: { id: string }) {
  const demo = id === 'demo'; const [room, setRoom] = useState<Room | null>(null); const [userId, setUserId] = useState('');
  const [joining, setJoining] = useState(false); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [connected, setConnected] = useState(false);
  const [nickname, setNickname] = useState(''); const [avatar, setAvatar] = useState<Member['avatar']>('cat');
  const [dialog, setDialog] = useState<'share' | 'add' | 'import' | 'settings' | null>(null);
  const [query, setQuery] = useState(''); const [results, setResults] = useState<Track[]>([]); const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(''); const [offset, setOffset] = useState(0); const [now, setNow] = useState(Date.now());
  const [volume, setVolume] = useState(65); const [onlineIds, setOnlineIds] = useState<string[]>([]);
  const [unavailableId, setUnavailableId] = useState<string | null>(null);
  const [transport, setTransport] = useState<'poll' | 'ably' | null>(null);
  const [youtubeSearch, setYoutubeSearch] = useState(false);
  useEffect(() => { fetch('/api/config').then(r => r.json()).then(config => setYoutubeSearch(config.youtubeSearch)).catch(() => {}); }, []);
  const current = useRef<Room | null>(null); current.current = room;
  const closeDialog = useCallback(() => { setDialog(null); setQuery(''); setResults([]); setSearchError(''); }, []);
  const accept = useCallback((data: Snapshot, started = Date.now()) => {
    setRoom(previous => !previous || data.room.revision >= previous.revision ? data.room : previous);
    setUserId(data.userId); setOffset(data.serverTime - (started + Date.now()) / 2);
    setTransport(data.transport); if (data.onlineIds) setOnlineIds(data.onlineIds);
  }, []);
  useEffect(() => {
    let active = true;
    if (demo) {
      let initial = demoRoom();
      try { const saved = localStorage.getItem('musicflow-demo'); if (saved) { const parsed = JSON.parse(saved) as Room; if (parsed.expiresAt > Date.now()) initial = parsed; } } catch { /* Start fresh if browser storage is unavailable. */ }
      setRoom(initial); setUserId('demo-you'); setNickname(initial.members[0]?.nickname || 'You'); setJoining(true); setLoading(false);
      return;
    }
    const started = Date.now();
    api<Snapshot>(`/api/rooms/${id}`).then(data => { if (!active) return; accept(data, started); const member = data.room.members.find(m => m.id === data.userId); setNickname(member?.nickname || ''); setAvatar(member?.avatar || 'cat'); if (member?.nickname === 'Host') setJoining(true); }).catch(() => { if (active) setJoining(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, demo, accept]);
  useEffect(() => {
    if (!room || !userId || demo || !transport) return;
    let disposed = false;
    if (transport === 'poll') {
      let timer: ReturnType<typeof setTimeout>;
      const poll = async () => {
        const started = Date.now();
        try { const data = await api<Snapshot>(`/api/rooms/${id}`); if (!disposed) { accept(data, started); setConnected(true); } }
        catch (e) { if (!disposed) { setConnected(false); setNotice((e as Error).message); } }
        finally { if (!disposed) timer = setTimeout(poll, 1000); }
      };
      void poll();
      return () => { disposed = true; clearTimeout(timer); };
    }
    const client = new Ably.Realtime({ authUrl: `/api/rooms/${id}/token`, authMethod: 'GET', autoConnect: true });
    const channel = client.channels.get(`room:${id}`);
    client.connection.on('connected', () => { setConnected(true); refresh(); });
    client.connection.on('disconnected', () => setConnected(false));
    client.connection.on('suspended', () => setConnected(false));
    client.connection.on('failed', () => { setConnected(false); setNotice('Live connection paused. Checking for room updates periodically.'); });
    channel.subscribe('room', message => { if (disposed) return; const next = message.data as Room; setRoom(old => !old || next.revision > old.revision ? next : old); }).catch(() => setConnected(false));
    async function presence() { try { const people = await channel.presence.get(); if (!disposed) setOnlineIds([...new Set(people.map(p => p.clientId))]); } catch { /* Read recovery continues below. */ } }
    channel.presence.subscribe(presence).then(() => channel.presence.enter()).then(presence).catch(() => {});
    async function refresh() {
      const started = Date.now();
      try { const data = await api<Snapshot>(`/api/rooms/${id}`); if (!disposed) accept(data, started); }
      catch (e) { if (!disposed) { setConnected(false); setNotice((e as Error).message); } }
    }
    const timer = setInterval(refresh, 30000);
    const visible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', visible);
    return () => { disposed = true; clearInterval(timer); document.removeEventListener('visibilitychange', visible); client.close(); };
  // One connection per membership, independent of queue updates.
  }, [id, userId, demo, !!room, accept, transport]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => { if (demo && room) { try { localStorage.setItem('musicflow-demo', JSON.stringify(room)); } catch { /* Ephemeral mode is fine. */ } } }, [demo, room]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 7000); return () => clearTimeout(timer); }, [notice]);
  async function join(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      if (demo) { const updated = transition(current.current!, 'demo-you', { type: 'profile', nickname: nickname.trim() || 'You', avatar }); setRoom(updated); }
      else { const started = Date.now(); accept(await api<Snapshot>(`/api/rooms/${id}`, { method: 'POST', body: JSON.stringify({ nickname, avatar }) }), started); }
      setJoining(false);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function act(action: Action, tracks: Track[] = []) {
    if (busy || !current.current) return false;
    setBusy(true); setError('');
    try {
      if (demo) {
        if (action.type === 'import') throw new Error('Playlist imports are available in connected live rooms. Try adding a video link here.');
        setRoom(transition(current.current, userId, action, tracks));
      } else { const started = Date.now(); accept(await api<Snapshot>(`/api/rooms/${id}`, { method: 'PATCH', body: JSON.stringify({ ...action, revision: current.current.revision }) }), started); }
      return true;
    } catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  }
  useEffect(() => {
    const selectSong = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('.track-info, .track-duration, .track-index')) return;
      const row = target.closest('.queue-track'); const list = row?.parentElement;
      if (current.current?.host !== userId || busy || !row || !list) return;
      const index = Array.from(list.children).indexOf(row);
      if (index >= 0) { setUnavailableId(null); void act({ type: 'play', index }); }
    };
    document.addEventListener('click', selectSong);
    return () => document.removeEventListener('click', selectSong);
  }, [busy, userId, room?.revision]);
  async function addTrack(track: Track) { if (await act({ type: 'add', videoId: track.id }, [track])) setNotice('Added to your shared queue.'); }
  async function search(e: React.FormEvent) {
    e.preventDefault(); setSearchError('');
    const parsed = parseYouTube(query.trim());
    if (dialog === 'add' && isAudioLink(query.trim())) {
      if (await act({ type: 'audio', url: query.trim() })) closeDialog();
      return;
    }
    if (dialog === 'import') {
      if (!parsed.playlistId) { setSearchError('Paste a public or unlisted YouTube playlist link.'); return; }
      if (await act({ type: 'import', playlistId: parsed.playlistId })) { closeDialog(); setNotice('Available songs imported, up to 100 per room.'); } return;
    }
    if (parsed.videoId) {
      if (await act({ type: 'add', videoId: parsed.videoId }, [{ id: parsed.videoId, title: 'Your YouTube pick', artist: 'YouTube · open player for details', duration: 0, addedBy: nickname }])) { setQuery(''); setNotice('Song added to the queue.'); } return;
    }
    if (/^https?:/.test(query.trim())) { setSearchError('Use a YouTube video link, or import a playlist from the playlist menu.'); return; }
    if (demo) { setSearchError('Search needs a connected live room and a YouTube API key. In this demo, paste a YouTube video link.'); return; }
    setSearching(true);
    try { const data = await api<{ tracks: Track[] }>(`/api/youtube?room=${id}&q=${encodeURIComponent(query.trim())}`); setResults(data.tracks); if (!data.tracks.length) setSearchError('No songs found. Try an artist or a different title.'); }
    catch (e) { setSearchError((e as Error).message); } finally { setSearching(false); }
  }
  const [audioMetadata, setAudioMetadata] = useState({ id: '', duration: 0 });
  const host = room?.host === userId;
  const selected = room?.queue[room.current];
  const track = selected && selected.id === audioMetadata.id ? { ...selected, duration: audioMetadata.duration } : selected;
  const position = room ? playbackPosition(room, now + offset) : 0;
  useEffect(() => { if (unavailableId && (track?.audioAttachment || track?.id !== unavailableId)) setUnavailableId(null); }, [track?.id, track?.audioAttachment, unavailableId]);
  const ended = !!room && room.expiresAt <= now + offset;
  if (loading) return <div className="loading-screen"><Logo/><Loader2 className="spin"/><p>Finding your little corner…</p></div>;
  if (ended) return <div className="loading-screen"><Logo/><Headphones size={42}/><h1>That was a good moment.</h1><p>This room has ended. There’s always room for another song.</p><Link className="button button-primary" href="/">Make a new room <ArrowRight size={17}/></Link></div>;
  if (joining || !room) return <div className="join-screen"><header><Logo/><Link href="/" className="text-button"><ArrowLeft size={15}/> Back home</Link></header><main className="join-card"><div className="eyebrow"><span className="live-dot"/>{demo ? 'A LITTLE LOOK INSIDE' : 'YOU’RE INVITED'}</div><h1>Come as you are.<br/><span className="serif">Stay for a song.</span></h1><p className="muted">{demo ? 'This is a local demo. Explore the room on this browser; it won’t connect other devices.' : 'Pick a nickname and a little companion. Your people will see these in the room.'}</p><form onSubmit={join}><label className="field-label" htmlFor="nickname">What should we call you?</label><input id="nickname" className="text-input" placeholder="Your nickname" required maxLength={24} value={nickname} onChange={e => setNickname(e.target.value)}/><fieldset className="avatar-fieldset"><legend>Pick your listening buddy</legend><div className="avatar-picker">{avatarIds.map(kind => <button type="button" key={kind} className={avatar === kind ? 'selected' : ''} onClick={() => setAvatar(kind)} aria-label={kind} aria-pressed={avatar === kind}><Avatar kind={kind} size={52}/>{avatar === kind && <span><Check size={10}/></span>}</button>)}</div></fieldset>{error && <p className="error" role="alert">{error}</p>}<button className="button button-primary full-width" disabled={busy}>{busy ? 'Opening the door…' : demo ? 'Explore the demo room' : 'Enter listening room'}<ArrowRight size={18}/></button></form><div className="join-footnote"><LockKeyhole size={13}/><span>No microphone. No camera. Just you.</span></div></main><span className="join-decoration">✳</span></div>;
  return <div className={`room-app mood-${moods.indexOf(room.mood)}`}><header className="room-header"><Logo/><span className="room-header-label"><LockKeyhole size={13}/> PRIVATE LISTENING ROOM</span><div><Link href="/" className="icon-button" aria-label="Leave room"><LogOut size={19}/></Link><button className="button button-primary button-small" onClick={() => setDialog('share')}><Plus size={16}/> Invite your people</button></div></header>
    {transport === 'poll' && <div className="demo-banner"><span>Local server room · share with other browsers on this computer. Remote invites require public hosting.</span></div>}{demo && <div className="demo-banner"><Sparkles size={14}/><span>Local demo · this room stays in your browser. Connect the services to listen across devices.</span><Link href="/">Create a live room <ArrowUpRightIcon/></Link></div>}
    <main className="room-main"><div className="room-heading"><div><div className="eyebrow subtle">THE WORLD CAN WAIT A LITTLE</div><h1>Your little listening room<span>.</span></h1><p>Different places. Same soundtrack.</p></div><div className={`connection-status ${connected || demo ? 'is-connected' : ''}`}><span/>{demo ? 'Local demo' : connected ? 'Room connected' : 'Reconnecting…'}</div></div>
      {error && <div className="error room-error" role="alert">{error}<button aria-label="Dismiss error" onClick={() => setError('')}><X size={16}/></button></div>}
      <div className="room-grid"><section className="listening-panel"><div className="panel-heading"><span><Headphones size={15}/> THE LISTENING CORNER</span><button className="mood-button" onClick={() => setDialog('settings')}><span className="mood-dot"/>{room.mood}<Settings2 size={13}/></button></div><YouTubePlayer onAudioDuration={setAudioMetadata} isHost={host} onUnavailable={(videoId) => { setUnavailableId(videoId); if (host && current.current?.playing) void act({ type: 'pause' }); }} onPlayable={(videoId) => { if (unavailableId === videoId) setUnavailableId(null); }} onSkip={() => void act({ type: 'next' })} onRemove={() => void act({ type: 'remove', index: room.current })} room={room} offset={offset} volume={volume} onEnded={() => { if (host) void act({ type: 'next' }); }}/><div className="now-playing"><div className="eyebrow subtle">{unavailableId === track?.id ? 'UNAVAILABLE ON THIS WEBSITE' : room.playing ? 'IN THE MOMENT' : 'READY WHEN YOU ARE'}</div><h2>{track?.title || 'Every good room starts with a song.'}</h2><p>{track?.artist || 'Bring a favourite. Discover a new one.'}</p></div><div className="playback"><div className="timeline"><input type="range" aria-label="Playback position" min="0" max={track?.duration || 1} step="1" value={track?.duration ? Math.min(position, track.duration) : 0} disabled={!host || !track?.duration || busy || unavailableId === track?.id} onChange={e => { void act({ type: 'seek', position: Number(e.target.value) }); }}/><div><span>{formatTime(position)}</span><span>{track?.duration ? formatTime(track.duration) : track ? 'LIVE / —' : '0:00'}</span></div></div><div className="playback-controls"><div className="host-control"><Crown size={14}/><span>{host ? 'You’re the host' : 'Host controls playback'}</span></div><div className="main-controls"><button className="play-button" aria-label={room.playing ? 'Pause for everyone' : 'Play for everyone'} disabled={!host || !track || busy || unavailableId === track?.id} onClick={() => void act({ type: room.playing ? 'pause' : 'play' })}>{room.playing ? <Pause size={23} fill="currentColor"/> : <Play size={23} fill="currentColor"/>}</button><button className="icon-button" aria-label="Next song" disabled={!host || !track || busy} onClick={() => void act({ type: 'next' })}><SkipForward size={22}/></button></div><div className="volume-control"><Volume2 size={16}/><input aria-label="My volume" type="range" min="0" max="100" value={volume} onChange={e => setVolume(Number(e.target.value))}/></div></div></div><p className="sync-note"><AudioLines size={13}/> Shared playback clock · buffering and YouTube ads may affect sync.</p></section>
      <aside className="queue-panel"><div className="panel-heading"><span><ListMusic size={17}/> OUR SHARED QUEUE <b>{room.queue.length}</b></span><button className="icon-button" aria-label="Add a song" onClick={() => setDialog('add')}><Plus size={20}/></button></div><div className="queue-intro"><h2>A little you. A little them.</h2><p>Everyone brings something to the soundtrack.</p></div><button className="queue-search" onClick={() => setDialog('add')}><Search size={17}/><span>{youtubeSearch ? 'Find a song or paste a YouTube link' : 'Paste a YouTube video link'}</span><Plus size={16}/></button><div className="queue-list">{room.queue.length === 0 ? <div className="empty-queue"><Music2 size={30}/><h3>The first song is yours.</h3><p>Add a song above or bring a playlist below.</p></div> : room.queue.map((song, index) => <div className={`queue-track ${index === room.current ? 'active-track' : ''}`} key={song.id}><span className="track-index">{index === room.current && room.playing ? <AudioLines size={16}/> : String(index + 1).padStart(2, '0')}</span><button className={`track-art art-${index % 4}`} disabled={!host || busy} onClick={() => void act({ type: 'play', index })} aria-label={`Play ${song.title}`}><Music2 size={20}/><span className="track-hover-play"><Play size={16}/></span></button><div className="track-info"><strong>{song.title}</strong><span>{song.artist}</span><small>Added by {song.addedBy}</small></div><span className="track-duration">{song.duration ? formatTime(song.duration) : '—'}</span>{host && <button className="track-remove" aria-label={`Remove ${song.title}`} disabled={busy} onClick={() => void act({ type: 'remove', index })}><X size={14}/></button>}</div>)}</div><div className="queue-bottom"><button className="button button-outline full-width" onClick={() => setDialog('add')}><Plus size={16}/> Add your next favourite</button>{host && youtubeSearch && <button className="text-button import-button" onClick={() => setDialog('import')}><Link2 size={14}/> Bring a YouTube playlist <ChevronRight size={14}/></button>}</div></aside>
      <section className="people-panel"><div className="panel-heading"><span><Users size={16}/> GOOD COMPANY <b>{room.members.length}</b></span><span className="small muted">{demo ? 'Just you, exploring' : `${onlineIds.length} connected`}</span></div><div className="people-list">{room.members.map(member => <div className="person" key={member.id}><div className="person-avatar"><Avatar kind={member.avatar} size={45}/>{(demo || onlineIds.includes(member.id)) && <i/>}</div><div><strong>{member.nickname}{member.id === userId ? ' (you)' : ''}</strong><span>{member.id === room.host ? <><Crown size={10}/> Room host</> : onlineIds.includes(member.id) ? 'Here for the music' : 'Away for a moment'}</span></div></div>)}<button className="invite-person" onClick={() => setDialog('share')}><span><Plus size={18}/></span><div>Save someone a spot<small>Send them your room link</small></div></button></div></section><AdSlot/></div><div className="room-bottom-note"><Heart size={13}/> A little closer, one song at a time.<span>Rooms expire after 24 hours · <Link href="/privacy">Privacy</Link></span></div></main>
    {notice && <div className="toast" role="status"><Check size={16}/>{notice}</div>}
    {dialog && <Modal title={dialog === 'share' ? 'Good company is one link away.' : dialog === 'import' ? 'Bring your favourite collection.' : dialog === 'settings' ? 'Set the feeling.' : 'What should we listen to?'} onClose={closeDialog}>
      {dialog === 'share' ? demo ? <div><p className="muted">This demo lives only in your browser. Create a connected live room to invite your people.</p><Link href="/" className="button button-primary">Back to create a room <ArrowRight size={17}/></Link></div> : <ShareLinks url={typeof location !== 'undefined' ? `${location.origin}/room/${id}` : ''}/> : dialog === 'settings' ? <><p className="muted">A colour for your soundtrack. The host sets the room’s mood.</p><div className="mood-picker">{moods.map((mood, i) => <button key={mood} disabled={!host || busy} className={`mood-choice mood-choice-${i} ${room.mood === mood ? 'chosen' : ''}`} onClick={() => void act({ type: 'mood', mood })}><span>✳</span>{mood}{room.mood === mood && <Check size={15}/>}</button>)}</div>{host && <details className="end-room-details"><summary>Room controls</summary><p className="small muted">Ending the room stops access for everyone. This cannot be undone.</p><button className="button button-danger" disabled={busy} onClick={() => void act({ type: 'close' })}>End this room</button></details>}</> : <><p className="muted">{dialog === 'import' ? 'Paste a public or unlisted YouTube playlist. We’ll bring in up to 100 available, embeddable songs.' : 'Search YouTube, paste a video link, or share a direct HTTPS link to an MP3, M4A, Ogg or WAV you have permission to stream.'}</p>{!youtubeSearch && <p className="small muted">Add songs using YouTube video links. Search and playlist import become available when the server has a YouTube API key.</p>}<form className="song-search-form" onSubmit={search}><label className="sr-only" htmlFor="song-search">{dialog === 'import' ? 'YouTube playlist link' : 'Search songs or paste a video link'}</label><input id="song-search" className="text-input" value={query} onChange={e => setQuery(e.target.value)} required maxLength={500} placeholder={dialog === 'import' ? 'https://youtube.com/playlist?list=…' : 'Search or paste an audio or YouTube link…'}/><button className="button button-primary" disabled={busy || searching}>{searching || busy ? <Loader2 className="spin" size={18}/> : dialog === 'import' ? 'Import' : <ArrowRight size={19}/>}<span className="sr-only">Submit</span></button></form>{(searchError || error) && <p className="error" role="alert">{searchError || error}</p>}<div className="search-results">{results.map(song => <div key={song.id}><span className="search-art"><Music2 size={21}/></span><div><strong>{song.title}</strong><span>{song.artist} · {formatTime(song.duration)}</span></div><button className="icon-button" disabled={busy || room.queue.some(t => t.id === song.id)} aria-label={`Add ${song.title}`} onClick={() => void addTrack(song)}>{room.queue.some(t => t.id === song.id) ? <Check size={18}/> : <Plus size={18}/>}</button></div>)}</div><div className="youtube-attribution"><span>▶</span> YouTube <small>Playback availability depends on the video and your region.</small></div></>}
    </Modal>}
  </div>;
}
function ArrowUpRightIcon() { return <ChevronRight size={14}/>; }
