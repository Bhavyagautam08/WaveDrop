<p align="center">
  <img src="public/icon.svg" width="68" height="68" alt="">
</p>

<h1 align="center">WaveDrop</h1>

<p align="center">
  <strong>Send a photo through sound.</strong><br>
  One device plays a photo through its speaker. Another listens through its microphone and draws the picture row by row.
</p>

<p align="center">
  <a href="https://github.com/Bhavyagautam08/WaveDrop/actions/workflows/check.yml"><img src="https://github.com/Bhavyagautam08/WaveDrop/actions/workflows/check.yml/badge.svg?branch=main" alt="Build and test status"></a>
  <a href="docs/rgb.md"><img src="https://img.shields.io/badge/RGB_v2-96_%C3%97_72-2856E9?style=flat" alt="RGB v2, 96 by 72 pixels"></a>
  <a href="src/audio/session.ts"><img src="https://img.shields.io/badge/audio-Web_Audio_API-6454C7?style=flat" alt="Web Audio API"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/Node.js-24-28784B?style=flat" alt="Tested with Node.js 24"></a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> &nbsp;·&nbsp;
  <a href="#two-device-demo">Two devices</a> &nbsp;·&nbsp;
  <a href="#inside-the-signal">Inside the signal</a> &nbsp;·&nbsp;
  <a href="#decoder-tests">Test results</a> &nbsp;·&nbsp;
  <a href="#accounts-and-history">Accounts</a> &nbsp;·&nbsp;
  <a href="#troubleshooting">Troubleshooting</a>
</p>

<p align="center">
  <a href="docs/studio.png"><img src="docs/studio.png" width="78%" alt="Desktop sender with the Alpine lake sample, a 1:56 timer, Start sending and Download WAV"></a>
  <a href="docs/receiver.png"><img src="docs/receiver.png" width="19.6%" alt="Mobile receiver after importing the sample WAV, showing the reconstructed 96 × 72 picture and Save PNG"></a>
</p>

The desktop sender shows the source image. The mobile view shows what WaveDrop recovered from the exported WAV. Select either screenshot to enlarge it.

**WaveDrop RGB v2** sends a **96 × 72** color image in **1 minute 56 seconds**. Once both browsers have cached the app, you can switch off networking and transfer the picture through sound alone. No account or image upload is required.

## Quick start

Use **Node.js 24** and npm. The WAV demo lets you test the encoder and decoder on one computer without playing sound or using a microphone.

```sh
git clone https://github.com/Bhavyagautam08/WaveDrop.git
cd WaveDrop
npm ci
npm run build
npm start
```

Open **[WaveDrop on localhost](http://127.0.0.1:3000)** and try the bundled [Alpine lake](public/alpine.svg) image.

1. Select **Download WAV** to save the audio signal.
2. Switch to **Receive → Import WAV** and open the file you just saved.
3. When the status reads **Complete**, select **Save PNG** to save the reconstructed picture.

WAV import runs the same decoder as the microphone. It reads the samples directly, so you can see the result without waiting for playback.

> [!TIP]
> Try **Change photo** with a picture that has bold colors and a simple silhouette. WaveDrop fits the entire photo into a 4:3 frame and adds padding where needed. It accepts JPEG, PNG, WebP and AVIF files up to 20 MiB.

## Two-device demo

Open the same **HTTPS** site on a laptop and a phone, or on two phones. Either device can send. Check that both timers show **1:56**, then place the devices close together in a quiet room.

| Step | Receiver | Sender |
| :---: | --- | --- |
| **1** | Select **Receive → Start listening** and allow microphone access. | Choose the sample or select **Change photo**. |
| **2** | Wait until the status reads **Listening**. | Aim the speaker toward the receiver’s microphone. Use moderate volume and select **Start sending**. |
| **3** | Watch the image appear from top to bottom. | Keep the device still and the app in the foreground until playback ends. |
| **4** | Check the picture and select **Save PNG**. | Wait for the receiver to finish before sending another photo. |

<details>
<summary><strong>How do I open WaveDrop on both devices?</strong></summary>

A phone’s `localhost` refers to the phone itself. Choose one of these setups.

- **Static hosting.** Run `npm run build` and serve the contents of `dist/` at the root of an HTTPS site. Photo transfer and local history work without the API.
- **Private network.** Set `HOST` to the computer’s LAN address in `.env`. Set `TLS_CERT` and `TLS_KEY` to the paths of a PEM certificate and private key outside the repository. Both devices must trust the certificate, and it must cover the address you use. Restart the server and open `https://<your-host>:3000` on both devices.

For an offline demo, load the production build on both devices while connected. Let the service worker finish caching, then disconnect and reload to verify that the app opens offline. Keep both screens awake during playback.

</details>

> [!IMPORTANT]
> The tones are audible. Anyone nearby can record them and recover the picture. Choose a photo you are comfortable sharing.

## Inside the signal

WaveDrop uses a [custom analog format](docs/rgb.md) inspired by slow-scan television. The sender reads **6,912 pixels** from left to right, one row at a time. It plays red, green and blue in sequence for each pixel, producing **20,736 color tones** per picture.

```mermaid
flowchart LR
    A["96 × 72 image"] --> B["RGB tones"]
    B --> C["Speaker → Microphone"]
    B --> D["WAV file"]
    C --> E["Decoder"]
    D --> E
    E --> F["PNG"]
```

### What does orange sound like?

For an orange pixel (`#FFA500`), the speaker plays three descending tones for **5.5 ms each**.

| Orange pixel | 🔴 Red | 🟢 Green | 🔵 Blue |
| --- | ---: | ---: | ---: |
| Channel value | 255 | 165 | 0 |
| Frequency | 2,300 Hz | 2,017.65 Hz | 1,500 Hz |

The [encoder](src/audio/protocol.ts) uses `frequency = 1500 + 800 × value / 255`. Even a zero blue value has a tone, so the receiver can distinguish black pixels from silence.

### How the receiver stays in sync

An [AudioWorklet](public/capture.js) collects microphone samples in blocks of 2,048. A [Web Worker](src/audio/receiver.worker.ts) runs the [decoder](src/audio/decoder.ts) while the browser draws each completed row.

1. **Calibrate.** The receiver compares three reference tones to estimate the difference between the sender’s and receiver’s audio clocks. At least two estimates must agree.
2. **Locate each row.** The Goertzel algorithm detects the 1,100 Hz and 2,600 Hz markers. A matched filter locates the transition between them, so a gap in the audio need not shift the rest of the picture.
3. **Recover each color.** The decoder estimates frequency from the phase change within each tone, corrects for clock drift and converts the result to a value from 0 to 255.

The 600 ms opening sequence, 72 rows of 1,604 ms each and 120 ms of trailing silence total **116.208 seconds**. The app displays **1:56**. The current decoder accepts WaveDrop RGB v2 signals only. Earlier v1 recordings and Robot 36 signals use different timing.

## Decoder tests

These measurements use the fixed RGB test pattern and simulated audio in [tests/rgb.test.ts](tests/rgb.test.ts). We measured the absolute difference between each original and recovered color value on a 0–255 scale, then averaged those differences over all 20,736 values.

| Test signal | Measured result |
| --- | --- |
| Clean 16-bit WAV at 44.1 and 48 kHz | All 20,736 channel values matched at both rates |
| Noise, a 3 ms echo and 0.15% slower playback at 44.1 kHz | Mean absolute error of 0.41 |
| Noise, a 3 ms echo and 0.15% faster playback at 48 kHz | Mean absolute error of 0.38 |
| 20 ms of audio removed at the 10-second mark | Only 1 of 72 rows had a channel error greater than 5 |

These results describe simulated signals. Room acoustics, microphone processing and movement can affect a physical transfer. **Complete** on the sender means playback finished. Check the receiver to confirm the picture arrived.

## Accounts and history

WaveDrop keeps up to 50 recent transfer records in the browser, each with a direction, method and timestamp. While you’re signed in and online, the app sends the direction and method to the API. The server adds the account ID and timestamp. **Photos, filenames and audio stay on your devices.** Offline records stay local even after you reconnect.

Open **History → Account** to see recent synced records. **Clear local history** clears only the records on this device.

<details>
<summary><strong>Enable sign-in with MongoDB</strong></summary>

1. If you do not already have a local `.env`, copy [`.env.example`](.env.example) to `.env` in the project root.
2. Set `MONGODB_URI` to your MongoDB connection string and `JWT_SECRET` to a random secret of at least 32 characters. Generate a fresh value locally with this command.

   ```sh
   node -p "require('node:crypto').randomBytes(32).toString('hex')"
   ```

3. Restart the Express server. Open [`/api/status`](http://127.0.0.1:3000/api/status) and confirm it returns `{"accounts":true}`.
4. Select **Sign in → Create an account** in the header. Enter an email and a password of 10–128 characters, then select **Create account**. The header changes to **Account**.

Keep `.env` private. Leave both account settings blank to run locally without MongoDB. The [Express API](server/app.ts) hashes passwords with scrypt and issues a JWT valid for 12 hours. The browser stores the token in the current tab. [MongoDB](server/store.ts) expires transfer records after about 30 days.

</details>

<details>
<summary><strong>Run the app and MongoDB with Docker Compose</strong></summary>

Set `JWT_SECRET` in your local `.env`, then run the following from the project root.

```sh
docker compose up --build
```

[Compose](compose.yaml) supplies the database connection string and stores MongoDB data in a named volume. Open [127.0.0.1:3000](http://127.0.0.1:3000). Stop any other WaveDrop server using port 3000 first.

</details>

<details>
<summary><strong>API rate limits</strong></summary>

The [JavaScript sliding-window limiter](server/slidingWindowRateLimiter.js) keeps a timestamp queue per IP address. An advancing queue head and periodic compaction give amortized **O(1)** processing per request. Each limiter tracks up to 10,000 active keys in one Node process. The counts reset on restart and are local to each process.

The API applies a global limit first, then route-specific limits. Invalid login attempts count toward the login quota. A blocked request receives HTTP `429` and a `Retry-After` header in seconds.

| Endpoint | Requests | Rolling window |
| --- | ---: | ---: |
| All API routes combined | 100 | 1 minute |
| `POST /api/register` | 5 | 10 minutes |
| `POST /api/login` | 5 | 1 minute |
| `GET /api/transfers` | 60 | 1 minute |
| `POST /api/transfers` | 20 | 1 minute |

</details>

## Troubleshooting

| Symptom | What to try |
| --- | --- |
| The microphone prompt never appears | Use HTTPS on a phone or localhost on the computer running WaveDrop. Check the browser’s microphone permission. |
| The receiver stays on **Listening** | Check that both timers show **1:56**, start the receiver first and replay the signal from the beginning. |
| Colors shift or rows break up | Try the WAV demo with the same image. If it looks clean, move the devices closer, lower the volume and reduce room echoes. |
| The devices show different timers | Close all WaveDrop tabs and reopen the same deployment online. Regenerate WAV files made with a different version. |
| WAV import fails | Try a fresh WaveDrop v2 export. For recordings, use 16-bit PCM, mono or stereo, 16–96 kHz, up to 48 MiB and 147 seconds. |
| Accounts remain disabled after editing `.env` | Restart the backend process serving port 3000. Check [`/api/status`](http://127.0.0.1:3000/api/status). Restarting Vite alone leaves the old backend running. |

## Development

The [React interface](src/App.tsx) uses TypeScript, Tailwind CSS and Vite. [Express](server/app.ts) serves the production build and the optional account API. The Vite proxy expects HTTP on `127.0.0.1:3000`. Leave `TLS_CERT` and `TLS_KEY` unset for that setup and for the browser tests.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite interface with hot reload. |
| `npm run api` | Run Express in watch mode in a second terminal. Vite forwards `/api` to port 3000. |
| `npm test` | Run signal, authentication and rate-limit tests. |
| `npm run build` | Type-check the project, bundle the app and generate the offline cache. |
| `npm start` | Serve the production build. |

### Verify a transfer

```sh
npm run build
npx playwright install chromium
npm run test:browser
```

The [browser tests](tests/browser.pw.ts) run muted. They export the sample, reconstruct a PNG, check sign-in and history with an [in-memory account store](tests/accounts.ts), and exercise the offline microphone path with simulated audio in real time. Allow a little over two minutes for the full suite. [GitHub Actions](.github/workflows/check.yml) runs the automated checks on pushes and pull requests.

For a real-world comparison, send the same image through the WAV demo and between two devices. Compare the two **96 × 72 outputs** to separate detail lost during resizing from errors introduced by the room, speaker or microphone.
