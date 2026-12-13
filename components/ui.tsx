'use client';
import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { AudioLines, ArrowUpRight, Check, Copy, Link2, Mail, Send, X } from 'lucide-react';
import type { Member } from '@/lib/model';

export function Logo() { return <Link className="logo" href="/" aria-label="Music Flow home"><span className="logo-icon"><AudioLines size={22} /></span>music<span className="logo-light">flow</span><span className="logo-dot">.</span></Link>; }
export function Avatar({ kind = 'cat', size = 48, className = '' }: { kind?: Member['avatar']; size?: number; className?: string }) {
  const colors = { cat: '#eab59b', bunny: '#c7bce0', bear: '#d9b578', ghost: '#bad0cf', frog: '#bdcb95', fox: '#e99b76' };
  return <span className={`avatar ${className}`} style={{ width: size, height: size, background: colors[kind] }}>
    <svg width="85%" height="85%" viewBox="0 0 60 60" fill="none" aria-hidden="true">
      {kind === 'cat' || kind === 'fox' ? <path d="M12 30 L10 12 L25 22 M48 30 L50 12 L35 22" fill="#fff5df" stroke="#44392f" strokeWidth="1.5" strokeLinejoin="round" /> : kind === 'bunny' ? <><ellipse cx="22" cy="17" rx="5" ry="13" fill="#fff5df" /><ellipse cx="38" cy="17" rx="5" ry="13" fill="#fff5df" /></> : kind === 'bear' ? <><circle cx="15" cy="20" r="8" fill="#fff5df"/><circle cx="45" cy="20" r="8" fill="#fff5df"/></> : kind === 'frog' ? <><circle cx="19" cy="23" r="9" fill="#e7edbd"/><circle cx="41" cy="23" r="9" fill="#e7edbd"/></> : null}
      <path d={kind === 'ghost' ? 'M12 47 V30 A18 18 0 0 1 48 30 V47 L42 43 L36 48 L30 44 L24 48 L18 43 Z' : 'M11 34 C11 14 49 14 49 34 C49 53 11 53 11 34Z'} fill={kind === 'frog' ? '#e7edbd' : '#fff5df'} />
      <path d="M20 31 v3 M40 31 v3" stroke="#44392f" strokeWidth="3" strokeLinecap="round" />
      <path d="M26 38 Q30 43 34 38" stroke="#44392f" strokeWidth="1.8" strokeLinecap="round"/>
      <ellipse cx="17" cy="38" rx="4" ry="2" fill="#eea49a"/><ellipse cx="43" cy="38" rx="4" ry="2" fill="#eea49a"/>
      {kind === 'cat' ? <path d="M8 35 l7 1 M8 39 l7 -1 M45 36 l7 -1 M45 38 l7 1" stroke="#44392f" strokeWidth="1"/> : null}
    </svg>
  </span>;
}
export function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null); const titleId = useId();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const root = ref.current;
    root?.querySelector<HTMLElement>('input, button, a, select')?.focus();
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
      if (e.key !== 'Tab') return;
      const nodes = [...(root?.querySelectorAll<HTMLElement>('button:not(:disabled), input, a[href], select, [tabindex="0"]') || [])];
      if (e.shiftKey && document.activeElement === nodes[0]) { e.preventDefault(); nodes.at(-1)?.focus(); }
      else if (!e.shiftKey && document.activeElement === nodes.at(-1)) { e.preventDefault(); nodes[0]?.focus(); }
    }
    document.addEventListener('keydown', key);
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', key); previous?.focus(); };
  }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className="modal" ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId}><div className="modal-title"><h2 id={titleId}>{title}</h2><button className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={20}/></button></div>{children}</div></div>;
}
export function ShareLinks({ url }: { url: string }) {
  const [copied, setCopied] = useState(false); const [error, setError] = useState('');
  async function copy() { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { setError('Copy the link from the field above.'); } }
  return <div className="share-content"><div className="copy-field"><input readOnly aria-label="Private room link" value={url} onFocus={e => e.target.select()}/><button onClick={copy} aria-label="Copy room link">{copied ? <Check size={19}/> : <Copy size={19}/>}</button></div><p className="small muted" aria-live="polite">{copied ? 'Copied. A good moment is better shared.' : error || 'Anyone with this link can join. Share it with your people.'}</p><div className="share-options"><a href={`https://wa.me/?text=${encodeURIComponent(`Come listen with me on Music Flow ${url}`)}`} target="_blank" rel="noreferrer"><Send size={17}/> WhatsApp</a><a href={`https://t.me/share/url?url=${encodeURIComponent(url)}&text=Come%20listen%20with%20me`} target="_blank" rel="noreferrer"><Send size={17}/> Telegram</a><a href={`mailto:?subject=Our%20little%20listening%20room&body=${encodeURIComponent(`Come listen with me: ${url}`)}`}><Mail size={17}/> Email</a><button onClick={async () => { if (navigator.share) { try { await navigator.share({ title: 'Come listen with me', url }); } catch { /* Cancellation is expected. */ } } else await copy(); }}><Link2 size={17}/> More / Instagram</button></div><p className="small muted">For Instagram, copy the link into a direct message.</p></div>;
}
export function Footer() { return <footer className="footer"><Logo/><span>A little closer, one song at a time.</span><div><Link href="/privacy">Privacy</Link><Link href="/terms">Terms <ArrowUpRight size={12}/></Link></div></footer>; }
