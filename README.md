# Live virtual try-on with React and iKawn Mirror

Preview two sample garments, start a live camera session and switch garments without reconnecting. You can also upload a product photo.

![Garment changing from a blue shirt to a beige jacket during a live iKawn Mirror try-on](./assets/garment-switch.gif)

*The presenter is AI-generated. Try-on footage was filmed with iKawn, then sharpened for video.*

## Run the example

Use Node.js 22.9 or later.

```sh
git clone https://github.com/ikawn/virtual-try-on-react.git
cd virtual-try-on-react
npm ci
npm test
npm start
```

1. Open [the local example](http://127.0.0.1:4173). You can browse the samples without a key.
2. For live output, create a key in [iKawn Platform](https://platform.ikawn.com/). Add `IKAWN_API_KEY=your_key_here` to a local `.env` in this folder and restart. Never put your key in React, a public environment variable or source control.
3. Pick a garment and press **Start try-on**. Allow camera access. Wait for **First video frame displayed**, then select the other garment. Press **Stop** when finished. Connected time consumes [Platform credits](https://platform.ikawn.com/documentation/usage-billing). The frame check confirms video playback only. Visually check the garment change.

## How it works

[TryOn.jsx](TryOn.jsx) connects the camera and displays the returned video. [controller.mjs](controller.mjs) handles the session lifecycle. [session-route.mjs](session-route.mjs) creates a session from your server. See the [Mirror API quickstart](https://platform.ikawn.com/documentation/quickstart) for the underlying request.

The local server binds to IPv4 loopback and permits up to three new session requests per minute. Do not expose it through a tunnel or deploy it as a shared service. Replace local access and quota checks with your own authenticated session and shared rate limiter before using the adapter in production.

The app fetches sample images from Platform and loads the hosted browser SDK when you start. The camera stream and chosen image are processed by Mirror. Tests mock the camera and service. They use no credits.

[React integration guide](https://ikawn.com/guides/live-virtual-try-on-react/) · [Browser SDK](https://platform.ikawn.com/documentation/browser-sdk) · [Native iOS SDK](https://github.com/ikawn/mirror-ios-sdk)
