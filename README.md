# Music Flow

A warm, responsive listening room application built with Next.js App Router, React, TypeScript, Upstash Redis, Ably, and the official YouTube IFrame API. Deploys to Vercel without running a persistent WebSocket server.

## Run locally

Requires Node.js 20.9+ (Node 24 recommended).

```sh
npm install
cp .env.example .env.local
npm run dev
```

Open http://127.0.0.1:3000. `/room/demo` works without credentials. It is explicitly a **single-browser local demo**, not a remotely shared room. Demo track metadata is illustrative; real rooms resolve metadata from YouTube. No fake people or connection counts are shown.

The scripts use Next.js's supported Webpack bundler for compatibility with Windows environments that restrict filesystem junction creation.

## Connect live rooms

Set these server-only environment variables in `.env.local` and in Vercel Project Settings → Environment Variables:

| Variable | Source / purpose |
| --- | --- |
| `UPSTASH_REDIS_REST_URL` | REST endpoint for an Upstash Redis database |
| `UPSTASH_REDIS_REST_TOKEN` | Redis REST token |
| `ABLY_API_KEY` | Ably server API key with publish, subscribe, and presence access to `room:*` |
| `SESSION_SECRET` | Cryptographically random secret of at least 32 characters; keep stable across deployments |
| `YOUTUBE_API_KEY` | Google Cloud key for YouTube Data API v3; needed for search and playlist imports |

Generate a session secret locally with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Never expose server keys through `NEXT_PUBLIC_` variables. Restrict the Google key to YouTube Data API v3 and set quota alerts. Use separate preview/production services and secrets.

Without a YouTube API key, live rooms can add direct video links using YouTube's oEmbed metadata endpoint. Public/unlisted playlist imports load up to 100 available embeddable videos. Private/deleted/restricted videos may be skipped or fail at playback. Search is submit-driven, cached for one hour, limited per IP, and capped at 70 uncached searches per UTC day by default to protect the typical 10,000-unit project quota. The 70-search budget is shared by this app, not a substitute for Google Cloud quota controls or multi-environment accounting.

When the IFrame API returns error 101/150, the owner has disabled embedded playback. With `YOUTUBE_API_KEY` configured, Music Flow preserves the requested queue item and searches for an embeddable, syndicated upload with a strong title/artist match. The original video ID remains the queue identity and the alternate is stored only as its playback source. Automatic substitution cannot guarantee every song: if YouTube has no permitted upload, use a separately licensed catalogue or audio that you have rights to host. The app does not download, proxy, extract, or bypass YouTube content.

## Deploy to Vercel

1. Push this directory to your own Git repository, then import it into Vercel.
2. Select the **Next.js** preset; root directory is the repository root. Build: `npm run build`. No custom output directory.
3. Configure the environment variables above. Choose a Vercel region close to your Redis database for lower mutation latency.
4. Deploy. Service credentials are read by server routes; the client obtains scoped, short-lived Ably tokens.
5. Validate using two independent browsers/devices, one on the invite link. Complete the launch checks below before opening public traffic.

Alternatively run the official Vercel CLI from this project after authenticating your own account. This repository does not contain Vercel credentials and has not itself been deployed.

## What is implemented

- Landing page, original CSS/SVG listening artwork, six cute illustrated avatar options, mobile layouts, reduced-motion support, keyboard-focusable controls, dialog focus trapping.
- Email syntax, selected disposable/example-domain rejection, and DNS MX checks; no email is sent or persisted. **Mailbox existence/ownership cannot be verified without a verification step.** The short denylist is not comprehensive disposable-email detection.
- 192-bit unguessable invite links; 24-hour rooms; up to 24 members and 100 unique videos. The invite is a bearer capability: anyone who has it can join.
- Signed HTTP-only cookie sessions. The host is assigned by the server. Queue/playback reads and scoped Ably tokens require membership. Only the host controls play, pause, seek, next, remove, mood, and closure. Anyone in the room may add individual videos.
- Redis revision compare-and-swap prevents concurrent edits from silently overwriting each other. Atomic rate limits protect API routes. Rooms and metadata have bounded lifetimes.
- Ably pushes room state and presence; periodic refresh and visibility recovery repair lost events. Server-clock offset and periodic drift correction coordinate official YouTube players. Local volume is independent.
- Shared queue, URL additions, search, playlist imports, native share, copy, WhatsApp, Telegram, email, and an Instagram copy-link flow.
- Explicit player activation, visible native YouTube controls, autoplay-blocked/error feedback, manual re-sync, and responsive display ad slots outside the player.
- Honest privacy and terms pages describing the implementation and remaining operator obligations.

## YouTube limitations and advertising

This app **does not block, bypass, mute, detect, or alter YouTube advertisements**, extract audio, hide the video player, download music, or implement background playback. An auto-updating ad blocker is intentionally not included. YouTube policy forbids interfering with ads; embedding cannot promise interruption-free playback. Buffering, browser autoplay rules, regional restrictions, live streams, and ads can prevent tight synchronization. Live streams do not have a stable finite seek clock and are best-effort. Use regular music videos for sync testing.

Moods are explicit host-selected visual palettes, not inferred emotion/audio analysis. Audio analysis would require access the official iframe does not provide.

Display ads are off by default. `components/ad-slot.tsx` reserves an unobtrusive responsive slot. To enable after review:

1. Obtain AdSense approval, create a responsive **display** unit, and configure an appropriate Google-certified CMP / regional consent flow.
2. Update privacy/terms with the real operator identity, contact, log retention, and ad processing details. Configure required ads.txt through the publisher's approved setup.
3. Set `NEXT_PUBLIC_ADSENSE_CLIENT`, `NEXT_PUBLIC_ADSENSE_SLOT`, and `NEXT_PUBLIC_ADS_ENABLED=true`, then rebuild.
4. Verify the CMP correctly gates requests where required. The component does not substitute for a CMP. Do not enable ad-serving until consent integration is complete.
5. Keep Auto ads and vignette/anchor formats disabled for this experience. Google chooses ads for each eligible visitor according to consent and inventory; different creative for every visitor is not guaranteed. Do not auto-refresh ads.

References checked November 30, 2026:

- https://developers.google.com/youtube/terms/developer-policies-guide
- https://developers.google.com/youtube/iframe_api_reference
- https://developers.google.com/youtube/v3/getting-started
- https://support.google.com/adsense/answer/13554116
- https://support.google.com/adsense/answer/10734935

## Verification

```sh
npm run typecheck
npm test
npm run build
```

Automated tests cover host authorization, nonmember/expired-room rejection, playback timing, queue limits, duplicate handling, queue removal, closure, and URL validation. They do not replace live provider integration tests.

Local verification on November 30, 2026: seven model/security tests passed; TypeScript passed; desktop and 390px browser checks covered onboarding, adding/removing video links, mood changes, and official YouTube playback at zero volume. A homepage illustration overflow was corrected and rechecked. Unconfigured room creation correctly returned HTTP 503 with setup guidance. Live Ably/Redis/DNS/search/import integration and cross-device drift have **not** been verified without credentials. Google Fonts currently serves the two web fonts; self-host them or disclose that provider when finalizing the production privacy notice.

Two-device acceptance procedure after services are configured:

1. Create a room with a valid domain. Confirm no email is delivered. Invite a second device; choose separate nicknames/avatars.
2. Add songs concurrently from both devices. Ensure both are retained; test duplicate rejection and an unavailable video.
3. Confirm the guest cannot control playback or import a playlist, including by calling API routes manually.
4. Enable the official player on both devices, play a normal finite video, pause/seek/skip, and measure drift with real networks. Test iOS/Android user-gesture restrictions.
5. Disconnect and reconnect the guest. Verify current queue and playback recover, and presence reflects connection state.
6. Test public/unlisted/private playlist imports, search quota failures, host closure, expiration, and corrupted session cookies.
7. Check keyboard-only navigation, screen readers, 360px/768px/desktop layouts, no horizontal scrolling, reduced motion, and consent/ad behavior.

## Before serving millions

This is a functional initial implementation, **not a demonstrated million-user production service**. Vercel handles HTTP, Ably handles persistent connections, and Redis stores ephemeral room state. Capacity depends on purchased provider limits and load testing. Per-room membership and queue caps limit fanout; every room mutation currently broadcasts a full bounded snapshot. A 30-second recovery poll is deliberately simple but adds substantial Redis/HTTP traffic at large concurrency.

Before large public launch: provision provider capacity and multi-region strategy; benchmark connection fanout, Redis CAS contention, API p95 latency, clock drift, and operating cost; use versioned deltas and adaptive recovery; add observability and alerting; add bot protection and account/IP limits that do not unfairly block shared networks; request adequate YouTube quota; implement host transfer/recovery and member removal if required; add reporting/support, data deletion procedures, and operator-reviewed legal pages. Member slots represent joined identities rather than only currently connected users; abandoned identities occupy slots until the room ends. Logging out/clearing the cookie loses host ownership. No handover or recovery is implemented.

The Vercel deployment assumes its trusted edge overwrites `x-forwarded-for`; configure a trusted-proxy policy before hosting elsewhere. Infrastructure errors are redacted from client responses. No credentials should be checked into source control.

Policy monitoring should be a human-reviewed operational process, not code that silently rewrites itself. Review provider terms at least fortnightly and before launches. No scheduled automation was created, and there is no ad-blocker update task.
