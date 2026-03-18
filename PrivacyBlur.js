/**
 * PrivacyBlurManager
 * Handles Face Detection, Selfie Segmentation (Background Blur), and Hand Tracking.
 * Custom built Web Audio API interception for AI voice changing, PIP WebRTC forwarding,
 * and deepfake image replacement.
 */
class PrivacyBlurManager {
    constructor(canvasElement, options = {}) {
        this.canvasElement = canvasElement;
        // CRITICAL BUG FIX: Removed { alpha: false }. Background Segmentation relies on globalCompositeOperation 
        // which completely fails if the canvas context does not support transparent alpha channels.
        this.canvasCtx = canvasElement.getContext('2d');
        
        this.videoElement = options.videoElement || document.createElement('video');
        if (!options.videoElement) {
            this.videoElement.autoplay = true;
            this.videoElement.playsInline = true;
            this.videoElement.muted = true;
            this.videoElement.style.display = 'none';
            document.body.appendChild(this.videoElement);
        }

        this.offscreenCanvas = document.createElement('canvas');
        this.offscreenCtx = this.offscreenCanvas.getContext('2d');

        // Feature: Custom Deepfake image memory
        this.customImage = new Image();
        this.customImageLoaded = false;
        this.customImage.onload = () => { this.customImageLoaded = true; };

        // Stream and Recorder vars
        this.rawStream = null;
        this.audioTrack = null;
        this.virtualStream = null; 
        this.mediaRecorder = null;
        this.recordedChunks = [];

        this.settings = {
            blurType: options.blurType || 'gaussian',
            intensity: options.intensity || 20,
            privacyMode: options.privacyMode !== undefined ? options.privacyMode : true,
            backgroundMode: options.backgroundMode || 'none', 
            voiceMode: options.voiceMode || 'none',
            handCensor: options.handCensor || false,
            showDebug: options.showDebug || false,
            onFpsUpdate: options.onFpsUpdate || (() => {}),
            onDetections: options.onDetections || (() => {}),
            onRecordingStateChange: options.onRecordingStateChange || (() => {})
        };

        this.isRunning = false;
        this.detectedFaces = [];
        this.detectedHands = [];
        this.segmentationMask = null;
        
        this.lastVideoTime = -1;
        this.frameCount = 0;
        this.lastFpsTime = performance.now();
        
        this.faceDetection = null;
        this.selfieSegmentation = null;
        this.handsDetection = null;
        
        this.resizeCanvas = this.resizeCanvas.bind(this);
        window.addEventListener('resize', this.resizeCanvas);
        this.resizeCanvas();
    }

    resizeCanvas() {
        this.canvasElement.width = window.innerWidth;
        this.canvasElement.height = window.innerHeight;
    }

    updateSettings(newSettings) {
        this.settings = { ...this.settings, ...newSettings };
        if (newSettings.voiceMode !== undefined) this.setVoiceMode(newSettings.voiceMode);
    }

    setCustomImageMask(dataUrl) {
        this.customImageLoaded = false;
        this.customImage.src = dataUrl;
    }

    async start() {
        if (this.isRunning) return;
        await this.setupMediaDevices();
        this.setupAudioProcessing();
        await this.setupAIModels();
        
        this.isRunning = true;
        this.videoElement.play();
        
        // Generate a 30 FPS virtual stream from the canvas
        this.virtualStream = this.canvasElement.captureStream(30);
        // Inject securely intercepted/modified microphone audio
        if (this.processedAudioTrack) {
            this.virtualStream.addTrack(this.processedAudioTrack);
        } else if (this.audioTrack) {
            this.virtualStream.addTrack(this.audioTrack);
        }

        this.detectionLoop();
        this.renderLoop();
    }

    stop() {
        this.isRunning = false;
        if (this.videoElement.srcObject) {
            this.videoElement.srcObject.getTracks().forEach(track => track.stop());
        }
        if (this.virtualStream) {
            this.virtualStream.getTracks().forEach(track => track.stop());
        }
        if (this.audioCtx) {
            this.audioCtx.close();
        }
        this.canvasCtx.clearRect(0, 0, this.canvasElement.width, this.canvasElement.height);
    }

    async setupMediaDevices() {
        try {
            this.rawStream = await navigator.mediaDevices.getUserMedia({
                video: { width: { ideal: 854 }, height: { ideal: 480 }, frameRate: { ideal: 60 } },
                audio: true
            });
            this.videoElement.srcObject = this.rawStream;
            
            const audioTracks = this.rawStream.getAudioTracks();
            if (audioTracks.length > 0) {
                this.audioTrack = audioTracks[0];
            }
            
            return new Promise((resolve) => {
                this.videoElement.onloadedmetadata = () => resolve();
            });
        } catch (error) {
            console.error('Media devices initialization failed', error);
            throw error;
        }
    }

    async switchCamera(deviceId) {
        try {
            // Request just a new video track for the specific device
            const newStream = await navigator.mediaDevices.getUserMedia({
                video: { width: { ideal: 854 }, height: { ideal: 480 }, frameRate: { ideal: 60 }, deviceId: { exact: deviceId } }
            });
            
            // Remove and destroy old video track
            const oldVideoTrack = this.rawStream.getVideoTracks()[0];
            if (oldVideoTrack) {
                this.rawStream.removeTrack(oldVideoTrack);
                oldVideoTrack.stop();
            }
            
            // Add new video track to existing core stream (preserves mic/audio nodes perfectly!)
            const newVideoTrack = newStream.getVideoTracks()[0];
            this.rawStream.addTrack(newVideoTrack);
            
            // Re-bind to the hidden video element
            this.videoElement.srcObject = this.rawStream;
            return new Promise((resolve) => {
                this.videoElement.onloadedmetadata = () => {
                    this.videoElement.play();
                    resolve();
                };
            });
        } catch (error) {
            console.error('Camera switch failed:', error);
            throw error;
        }
    }

    // Advanced Local AI Voice Masking Engine (10 Voice Modulators)
    setupAudioProcessing() {
        if (!this.audioTrack) return;
        
        this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        this.micSource = this.audioCtx.createMediaStreamSource(this.rawStream);
        this.audioDest = this.audioCtx.createMediaStreamDestination();
        
        this.masterGain = this.audioCtx.createGain();
        this.masterGain.connect(this.audioDest);
        
        // Dictionary to store individual signal routers
        this.voiceGains = {};
        const registerVoice = (name, node) => {
            const gain = this.audioCtx.createGain();
            node.connect(gain);
            gain.connect(this.masterGain);
            gain.gain.value = 0; // Default off
            this.voiceGains[name] = gain;
        };

        // 1. Normal Mode
        registerVoice('none', this.micSource);

        // 2. Robot Mode (Ring Modulation)
        const robotNode = this.audioCtx.createGain();
        const robotOsc = this.audioCtx.createOscillator();
        robotOsc.type = 'sawtooth'; robotOsc.frequency.value = 50; robotOsc.start();
        this.micSource.connect(robotNode);
        robotOsc.connect(robotNode.gain);
        registerVoice('robot', robotNode);

        // 3. Anonymous Deep (Distortion + Lowpass)
        const anoFilter = this.audioCtx.createBiquadFilter();
        anoFilter.type = 'lowpass'; anoFilter.frequency.value = 350;
        const anoDist = this.audioCtx.createWaveShaper();
        anoDist.curve = this.makeDistortionCurve(100);
        this.micSource.connect(anoFilter);
        anoFilter.connect(anoDist);
        registerVoice('anonymous', anoDist);

        // 4. Radio / Megaphone (Bandpass + Clipping)
        const radioFilter1 = this.audioCtx.createBiquadFilter();
        radioFilter1.type = 'highpass'; radioFilter1.frequency.value = 400;
        const radioFilter2 = this.audioCtx.createBiquadFilter();
        radioFilter2.type = 'lowpass'; radioFilter2.frequency.value = 2500;
        const radioDist = this.audioCtx.createWaveShaper();
        radioDist.curve = this.makeDistortionCurve(50);
        this.micSource.connect(radioFilter1);
        radioFilter1.connect(radioFilter2);
        radioFilter2.connect(radioDist);
        registerVoice('radio', radioDist);

        // 5. Echo Chamber (Dual Delay Lines)
        const echoGain = this.audioCtx.createGain();
        const delay1 = this.audioCtx.createDelay(); delay1.delayTime.value = 0.3;
        const delay2 = this.audioCtx.createDelay(); delay2.delayTime.value = 0.6;
        this.micSource.connect(echoGain);
        this.micSource.connect(delay1); delay1.connect(echoGain);
        delay1.connect(delay2); delay2.connect(echoGain);
        registerVoice('echo', echoGain);

        // 6. Alien (Fast Sine Ring Modulator)
        const alienNode = this.audioCtx.createGain();
        const alienOsc = this.audioCtx.createOscillator();
        alienOsc.type = 'sine'; alienOsc.frequency.value = 800; alienOsc.start();
        this.micSource.connect(alienNode);
        alienOsc.connect(alienNode.gain);
        registerVoice('alien', alienNode);

        // 7. Chopper (Tremolo via Square Wave)
        const chopperNode = this.audioCtx.createGain();
        const chopperOsc = this.audioCtx.createOscillator();
        chopperOsc.type = 'square'; chopperOsc.frequency.value = 15; chopperOsc.start();
        this.micSource.connect(chopperNode);
        chopperOsc.connect(chopperNode.gain);
        registerVoice('chopper', chopperNode);

        // 8. Underwater (Lowpass Sweep Filter)
        const waterFilter = this.audioCtx.createBiquadFilter();
        waterFilter.type = 'lowpass'; waterFilter.frequency.value = 400;
        const waterOsc = this.audioCtx.createOscillator();
        waterOsc.type = 'sine'; waterOsc.frequency.value = 2; waterOsc.start();
        const waterOscGain = this.audioCtx.createGain(); waterOscGain.gain.value = 300;
        waterOsc.connect(waterOscGain);
        waterOscGain.connect(waterFilter.frequency);
        this.micSource.connect(waterFilter);
        registerVoice('underwater', waterFilter);

        // 9. Demon (Detuned Delays + Lowpass + Chorus)
        const demonGain = this.audioCtx.createGain();
        const dFilt = this.audioCtx.createBiquadFilter(); dFilt.type = 'lowpass'; dFilt.frequency.value = 300;
        const dDelay1 = this.audioCtx.createDelay(); dDelay1.delayTime.value = 0.05;
        const dDelay2 = this.audioCtx.createDelay(); dDelay2.delayTime.value = 0.02;
        this.micSource.connect(dFilt);
        dFilt.connect(demonGain);
        dFilt.connect(dDelay1); dDelay1.connect(demonGain);
        dFilt.connect(dDelay2); dDelay2.connect(demonGain);
        registerVoice('demon', demonGain);

        // 10. Vintage Telephone (Strict Bandpass)
        const telFilt = this.audioCtx.createBiquadFilter(); 
        telFilt.type = 'bandpass'; telFilt.frequency.value = 1000; telFilt.Q.value = 2.5;
        this.micSource.connect(telFilt);
        registerVoice('telephone', telFilt);

        // Feed to master output track
        this.processedAudioTrack = this.audioDest.stream.getAudioTracks()[0];
        this.setVoiceMode(this.settings.voiceMode);
    }

    makeDistortionCurve(amount) {
        let k = amount;
        let n_samples = 44100;
        let curve = new Float32Array(n_samples);
        let deg = Math.PI / 180;
        for (let i = 0; i < n_samples; ++i) {
            let x = i * 2 / n_samples - 1;
            curve[i] = ( 3 + k ) * x * 20 * deg / ( Math.PI + k * Math.abs(x) );
        }
        return curve;
    }

    setVoiceMode(mode) {
        if (!this.audioCtx || !this.voiceGains) return;
        Object.keys(this.voiceGains).forEach(k => {
            this.voiceGains[k].gain.value = (k === mode) ? 1 : 0;
        });
    }
    
    setMicMuted(isMuted) {
        if (this.audioTrack) {
            this.audioTrack.enabled = !isMuted;
        }
    }

    async setupAIModels() {
        this.faceDetection = new FaceDetection({locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_detection/${file}`});
        this.faceDetection.setOptions({ model: 'short', minDetectionConfidence: 0.4 });
        this.faceDetection.onResults((results) => { if (results.detections) this.detectedFaces = results.detections; });

        this.selfieSegmentation = new SelfieSegmentation({locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation/${file}`});
        this.selfieSegmentation.setOptions({ modelSelection: 1 });
        this.selfieSegmentation.onResults((results) => { this.segmentationMask = results.segmentationMask; });

        this.handsDetection = new Hands({locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`});
        this.handsDetection.setOptions({ maxNumHands: 2, modelComplexity: 0, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
        this.handsDetection.onResults((results) => {
            if (results.multiHandLandmarks) {
                this.detectedHands = results.multiHandLandmarks.map((landmarks, index) => {
                    return { landmarks, handedness: results.multiHandedness[index] };
                });
            } else {
                this.detectedHands = [];
            }
        });
    }

    async detectionLoop() {
        if (!this.isRunning) return;
        
        if (this.videoElement.readyState >= 2 && this.videoElement.currentTime !== this.lastVideoTime) {
            this.lastVideoTime = this.videoElement.currentTime;
            
            const image = this.videoElement;
            const promises = [];
            
            if (this.settings.privacyMode) {
                promises.push(this.faceDetection.send({image}).catch(()=>{}));
            } else { this.detectedFaces = []; }

            if (this.settings.backgroundMode !== 'none') {
                promises.push(this.selfieSegmentation.send({image}).catch(()=>{}));
            } else { this.segmentationMask = null; }

            if (this.settings.handCensor) {
                promises.push(this.handsDetection.send({image}).catch(()=>{}));
            } else { this.detectedHands = []; }

            await Promise.all(promises);
            this.settings.onDetections(this.detectedFaces.length, this.detectedHands.length);
        }
        setTimeout(() => this.detectionLoop(), 33);
    }

    toggleRecording() {
        if (!this.mediaRecorder || this.mediaRecorder.state === 'inactive') {
            this.startRecording();
        } else {
            this.stopRecording();
        }
    }

    startRecording() {
        this.recordedChunks = [];
        const options = { mimeType: 'video/webm; codecs=vp9' };
        try {
            this.mediaRecorder = new MediaRecorder(this.virtualStream, options);
        } catch (e) {
            this.mediaRecorder = new MediaRecorder(this.virtualStream);
        }
        
        this.mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) this.recordedChunks.push(e.data); };
        
        this.mediaRecorder.onstop = () => {
            const blob = new Blob(this.recordedChunks, { type: 'video/webm' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = url;
            a.download = `Secure_Record_${Date.now()}.webm`;
            document.body.appendChild(a);
            a.click();
            setTimeout(() => { document.body.removeChild(a); window.URL.revokeObjectURL(url); }, 100);
            this.settings.onRecordingStateChange(false);
        };
        
        this.mediaRecorder.start();
        this.settings.onRecordingStateChange(true);
    }

    stopRecording() {
        if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') this.mediaRecorder.stop();
    }

    takeSnapshot() {
        const url = this.canvasElement.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = url;
        a.download = `Secure_Snapshot_${Date.now()}.png`;
        a.click();
    }

    calculateCoverParams() {
        const vRatio = this.videoElement.videoWidth / this.videoElement.videoHeight;
        const cRatio = this.canvasElement.width / this.canvasElement.height;
        let drawWidth, drawHeight, offsetX, offsetY;
        
        if (vRatio > cRatio) {
            drawHeight = this.canvasElement.height;
            drawWidth = drawHeight * vRatio;
            offsetX = (this.canvasElement.width - drawWidth) / 2;
            offsetY = 0;
        } else {
            drawWidth = this.canvasElement.width;
            drawHeight = drawWidth / vRatio;
            offsetX = 0;
            offsetY = (this.canvasElement.height - drawHeight) / 2;
        }
        return { drawWidth, drawHeight, offsetX, offsetY };
    }

    applyBlurType(ctx, ex, ey, ew, eh, drawWidth, drawHeight, offsetX, offsetY) {
        if (this.settings.blurType === 'image' && this.customImageLoaded) {
            ctx.drawImage(this.customImage, ex, ey, ew, eh); // Perfectly aligns deepfake overlay
        } else if (this.settings.blurType === 'gaussian') {
            ctx.filter = `blur(${this.settings.intensity}px)`;
            ctx.drawImage(this.videoElement, offsetX, offsetY, drawWidth, drawHeight);
        } else if (this.settings.blurType === 'blackout') {
            ctx.fillStyle = '#000000';
            ctx.fillRect(ex, ey, ew, eh);
        } else if (this.settings.blurType === 'invert-blur') {
            ctx.filter = `invert(100%) blur(${Math.max(5, this.settings.intensity - 10)}px)`;
            ctx.drawImage(this.videoElement, offsetX, offsetY, drawWidth, drawHeight);
        } else if (this.settings.blurType === 'pixelate' || this.settings.blurType === 'mosaic') {
            ctx.imageSmoothingEnabled = false;
            const pSize = this.settings.blurType === 'pixelate' ? this.settings.intensity : this.settings.intensity * 1.5;
            const scaleFactor = 1 / Math.max(2, pSize);
            
            const vwScale = this.videoElement.videoWidth / drawWidth;
            const vhScale = this.videoElement.videoHeight / drawHeight;
            
            const sx = (ex - offsetX) * vwScale;
            const sy = (ey - offsetY) * vhScale;
            const sw = ew * vwScale;
            const sh = eh * vhScale;
            const safeSx = Math.max(0, sx);
            const safeSy = Math.max(0, sy);
            const safeSw = Math.min(this.videoElement.videoWidth - safeSx, sw);
            const safeSh = Math.min(this.videoElement.videoHeight - safeSy, sh);
            const safeEw = safeSw / vwScale;
            const safeEh = safeSh / vhScale;
            const safeEx = offsetX + (safeSx / vwScale);
            const safeEy = offsetY + (safeSy / vhScale);
            
            if (safeSw > 0 && safeSh > 0) {
                this.offscreenCanvas.width = Math.max(1, safeEw * scaleFactor);
                this.offscreenCanvas.height = Math.max(1, safeEh * scaleFactor);
                this.offscreenCtx.imageSmoothingEnabled = false;
                this.offscreenCtx.clearRect(0, 0, this.offscreenCanvas.width, this.offscreenCanvas.height);
                this.offscreenCtx.drawImage(this.videoElement, safeSx, safeSy, safeSw, safeSh, 0, 0, this.offscreenCanvas.width, this.offscreenCanvas.height);
                ctx.drawImage(this.offscreenCanvas, 0, 0, this.offscreenCanvas.width, this.offscreenCanvas.height, safeEx, safeEy, safeEw, safeEh);
                
                if (this.settings.blurType === 'mosaic') {
                    ctx.strokeStyle = 'rgba(0,0,0,0.15)';
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    for(let i=0; i<safeEw; i+=pSize) { ctx.moveTo(safeEx+i, safeEy); ctx.lineTo(safeEx+i, safeEy+safeEh); }
                    for(let i=0; i<safeEh; i+=pSize) { ctx.moveTo(safeEx, safeEy+i); ctx.lineTo(safeEx+safeEw, safeEy+i); }
                    ctx.stroke();
                }
            }
        }
    }

    renderLoop() {
        if (!this.isRunning) return;

        const now = performance.now();
        this.frameCount++;
        if (now - this.lastFpsTime >= 1000) {
            this.settings.onFpsUpdate(Math.round((this.frameCount * 1000) / (now - this.lastFpsTime)));
            this.frameCount = 0;
            this.lastFpsTime = now;
        }

        const ctx = this.canvasCtx;
        const video = this.videoElement;

        ctx.save();
        ctx.translate(this.canvasElement.width, 0);
        ctx.scale(-1, 1);
        
        const { drawWidth, drawHeight, offsetX, offsetY } = this.calculateCoverParams();
        
        ctx.clearRect(0, 0, this.canvasElement.width, this.canvasElement.height);

        // --- BACKGROUND PROCESSING  ---
        if (this.settings.backgroundMode !== 'none' && this.segmentationMask) {
            ctx.save();
            ctx.drawImage(this.segmentationMask, offsetX, offsetY, drawWidth, drawHeight);
            
            ctx.globalCompositeOperation = 'source-in';
            ctx.drawImage(video, offsetX, offsetY, drawWidth, drawHeight);
            
            ctx.globalCompositeOperation = 'destination-over';
            if (this.settings.backgroundMode === 'blur') {
                ctx.filter = `blur(${this.settings.intensity}px)`;
                ctx.drawImage(video, offsetX, offsetY, drawWidth, drawHeight);
            } else if (this.settings.backgroundMode === 'black') {
                ctx.fillStyle = '#000000';
                ctx.fillRect(0, 0, this.canvasElement.width, this.canvasElement.height);
            }
            ctx.restore();
        } else {
            ctx.drawImage(video, offsetX, offsetY, drawWidth, drawHeight);
        }

        // --- HANDS CENSORING  ---
        if (this.settings.handCensor && this.detectedHands.length > 0) {
            this.detectedHands.forEach(handConf => {
                const landmarks = handConf.landmarks;
                if (!landmarks || landmarks.length === 0) return;
                
                let xMin = 1, yMin = 1, xMax = 0, yMax = 0;
                landmarks.forEach(lm => {
                    if(lm.x < xMin) xMin = lm.x;
                    if(lm.y < yMin) yMin = lm.y;
                    if(lm.x > xMax) xMax = lm.x;
                    if(lm.y > yMax) yMax = lm.y;
                });

                const bboxW = (xMax - xMin) * drawWidth;
                const bboxH = (yMax - yMin) * drawHeight;
                const bboxX = offsetX + (xMin * drawWidth);
                const bboxY = offsetY + (yMin * drawHeight);
                
                const padding = Math.max(bboxW, bboxH) * 0.2;
                const ex = bboxX - padding;
                const ey = bboxY - padding;
                const ew = bboxW + padding * 2;
                const eh = bboxH + padding * 2;

                ctx.save();
                ctx.beginPath();
                ctx.rect(ex, ey, ew, eh);
                ctx.clip();
                this.applyBlurType(ctx, ex, ey, ew, eh, drawWidth, drawHeight, offsetX, offsetY);
                ctx.restore();
            });
        }

        // --- FACE PROCESSING ---
        if (this.settings.privacyMode && this.detectedFaces.length > 0) {
            this.detectedFaces.forEach(face => {
                const bbox = face.boundingBox;
                let xCenter = bbox.xCenter !== undefined ? bbox.xCenter : bbox.xMin + bbox.width / 2;
                let yCenter = bbox.yCenter !== undefined ? bbox.yCenter : bbox.yMin + bbox.height / 2;

                const bboxW = bbox.width * drawWidth;
                const bboxH = bbox.height * drawHeight;
                const bboxX = offsetX + (xCenter * drawWidth) - (bboxW / 2);
                const bboxY = offsetY + (yCenter * drawHeight) - (bboxH / 2);
                
                const paddingW = bboxW * 0.35;
                const paddingH = bboxH * 0.45;
                const ex = bboxX - paddingW;
                const ey = bboxY - paddingH * 1.3;
                const ew = bboxW + paddingW * 2;
                const eh = bboxH + paddingH * 2.3;
                
                ctx.save();
                
                if (this.settings.blurType !== 'image') {
                    // Normal elliptical clipping mask for pure shaders
                    ctx.beginPath();
                    ctx.ellipse(ex + ew/2, ey + eh/2, ew/2, eh/2, 0, 0, 2 * Math.PI);
                    ctx.clip();
                }

                this.applyBlurType(ctx, ex, ey, ew, eh, drawWidth, drawHeight, offsetX, offsetY);
                ctx.restore();
            });
        }
        
        ctx.restore();
        requestAnimationFrame(() => this.renderLoop());
    }
}
