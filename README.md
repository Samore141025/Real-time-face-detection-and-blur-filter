# PrivacyCam Shield & Secure P2P Engine ✨

<div align="center">
  <img src="./logo.png" width="120" alt="PrivacyCam Logo"/>
  <p>An extreme, production-ready real-time privacy layer for webcams. Automatically obscures faces, hands, backgrounds, and voices purely within your browser, featuring secure P2P WebRTC calls.</p>
</div>

![Demo Thumbnail](./demo_thumbnail.png)

## 🆕 Ultimate Privacy Arsenal (Version 3.0)
This engine has been engineered to be the most comprehensive local privacy tool available. The AI executes **entirely offline** inside your browser.

1. **Selfie Segmentation (Background Blur/Hide)** 🏞️
Perfectly mask your messy room or whiteboard behind you. Choose between a heavy Gaussian Blur or a direct Blackout of the background.
2. **Deepfake / Local Image Masking** 🎭
In the "Filter Type" dropdown, select `🎭 Deepfake / Image` to upload a custom image (e.g., Guy Fawkes mask, a meme, or a celebrity). The AI will track your head rotations and dynamically align your uploaded image over your actual face.
3. **AI Voice Changer / Pitch Shifter** 🤖
Full WebAudio API interception! Disguise your voice in real-time. Choose between **Robot Mod** (Ring modulation via 50Hz Sawtooth Oscillator) or **Low Anonymous** (Deep distortion + lowpass filtering).
4. **Secure P2P Video Call (WebRTC)** 🔗
Click the `🔗` button to generate a unique, cryptographically secure ID. Share it with a friend who has the app, and connect directly! Your streams bypass all 3rd-party servers—true End-to-End P2P video chat containing all your local filters.
5. **Picture-in-Picture (PiP) Mode** 🖼️
Click the `🖼️` button to pop your secure, filtered video out of the browser. It floats constantly on top of your desktop screen, so you can minimize Chrome and still verify your privacy filter is working perfectly.
6. **"Panic Button" / Boss Key Override** 🚨
Someone walked in? **Double-tap the `ESC` key**. The app will immediately slaughter all camera/mic hardware connections, tear down the AI models, and instantly replace the entire screen with a fake "Q3 Financial Projections" spreadsheet to hide your tracks.
7. **Take Snapshots & Record Video** ⏺️
Locally encode high-FPS anonymous `webm` video files or capture `png` snapshots natively to your desktop. No backend required!
8. **Hand Gesture Censoring** ✋
Using MediaPipe Hand tracking, any hands lifting into the frame will automatically be tracked and boxed out with heavy privacy filters.

## 🚀 Quick Start (Local Web Server)
The easiest way to run the application immediately is using Python's built-in HTTP server.

1. Once downloaded, open your terminal (Command Prompt/PowerShell/Terminal).
2. Navigate into the extremely secure project directory:
   ```bash
   cd "Real-time face detection and blur filter (privacy mode for webcams)"
   ```
3. Run the following command to start a local server bound to your secure loopback address:
   ```bash
   python -m http.server 8000 --bind 127.0.0.1
   ```
4. Open your web browser and go to: **[http://127.0.0.1:8000](http://127.0.0.1:8000)**

---

## 💻 How to install as a Chrome Extension (Offline App)
You don't need a Python web server! Run this universally offline forever:
1. Open Google Chrome.
2. Go to `chrome://extensions/` in your address bar.
3. Turn on **Developer mode** in the top right corner.
4. Click **Load unpacked** in the top left.
5. Select this exact project folder on your computer.
6. **Done!** Click the PrivacyCam icon in your toolbar to launch the highly-secure local window.

---

## 🚀 Direct Drop-In For ANY Future Project 

This application was meticulously built utilizing a completely decoupled core class, `PrivacyBlurManager`. You can extract its core engine into any of your own websites.

### 1. Link AI models into your `index.html`
```html
<script src="https://cdn.jsdelivr.net/npm/@mediapipe/face_detection/face_detection.js"></script>
<script src="https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation/selfie_segmentation.js"></script>
<script src="https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js"></script>
<script src="PrivacyBlur.js"></script>
```

### 2. Inject onto any Canvas using JavaScript
```javascript
// Boot up the mighty Multi-AI Manager
const privacyCam = new PrivacyBlurManager(document.getElementById('my-camera-canvas'), {
   blurType: 'image',     // 'gaussian', 'pixelate', 'mosaic', 'blackout', 'invert-blur', 'image'
   intensity: 25,         
   privacyMode: true,     // Blur Faces
   backgroundMode: 'blur',// 'none', 'blur', 'black'
   voiceMode: 'robot',    // 'none', 'robot', 'anonymous'
   handCensor: true       // Blur Hands
});

// If using 'image' deepfake mode:
privacyCam.setCustomImageMask('data:image/png;base64,...');

// Request permissions, initialize audio nodes, and start tracking
privacyCam.start();

// Easily pipeline secure A/V data over WebRTC peers
const safeStreamToSendToSkype = privacyCam.virtualStream;
```

## Hotkeys ⌨️
- **Double-Tap `ESC`**: Trigger Boss Key Panic Mode (Kills AV hardware & changes UI)
- `Spacebar`: Instantly Toggle Face Privacy ON/OFF
- `Press M`: Toggle Microphone Mute Switch
- `+ / =`: Increase Filter Intensity
- `- / _`: Decrease Filter Intensity

## Complete Documentation 📖
See `API.md` for a comprehensive breakdown of methods and settings available within the `PrivacyBlurManager` Javascript API.

## License 📄
This project is open-sourced under the MIT License by [**samore141025**](https://github.com/samore141025). Feel free to fork, build, and integrate this into your SaaS products!
