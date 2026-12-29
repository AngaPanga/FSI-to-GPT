# FSI to GPT — Fast Send Image to GPT

**Quickly send images to ChatGPT.** Capture a frame from a USB webcam or a screenshot of a website with one keyboard shortcut, send it to the current ChatGPT conversation, and optionally hear the answer read aloud.

[Русская документация](README.ru.md) · [Privacy policy](PRIVACY.md) · [Changelog](CHANGELOG.md)

![FSI to GPT icon](bios-camera-extension/icons/icon128.png)

## Features

- **Camera:** capture a full-resolution frame from a connected webcam. Preview and switch the camera on/off in the popup; no additional tab needs to remain open.
- **Website:** capture the visible viewport of a selected website tab, including its current navigation and scroll position. Return to ChatGPT automatically.
- **Accessibility:** automatic read-aloud, keyboard shortcuts, voice notifications, large high-contrast controls and labelled form fields. Designed to help blind and low-vision users work with visual information, including a separate computer's BIOS or inaccessible software.
- English and Russian UI (based on browser language). Browser voices depend on the browser and operating system.
- Free, open source, no extension account or OpenAI API key. A ChatGPT account and internet access are required; service limits still apply.

![Settings demonstrating a simulated camera, source selection and read-aloud controls](docs/settings-demo.png)

*Screenshot from an isolated test with a simulated camera.*

## Install

1. Download the [latest release](https://github.com/AngaPanga/FSI-to-GPT/releases) or choose **Code → Download ZIP** in this repository.
2. Extract the archive.
3. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge.
4. Enable **Developer mode** and select **Load unpacked**. Choose the extracted `bios-camera-extension` folder (the folder containing `manifest.json`).
5. Pin FSI to GPT on the browser toolbar. Refresh the ChatGPT tab after installing or updating.

Chrome or Edge 116+ with the Chromium Offscreen API is required. This is a manually installed extension, not a Chrome Web Store listing. For an update, replace the contents of the existing loaded folder, reload the extension and refresh ChatGPT to retain settings.

## Quick start

### Camera
Choose **Camera** in the popup and turn it on. The first time, allow camera access from the full settings page. You can close that page after enabling the camera; the camera remains on until disabled or the browser/extension is restarted. The ON badge indicates an active camera. Open ChatGPT and press **F8**. Frame resolution depends on your camera; the extension requests up to 3840 × 2160.

### Website
Choose **Website**, enter an HTTP(S) URL and choose **Save URL**. Grant the optional website access when prompted. On the desired site, you can also open the popup and choose **Use current tab** (repeat once if permission was just granted). This binds the actual tab for the current browser session. Navigate or scroll in that tab and return to ChatGPT in the same window. Press **F8**. The extension captures the visible page, not the whole scrolling document. It rejects ambiguous tabs, cross-origin navigations, and manual tab switches during capture. If the tab is closed, reopen or select it again.

| Key (in ChatGPT) | Action |
| --- | --- |
| F8 | Capture and send image |
| F7 | Read the most recent answer |
| F9 | Stop reading |
| Ctrl+Shift+8 | Alternate capture shortcut |
| Ctrl+Shift+7 | Alternate read shortcut |

The extension will not automatically send a pre-existing draft or attachment. Wait for the previous response before sending a new frame.

## Read aloud

Open full settings and choose a speech provider:
- **ChatGPT:** built-in read-aloud (default).
- **Browser / Edge:** available Russian voices in Russian UI; available Russian and English voices in English UI. Online voices depend on the installed browser. Select a voice and test it.
- **Yandex SpeechKit:** Russian voices; requires your own API key.
- **Microsoft Speech:** Russian neural voices; requires your own Speech resource key and region.

Cloud speech providers and ChatGPT may have their own charges or usage limits. The extension itself is free. Online voices receive answer text for synthesis; no camera images are sent to speech providers. Automatic read-aloud and fallback can be changed in settings.

## Privacy and limitations

See [PRIVACY.md](PRIVACY.md) before enabling capture or cloud speech. No developer-operated backend, analytics, or telemetry. Only capture images that you intend to send to ChatGPT. The optional all-sites permission is required for the website capture API; it can be revoked in browser extension settings.

FSI to GPT is independent and not affiliated with OpenAI, Google, Microsoft or Yandex. The ChatGPT website can change and break image attachment or voice controls. Do not rely on AI descriptions as the sole source of truth for safety-critical tasks.

## Development

The unpacked Manifest V3 extension is in `bios-camera-extension/`. The source uses plain JavaScript with no build-time dependencies.

Run the dependency-free mocked tests using Node.js 22+:

```sh
node test-bg.cjs
node test-content.cjs bios-camera-extension/content.js
node test-site.cjs
node test-speech.cjs
```

These cover the background speech engine, chat attachment and reading safeguards, website capture/tab binding, and cloud speech request handling. Mocked tests do not verify live provider availability.

## License

[MIT](LICENSE). Contributions and bug reports are welcome. Never include screenshots of private accounts, API keys, or sensitive conversation content in GitHub issues.
