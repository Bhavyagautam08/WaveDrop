# WaveDrop

Send a color photo from a speaker to a microphone. Each pixel plays as three consecutive tones, one each for red, green and blue. The receiver paints the picture one row at a time.

![The WaveDrop sender with a sample alpine lake and the audio controls](docs/studio.png)

## Try it locally

Use Node.js 24 and npm. No database or login is needed for a transfer.

```sh
npm ci
npm run build
npm start
```

Open [WaveDrop on localhost](http://127.0.0.1:3000). For an immediate demo, choose **Download WAV**, switch to **Receive**, then **Import WAV**. The decoder reads the audio and **Save PNG** exports the reconstructed photo.

For development, run `npm run dev` for Vite and `npm run api` in another terminal for the optional API. Offline caching is enabled in the production build.

## Between two devices

1. Serve the build at the root of an HTTPS site accessible from both devices. You can host just `dist/` for local-only history, or proxy the Express app for account sync. A phone cannot access your laptop's localhost. A plain HTTP LAN address generally won't have microphone permission.
2. Open the app on both devices. On the receiver choose **Receive → Start listening**. Grant microphone permission and wait for **Listening**.
3. On the sender choose **Change photo** or use the sample. Place its speaker near the receiver's microphone in a quiet room, use moderate volume and press **Start sending**. Keep both screens awake and the app in the foreground.
4. Allow 54 seconds, then save the PNG on the receiver. Switch roles for the reverse direction.

The app caches the interface and audio code after the first successful production load. A useful demonstration is to load both copies, switch off networking, then send the photo. Audio carries the actual picture. Anyone who can hear the tones can also record them.

### Testing on a private network

The server binds to loopback by default. To host directly on a trusted LAN, set `HOST` to the computer's LAN address in `.env` and point `TLS_CERT` and `TLS_KEY` at a PEM certificate and key outside the repository. The certificate must cover the name or IP used in the URL and be trusted by both devices. Restart with `npm start` and visit `https://<your-host>:3000` on each device. The network is only needed to load the app or sync optional metadata.

## How it works

WaveDrop RGB v1 is a custom analog format inspired by slow-scan television. Both ends use the same format. It is incompatible with Robot 36.

- The sender fits the whole picture into **96 × 72** pixels with padding when needed. File metadata and transparency are discarded.
- One byte maps to **1500 + 800 × value / 255 Hz**. A red pixel plays 2300 Hz, 1500 Hz, then 1500 Hz. Each tone lasts 2.5 ms. A separate pair of tones marks each new row.
- An AudioWorklet collects microphone samples. A worker locates the row boundaries, estimates tone frequencies and reconstructs each RGB triple. WAV import goes through the same decoder.
- The 54 seconds include the leader, 72 rows and a brief silent tail. Playback finishing on the sender only confirms that the sound played. The receiver may still have interference, missing rows or shifted colors.

Read the [signal specification](docs/rgb.md), [encoder](src/audio/protocol.ts), [decoder](src/audio/decoder.ts) and [WAV reader/writer](src/audio/wav.ts). The [React UI](src/App.tsx) uses hooks, TypeScript, Tailwind and the Web Audio API.

## Optional MERN backend

Express serves the production UI, with MongoDB and Mongoose for optional accounts and recent transfers. For a local MongoDB instance, copy `.env.example` to `.env`, set `MONGODB_URI` and `JWT_SECRET`, then restart. Generate a fresh secret with the following command and keep it out of Git.

```sh
node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

Alternatively set just `JWT_SECRET` in `.env` and run `docker compose up --build`. Compose supplies the internal database URI and binds the app to the loopback interface.

Sign in through **History** when accounts are enabled. A browser tab holds the session token for up to 12 hours. Signed-in transfers send only direction and method. The API adds a timestamp and account ID. MongoDB expires records after approximately 30 days. The app shows up to 50 recent records, with a separate 50-entry history kept locally. Offline activity stays local. Photos, file names and audio are never sent to the API.

### Rolling rate limits

The [JavaScript middleware](server/slidingWindowRateLimiter.js) keeps a timestamp queue per client IP. It expires old timestamps on each request and returns HTTP 429 with a Retry-After header on overflow. Tests cover the exact cutoff, concurrent arrivals and idle client cleanup. Storage is per Node process and resets on restart. Behind a proxy, configure Express to trust only the specific proxy that sets the client address.

| API | Maximum accepted requests | Rolling window |
| --- | ---: | ---: |
| All API routes combined | 100 | 1 minute |
| POST /api/login | 5 | 1 minute |
| POST /api/register | 5 | 10 minutes |
| GET /api/transfers | 60 | 1 minute |
| POST /api/transfers | 20 | 1 minute |

## Verification

```sh
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

The browser suite runs muted. It exports and imports the sample, checks PNG dimensions and exercises offline microphone decoding in real time with a simulated capture device. The signal tests cover 44.1 and 48 kHz, noise, clock drift and dropped samples. These tests cannot establish real-world speaker-to-microphone quality. For that, repeat the two-device test in both directions and compare against the WAV round trip.
