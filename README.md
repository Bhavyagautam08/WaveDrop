<p align="center">
  <img src="public/icon.svg" width="62" height="62" alt="">
</p>

<h1 align="center">WaveDrop</h1>

<p align="center">
  <strong>Play a photo through a speaker. Watch it appear on another screen, one row at a time.</strong>
</p>

<p align="center">
  <a href="https://github.com/Bhavyagautam08/WaveDrop/actions/workflows/check.yml"><img alt="Build and tests" src="https://github.com/Bhavyagautam08/WaveDrop/actions/workflows/check.yml/badge.svg?branch=main"></a>
  <a href="docs/rgb.md"><img alt="WaveDrop RGB v2" src="https://img.shields.io/badge/signal-RGB%20v2-2856e9"></a>
  <a href="package.json"><img alt="Tested with Node.js 24" src="https://img.shields.io/badge/Node.js-24-28784b"></a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#send-between-two-phones">Two phones</a> ·
  <a href="#how-a-pixel-becomes-sound">How it works</a> ·
  <a href="docs/setup.md">Setup and troubleshooting</a> ·
  <a href="docs/rgb.md">Signal specification</a>
</p>

WaveDrop turns a picture into audible tones in your browser. A second device listens through its microphone and reconstructs the picture as a **96 × 72 PNG**. After both devices have cached the app, you can disconnect from the network and still send a photo.

![WaveDrop showing the Alpine lake sample, audio monitor and 1 minute 56 second transfer time](docs/studio.png)

## Quick start

Use **Node.js 24** and npm. The sample photo works without an account, a database or a second device.

```sh
git clone https://github.com/Bhavyagautam08/WaveDrop.git
cd WaveDrop
npm ci
npm run build
npm start
```

Open [127.0.0.1:3000](http://127.0.0.1:3000) and try the WAV demo.

1. Select **Download WAV** to encode the Alpine lake sample.
2. Switch to **Receive**, choose **Import WAV** and open the downloaded file.
3. Watch the image fill in, then select **Save PNG**.

Import reads the samples directly, so you can try the decoder without playing two minutes of sound. To use your own photo, select **Change photo** and choose a JPEG, PNG, WebP or AVIF file up to 20 MiB.

## Send between two phones

Open the same [HTTPS deployment](docs/setup.md#two-device-setup) on both phones. Check that the timer on each reads **1:56**. An older **0:54** build uses an incompatible signal.

| Receiver | Sender |
| --- | --- |
| Select **Receive → Start listening** and allow microphone access. | Choose the sample or select **Change photo**. |
| Wait for **Listening**. The opening tones calibrate the receiver. | Place the speaker near the receiving microphone and press **Start sending** at moderate volume. |
| Keep the app open as the 72 rows arrive. Select **Save PNG** when complete. | Keep the phone still and the screen awake for about 1 minute 56 seconds. |

Use a quiet room. Echoes, movement and microphone processing can shift colors or damage rows. Check the result on the receiving screen, since the sender only knows when playback ends.

> [!NOTE]
> Anyone within earshot can record and decode the tones. Use a photo you are comfortable sharing with people nearby.

## How a pixel becomes sound

Take an orange pixel with RGB values **255, 165, 0**. WaveDrop plays three 5.5 ms tones in sequence. A higher channel value produces a higher frequency.

![Waveform of an orange pixel. Red at 2300 Hz, green at 2017.65 Hz and blue at 1500 Hz, each lasting 5.5 milliseconds.](docs/pixel.svg)

The [encoder](src/audio/protocol.ts) fits the photo into a 96 × 72 frame, adds calibration tones and marks the start of each row. The receiver uses those references to estimate the difference between the two devices’ audio clocks. An [AudioWorklet](public/capture.js) collects samples while a [worker](src/audio/receiver.worker.ts) runs the [decoder](src/audio/decoder.ts) and sends each row to the canvas.

| What travels over audio | WaveDrop RGB v2 |
| --- | --- |
| Picture | 6,912 pixels · 20,736 color tones |
| Color frequencies | 1,500–2,300 Hz |
| Row marker | 1,100 Hz followed by 2,600 Hz |
| Time per pixel | 16.5 ms |
| Full recording | 116.208 seconds including calibration and a silent tail |

The [signal specification](docs/rgb.md) explains timing, phase measurement and recovery after audio gaps. WaveDrop uses a custom analog format inspired by slow-scan television. It cannot receive Robot 36 or older WaveDrop RGB v1 recordings.

## Accounts and privacy

The browser keeps up to 50 recent transfers locally. Optional sign-in syncs new transfer details through Express and MongoDB. The API stores direction, method, account ID and timestamp. Photos, filenames and audio stay on the devices.

See [account setup](docs/setup.md#accounts-and-history) for MongoDB, JWT configuration, Docker Compose and rate limits. If you just changed `.env`, **restart the backend** before using **Check again**.

## Development

The app uses React, TypeScript, Tailwind CSS and Vite. Run `npm run dev` for the interface. For account features, start `npm run api` in another terminal. The production build includes the offline service worker.

```sh
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

[GitHub Actions](.github/workflows/check.yml) runs the same checks on pushes and pull requests. The muted browser suite tests the WAV demo, account history and a full offline transfer using a simulated microphone. See [testing and contributing](CONTRIBUTING.md) for physical-device checks and bug reports.
