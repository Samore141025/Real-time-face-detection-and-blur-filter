# PrivacyCam API Reference

The `PrivacyBlurManager` is a highly advanced, self-contained Javascript Class designed to cleanly intercept both Video and Audio hardware, process them through multiple simultaneous MediaPipe Machine Learning models, apply custom WebAudio modifiers, and project a unified, secure `MediaStream` canvas output.

## Installation / Usage in External Projects
To invoke the engine within your own code architecture:

```javascript
const manager = new PrivacyBlurManager(canvasElement, optionsObject);
await manager.start();
```

---

## Configuration `optionsObject`
When instantiating the class, you may pass the following parameters:

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `blurType` | String | `'gaussian'` | Algorithm to obscure faces: `'gaussian'`, `'pixelate'`, `'mosaic'`, `'blackout'`, `'invert-blur'`, or `'image'` |
| `intensity` | Number | `20` | Radius / Block Size for the selected blur effect (Values: `5` to `50`) |
| `privacyMode` | Boolean | `true` | Main toggle switch to activate/deactivate Face Detection |
| `backgroundMode` | String | `'none'` | Selfie Segmentation toggle: `'none'`, `'blur'`, `'black'` |
| `voiceMode` | String | `'none'` | Modulates outbound mic signals: `'none'`, `'robot'`, `'anonymous'` |
| `handCensor` | Boolean | `false` | Tracks and blocks human hand geometry if set to `true` |
| `onFpsUpdate` | Function | `() => {}` | Callback providing realtime loop performance (FPS) |
| `onDetections` | Function | `() => {}` | Callback providing `(faceCount, handCount)` per frame |
| `onRecordingStateChange`| Function | `() => {}` | Callback providing boolean if MediaRecorder is capturing |

---

## Core Methods

### `async start()`
Invokes `getUserMedia` for local hardware, constructs the WebAudio contextual nodes, initializes all AI models, and triggers the `requestAnimationFrame` drawing loops.

### `stop()`
Fatal teardown of the engine. Immediately shuts down A/V track hardware lights, closes Audio nodes, and clears current memory bounds. (Used by the Boss Key panic button).

### `updateSettings(newSettings)`
Accepts an object comprising any keys from the `optionsObject` to dynamically alter the behavior of the Engine in real-time, completely collision-free.
```javascript
manager.updateSettings({ voiceMode: 'anonymous', intensity: 45 });
```

### `setCustomImageMask(dataUrl)`
Required specifically when `blurType: 'image'` is utilized. Supplies the Base64 Data URL (or standard URL) to map as the visual overlay across tracked facial coordinates.

### `setMicMuted(isMuted)`
Accepts a boolean to entirely sever the tracked audio outbound signal path from transferring buffer data.

### `toggleRecording()`
Triggers the integrated `MediaRecorder` daemon. Dynamically spins up WebM VP9 capturing algorithms tracking `virtualStream`, subsequently downloading a file natively upon termination.

### `takeSnapshot()`
Automatically processes a `.toDataURL('image/png')` payload mapping current visual frame contexts securely to the client's local filesystem.

---

## Exposed Properties

### `virtualStream`
**Type:** `MediaStream`
Perhaps the most powerful exposure inside the class. Returns a native 30FPS hardware-accelerated pipeline stream mapped *identically* to what is rendered visually and audibly after AI processing. 

This node is required when mapping secure outputs to 3rd-party `PeerJS`, `WebRTC`, MediaRecorders, or forwarding your encrypted data to external servers.

```javascript
const mySecureFeed = manager.virtualStream; 
peer.call('other-user-id', mySecureFeed);
```
