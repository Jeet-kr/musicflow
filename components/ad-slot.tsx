'use client';
import { useEffect, useRef } from 'react';
// Disabled by default. The publisher must install a certified CMP before enabling.
// No auto ads, overlays, interstitials, forced refresh, audio, or in-player ad code.
declare global { interface Window { adsbygoogle?: Record<string, unknown>[] } }
export function AdSlot() {
  const ref = useRef<HTMLModElement>(null);
  const enabled = process.env.NEXT_PUBLIC_ADS_ENABLED === 'true' && !!process.env.NEXT_PUBLIC_ADSENSE_CLIENT && !!process.env.NEXT_PUBLIC_ADSENSE_SLOT;
  useEffect(() => {
    if (!enabled || !ref.current) return;
    const push = () => { try { (window.adsbygoogle ||= []).push({}); } catch { /* Ad blockers and no-fill must not interrupt listening. */ } };
    let script = document.querySelector<HTMLScriptElement>('script[data-musicflow-ads]');
    if (!script) { script = document.createElement('script'); script.async = true; script.crossOrigin = 'anonymous'; script.dataset.musicflowAds = 'true'; script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${process.env.NEXT_PUBLIC_ADSENSE_CLIENT}`; script.addEventListener('load', push, { once: true }); document.head.appendChild(script); }
    else push();
  }, [enabled]);
  return <aside className={`ad-slot ${enabled ? 'ad-enabled' : ''}`} aria-label="Advertisement space"><span className="ad-label">ADVERTISEMENT</span>{enabled ? <ins ref={ref} className="adsbygoogle" style={{ display: 'block' }} data-ad-client={process.env.NEXT_PUBLIC_ADSENSE_CLIENT} data-ad-slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT} data-ad-format="auto" data-full-width-responsive="true"/> : <><span className="ad-placeholder">A quiet spot for a little support.</span><span className="small muted">Display ad space · never over your player</span></>}</aside>;
}
