document.addEventListener('DOMContentLoaded', async () => {
    // UI Elements
    const canvasElement = document.getElementById('output-canvas');
    const cameraSelect = document.getElementById('camera-select');
    const privacyToggle = document.getElementById('privacy-toggle');
    const blurTypeSelect = document.getElementById('blur-type');
    const bgTypeSelect = document.getElementById('bg-type');
    const voiceTypeSelect = document.getElementById('voice-type');
    const handToggle = document.getElementById('hand-toggle');
    const intensitySlider = document.getElementById('intensity-slider');
    const maskUpload = document.getElementById('mask-upload');
    
    // Feature Buttons
    const btnSnapshot = document.getElementById('btn-snapshot');
    const btnRecord = document.getElementById('btn-record');
    const btnMute = document.getElementById('btn-mute');
    const btnPip = document.getElementById('btn-pip');
    const btnCall = document.getElementById('btn-call');
    
    // Call UI
    const callOverlay = document.getElementById('call-overlay');
    const btnConnect = document.getElementById('btn-connect');
    const btnCloseCall = document.getElementById('btn-close-call-ui');
    const peerIdInput = document.getElementById('peer-id-input');
    const myPeerIdEl = document.getElementById('my-peer-id');
    const remoteVideo = document.getElementById('remote-video');

    // Status UI
    const statusIndicator = document.getElementById('status-indicator');
    const statusText = document.getElementById('status-text');
    const fpsCounter = document.getElementById('fps-counter');
    const faceCounter = document.getElementById('face-counter');
    const overlayRing = document.querySelector('.logo-icon-ring');
    
    const loadingOverlay = document.getElementById('loading-overlay');
    const errorOverlay = document.getElementById('error-overlay');
    
    // Initialize the massive modular class
    const privacyCam = new PrivacyBlurManager(canvasElement, {
        blurType: blurTypeSelect.value,
        intensity: parseInt(intensitySlider.value),
        privacyMode: privacyToggle.checked,
        backgroundMode: bgTypeSelect.value,
        voiceMode: voiceTypeSelect.value,
        handCensor: handToggle.checked,
        onFpsUpdate: (fps) => {
            fpsCounter.innerText = `${fps} FPS`;
            if(fps > 25) fpsCounter.style.color = 'var(--success-color)';
            else if(fps > 15) fpsCounter.style.color = '#ffeb3b';
            else fpsCounter.style.color = 'var(--error-color)';
        },
        onDetections: (faceCount, handCount) => {
            faceCounter.innerText = `${faceCount} face${faceCount !== 1 ? 's' : ''} | ${handCount} hand${handCount !== 1 ? 's' : ''}`;
            if ((faceCount > 0 && privacyCam.settings.privacyMode) || (handCount > 0 && privacyCam.settings.handCensor)) {
                overlayRing.classList.add('pulse');
            } else {
                overlayRing.classList.remove('pulse');
            }
        },
        onRecordingStateChange: (isRecording) => {
            if (isRecording) {
                btnRecord.innerText = '⏹️';
                btnRecord.classList.add('recording-active');
            } else {
                btnRecord.innerText = '⏺️';
                btnRecord.classList.remove('recording-active');
            }
        }
    });

    // Helper: display fatal errors
    function showError(title, message) {
        document.getElementById('error-title').innerText = title;
        document.getElementById('error-message').innerText = message;
        errorOverlay.classList.add('active');
        loadingOverlay.classList.remove('active');
    }

    // Bind Event Listeners
    privacyToggle.addEventListener('change', (e) => privacyCam.updateSettings({ privacyMode: e.target.checked }));
    
    blurTypeSelect.addEventListener('change', (e) => {
        privacyCam.updateSettings({ blurType: e.target.value });
        if (e.target.value === 'image') {
            maskUpload.click();
        }
    });
    
    maskUpload.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (ev) => privacyCam.setCustomImageMask(ev.target.result);
            reader.readAsDataURL(file);
        }
    });

    bgTypeSelect.addEventListener('change', (e) => privacyCam.updateSettings({ backgroundMode: e.target.value }));
    voiceTypeSelect.addEventListener('change', (e) => privacyCam.updateSettings({ voiceMode: e.target.value }));
    handToggle.addEventListener('change', (e) => privacyCam.updateSettings({ handCensor: e.target.checked }));
    intensitySlider.addEventListener('input', (e) => privacyCam.updateSettings({ intensity: parseInt(e.target.value) }));

    // Actions
    btnSnapshot.addEventListener('click', () => privacyCam.takeSnapshot());
    btnRecord.addEventListener('click', () => privacyCam.toggleRecording());
    
    // PiP Mode
    btnPip.addEventListener('click', async () => {
        try {
            if (document.pictureInPictureElement) {
                await document.exitPictureInPicture();
            } else {
                if(!window.pipVideo) {
                    window.pipVideo = document.createElement('video');
                    window.pipVideo.muted = true;
                    window.pipVideo.autoplay = true;
                    window.pipVideo.srcObject = privacyCam.virtualStream;
                    
                    // CRITICAL FIX: Chrome blocks PiP on 'display: none' elements natively. 
                    // Hide it visually but keep it physically loaded inside the DOM tree.
                    window.pipVideo.style.position = 'absolute';
                    window.pipVideo.style.top = '-9999px';
                    window.pipVideo.style.width = '10px';
                    window.pipVideo.style.height = '10px';
                    window.pipVideo.style.opacity = '0';
                    window.pipVideo.style.pointerEvents = 'none';
                    
                    document.body.appendChild(window.pipVideo);
                    
                    // Wait for stream to securely buffer to the fake video element before triggering PiP
                    await new Promise(resolve => {
                        window.pipVideo.onloadedmetadata = () => {
                            window.pipVideo.play();
                            resolve();
                        };
                    });
                }
                await window.pipVideo.requestPictureInPicture();
            }
        } catch (err) {
            console.error("PiP Error:", err);
            showError("Picture-in-Picture Error", "Browser blocked PiP or stream wasn't ready.");
        }
    });

    // Mic Mute Toggle Logic
    let isMicMuted = false;
    function toggleMute() {
        isMicMuted = !isMicMuted;
        privacyCam.setMicMuted(isMicMuted);
        if (isMicMuted) {
            btnMute.innerText = '🔇';
            btnMute.style.background = 'rgba(251, 54, 90, 0.4)';
            btnMute.style.borderColor = 'red';
        } else {
            btnMute.innerText = '🎙️';
            btnMute.style.background = '';
            btnMute.style.borderColor = '';
        }
    }

    btnMute.addEventListener('click', toggleMute);

    // Call / WebRTC Logic
    let peer = null;
    let activeCall = null;
    
    btnCall.addEventListener('click', () => {
        callOverlay.classList.add('active');
        if (!peer) {
            peer = new Peer();
            peer.on('open', (id) => { myPeerIdEl.innerText = id; });
            peer.on('call', (call) => {
                call.answer(privacyCam.virtualStream);
                activeCall = call;
                call.on('stream', (remoteStream) => {
                    remoteVideo.style.display = 'block';
                    remoteVideo.srcObject = remoteStream;
                });
            });
        }
    });

    btnCloseCall.addEventListener('click', () => callOverlay.classList.remove('active'));

    btnConnect.addEventListener('click', () => {
        const remoteId = peerIdInput.value;
        if (remoteId && peer) {
            const call = peer.call(remoteId, privacyCam.virtualStream);
            activeCall = call;
            call.on('stream', (remoteStream) => {
                remoteVideo.style.display = 'block';
                remoteVideo.srcObject = remoteStream;
            });
            callOverlay.classList.remove('active');
        }
    });

    // Keyboard Shortcuts & Boss Key
    let escTimer = null;
    window.addEventListener('keydown', (e) => {
        if (e.repeat) return; 

        if (e.key === 'Escape') {
            if (escTimer) {
                clearTimeout(escTimer);
                escTimer = null;
                // Double tap detected - trigger Boss Key panic
                privacyCam.stop();
                if (activeCall) activeCall.close();
                document.getElementById('app-container').style.display = 'none';
                document.getElementById('boss-key-overlay').style.display = 'flex';
                document.title = "Q3 Projections"; // Change tab title
            } else {
                escTimer = setTimeout(() => { escTimer = null; }, 500);
            }
        } else if (e.code === 'Space') {
            const newState = !privacyCam.settings.privacyMode;
            privacyCam.updateSettings({ privacyMode: newState });
            privacyToggle.checked = newState;
        } else if (e.key === 'm' || e.key === 'M') {
            toggleMute();
        }
    });

    // Camera Switching Logic
    async function populateCameras() {
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const videoDevices = devices.filter(d => d.kind === 'videoinput');
            
            cameraSelect.innerHTML = '';
            if (videoDevices.length === 0) {
                cameraSelect.innerHTML = '<option value="">No Camera Found</option>';
                return;
            }

            videoDevices.forEach((device, index) => {
                const opt = document.createElement('option');
                opt.value = device.deviceId;
                opt.text = device.label || `Camera ${index + 1}`;
                cameraSelect.appendChild(opt);
            });
        } catch (err) {
            console.error("Error enumerating devices:", err);
        }
    }

    cameraSelect.addEventListener('change', async (e) => {
        const deviceId = e.target.value;
        if (deviceId) {
            try {
                await privacyCam.switchCamera(deviceId);
            } catch (err) {
                console.error("Failed to switch camera", err);
            }
        }
    });

    // Core Boot Sequence
    try {
        await privacyCam.start();
        await populateCameras(); // Fetch available external cams AFTER initial permissions load
        loadingOverlay.classList.remove('active');
        statusText.innerText = 'All Systems Protected';
        statusIndicator.classList.add('healthy');
    } catch (err) {
        console.error("Critical Failure:", err);
        loadingOverlay.classList.remove('active');
        statusIndicator.classList.add('error');
        statusText.innerText = 'Initialization Failed';
        showError('Device Access Error', 'Unable to access your webcam/microphone. Check browser permissions.');
    }
});
