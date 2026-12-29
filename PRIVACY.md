# Privacy policy — FSI to GPT

Effective: December 29, 2026  
Maintainer: AngaPanga (GitHub)

[Русская версия](PRIVACY.ru.md)

FSI to GPT is a free, independent browser extension designed to make it quick to send images to ChatGPT and optionally hear responses. It has no developer-operated server, analytics, advertising, or telemetry.

## Data and destinations

- **Camera:** with your permission the extension starts a camera stream without microphone access. Live preview is generated inside the browser. The camera remains active until you turn it off, select website mode, or the browser/extension closes. A frame is sent to ChatGPT only when you request capture (F8 or the alternative command).
- **Website:** after you grant optional all-sites access, the extension uses the selected website tab and its current URL to capture the visible viewport when you request it. It briefly activates that tab and returns to ChatGPT. It does not crawl the site, continuously record, or read the DOM of third-party sites. Site URLs and images may contain personal or confidential information.
- **ChatGPT:** the content script on chatgpt.com sends the requested image using the website's composer and reads the relevant answer text for read-aloud. The extension uses your existing ChatGPT session and does not request account credentials. ChatGPT processes the submitted material under its own policies: https://openai.com/policies/privacy-policy/
- **Speech:** ChatGPT's built-in reading is the default. If a browser online voice, Yandex SpeechKit or Microsoft Speech is selected, answer text and voice notifications may be sent to that provider for synthesis. The extension does not send image files to speech providers. Yandex and Microsoft requests use the user's own API key, sent only to the respective fixed HTTPS speech API endpoint. Provider terms and costs apply. See https://yandex.com/legal/confidential/ and https://privacy.microsoft.com/privacystatement and the browser/voice provider's privacy policy.
- **Settings:** chosen source, saved site URL, camera device ID, voice, speed and optional API keys are stored in the browser's local extension storage. Access is restricted to trusted extension contexts. API keys are not encrypted by the extension; protect your browser profile. The selected tab ID and latest speech status are stored in session storage. Temporary captures and generated audio are held in memory; no capture log or permanent image archive is maintained by the extension. Explicitly downloaded or copied frames become local files or clipboard contents.

## Browser permissions

| Permission | Purpose |
| --- | --- |
| offscreen | Keep a user-enabled camera or requested audio available without an open settings tab. |
| storage | Store above settings, temporary tab binding and speech status. |
| clipboardWrite | Copy a camera image on explicit user request. |
| tts | Read responses and notifications using a selected browser voice. |
| chatgpt.com | Integrate with the ChatGPT web composer and read-aloud controls. |
| Yandex / Microsoft speech hosts | Send text to the selected cloud speech provider. |
| Optional all-sites host access | Required by the browser's visible-tab screenshot API in Website mode. It is not requested for Camera mode. |

The extension does not sell personal data or transfer it to a developer backend. It does not access the microphone. Capture and speech are user-facing, disclosed functions.

## Control and deletion

Disable the camera at any time using the popup. Disable automatic reading or switch voice providers in settings. Revoke website/camera permissions in your browser. Remove cloud keys from settings and save, or uninstall the extension to clear its local data. Content submitted to ChatGPT or a speech provider is controlled by that service's own retention and deletion options. Uninstalling this extension does not delete it from those services.

For questions or non-sensitive bug reports, use https://github.com/AngaPanga/FSI-to-GPT/issues. Do not post private data or credentials in a public issue.
