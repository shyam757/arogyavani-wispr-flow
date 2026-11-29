export const WISPR_TARGET_SAMPLE_RATE = 16000;

export interface EncodedWav16kResult {
  wavBase64: string;
  wavBlob: Blob;
  durationSeconds: number;
  sampleRate: number;
  byteLength: number;
}

export interface WisprWavRecorderController {
  stop: () => Promise<EncodedWav16kResult>;
  cancel: () => void;
  isRecording: () => boolean;
}

export interface WisprWavRecorderOptions {
  onAudioLevel?: (rmsLevel: number) => void;
}

/**
 * Downmixes a multi-channel Web Audio `AudioBuffer` to a single mono Float32Array.
 */
export function mixAudioBufferToMono(audioBuffer: AudioBuffer): Float32Array {
  const numChannels = audioBuffer.numberOfChannels;
  const length = audioBuffer.length;

  if (numChannels === 1) {
    return new Float32Array(audioBuffer.getChannelData(0));
  }

  const mono = new Float32Array(length);
  for (let ch = 0; ch < numChannels; ch++) {
    const channelData = audioBuffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mono[i] += channelData[i] / numChannels;
    }
  }
  return mono;
}

/**
 * Synchronous anti-aliased linear/box resampler fallback to 16,000 Hz mono PCM.
 */
export function resampleFloat32MonoSync(
  samples: Float32Array,
  sourceSampleRate: number,
  targetSampleRate: number = WISPR_TARGET_SAMPLE_RATE,
): Float32Array {
  if (sourceSampleRate === targetSampleRate || samples.length === 0) {
    return samples;
  }

  const ratio = sourceSampleRate / targetSampleRate;
  const outputLength = Math.max(1, Math.round(samples.length / ratio));
  const result = new Float32Array(outputLength);

  if (ratio > 1) {
    // Downsampling with box-averaging filter to prevent high-frequency aliasing
    for (let i = 0; i < outputLength; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(samples.length, Math.ceil((i + 1) * ratio));
      let sum = 0;
      let count = 0;
      for (let j = start; j < end; j++) {
        sum += samples[j];
        count += 1;
      }
      result[i] = count > 0 ? sum / count : 0;
    }
    return result;
  }

  // Upsampling via linear interpolation
  for (let i = 0; i < outputLength; i++) {
    const pos = i * ratio;
    const index = Math.floor(pos);
    const frac = pos - index;
    const s0 = samples[index] ?? 0;
    const s1 = samples[Math.min(samples.length - 1, index + 1)] ?? s0;
    result[i] = s0 + frac * (s1 - s0);
  }
  return result;
}

/**
 * Resamples an `AudioBuffer` to 16,000 Hz mono using Web Audio's `OfflineAudioContext`
 * when available, falling back to `resampleFloat32MonoSync`.
 */
export async function resampleAudioBufferTo16kMono(
  audioBuffer: AudioBuffer,
): Promise<Float32Array> {
  if (
    audioBuffer.sampleRate === WISPR_TARGET_SAMPLE_RATE &&
    audioBuffer.numberOfChannels === 1
  ) {
    return new Float32Array(audioBuffer.getChannelData(0));
  }

  if (typeof OfflineAudioContext !== "undefined") {
    try {
      const targetLength = Math.max(
        1,
        Math.ceil(audioBuffer.duration * WISPR_TARGET_SAMPLE_RATE),
      );
      const offlineCtx = new OfflineAudioContext(
        1,
        targetLength,
        WISPR_TARGET_SAMPLE_RATE,
      );
      const source = offlineCtx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(offlineCtx.destination);
      source.start(0);
      const rendered = await offlineCtx.startRendering();
      return new Float32Array(rendered.getChannelData(0));
    } catch {
      // Fallback to deterministic JS resampler below
    }
  }

  const mono = mixAudioBufferToMono(audioBuffer);
  return resampleFloat32MonoSync(
    mono,
    audioBuffer.sampleRate,
    WISPR_TARGET_SAMPLE_RATE,
  );
}

/**
 * Encodes 16,000 Hz mono Float32 PCM samples (`[-1, 1]`) into a standard
 * 44-byte RIFF header + 16-bit signed little-endian PCM WAV `ArrayBuffer`.
 */
export function encodePcm16MonoWav(
  monoSamples: Float32Array,
  sampleRate: number = WISPR_TARGET_SAMPLE_RATE,
): ArrayBuffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataByteLength = monoSamples.length * bytesPerSample;

  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  // RIFF chunk descriptor
  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, "WAVE");

  // fmt sub-chunk (16-bit PCM mono @ 16,000 Hz)
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // Subchunk1Size (16 for PCM)
  view.setUint16(20, 1, true); // AudioFormat (1 = Linear PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  // data sub-chunk
  writeAscii(36, "data");
  view.setUint32(40, dataByteLength, true);

  let byteOffset = 44;
  for (let i = 0; i < monoSamples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, monoSamples[i]));
    const int16 =
      clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(byteOffset, int16, true);
    byteOffset += 2;
  }

  return buffer;
}

/**
 * Converts an `ArrayBuffer` into a raw Base64 string (without `data:` prefix)
 * using chunked processing so long recordings never exceed stack limits.
 */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const chunks: string[] = [];

  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    chunks.push(String.fromCharCode(...slice));
  }

  const binary = chunks.join("");
  if (typeof btoa === "function") {
    return btoa(binary);
  }
  return Buffer.from(buffer).toString("base64");
}

/**
 * Resamples arbitrary Float32 mono audio to 16,000 Hz 16-bit WAV and returns Base64 + metadata.
 */
export function encodeFloat32SamplesToWav16kBase64(
  samples: Float32Array,
  sourceSampleRate: number,
): EncodedWav16kResult {
  const resampled16k = resampleFloat32MonoSync(
    samples,
    sourceSampleRate,
    WISPR_TARGET_SAMPLE_RATE,
  );
  const wavBuffer = encodePcm16MonoWav(resampled16k, WISPR_TARGET_SAMPLE_RATE);
  const wavBase64 = arrayBufferToBase64(wavBuffer);
  const wavBlob = new Blob([wavBuffer], { type: "audio/wav" });

  return {
    wavBase64,
    wavBlob,
    durationSeconds: Number(
      (resampled16k.length / WISPR_TARGET_SAMPLE_RATE).toFixed(2),
    ),
    sampleRate: WISPR_TARGET_SAMPLE_RATE,
    byteLength: wavBuffer.byteLength,
  };
}

/**
 * Starts capturing live microphone audio via `MediaStream` + `AudioContext`,
 * monitors live RMS audio level, and upon `.stop()` resamples the captured PCM
 * down to 16,000 Hz mono 16-bit Base64 WAV for Wispr Flow's REST API.
 */
export async function startWisprWavRecorder(
  options: WisprWavRecorderOptions = {},
): Promise<WisprWavRecorderController> {
  if (
    typeof window === "undefined" ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    throw new Error("Microphone recording is not supported in this browser.");
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  const AudioContextCtor =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;

  if (!AudioContextCtor) {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error("Web Audio API AudioContext is unavailable.");
  }

  const audioCtx = new AudioContextCtor();
  if (audioCtx.state === "suspended") {
    await audioCtx.resume();
  }

  const sourceNode = audioCtx.createMediaStreamSource(stream);
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 512;
  sourceNode.connect(analyser);

  const timeDomainData = new Float32Array(analyser.fftSize);
  let active = true;
  let rafId: number | null = null;

  const pollLevel = () => {
    if (!active) return;
    if (options.onAudioLevel) {
      analyser.getFloatTimeDomainData(timeDomainData);
      let sumSquares = 0;
      for (let i = 0; i < timeDomainData.length; i++) {
        sumSquares += timeDomainData[i] * timeDomainData[i];
      }
      const rms = Math.min(
        1,
        Math.sqrt(sumSquares / timeDomainData.length) * 3.5,
      );
      options.onAudioLevel(rms);
    }
    rafId = window.requestAnimationFrame(pollLevel);
  };
  pollLevel();

  const preferredMime =
    typeof MediaRecorder !== "undefined" &&
    MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
      ? "audio/webm;codecs=opus"
      : undefined;

  const mediaRecorder = preferredMime
    ? new MediaRecorder(stream, { mimeType: preferredMime })
    : new MediaRecorder(stream);

  const chunks: BlobPart[] = [];
  mediaRecorder.ondataavailable = (event: BlobEvent) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  mediaRecorder.start(200);

  const cleanupResources = async () => {
    active = false;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    sourceNode.disconnect();
    stream.getTracks().forEach((track) => track.stop());
    if (audioCtx.state !== "closed") {
      try {
        await audioCtx.close();
      } catch {
        // Ignore close errors
      }
    }
  };

  return {
    isRecording: () => active,
    cancel: () => {
      if (!active) return;
      if (mediaRecorder.state !== "inactive") {
        try {
          mediaRecorder.stop();
        } catch {
          // Ignore stop errors on cancel
        }
      }
      void cleanupResources();
    },
    stop: async (): Promise<EncodedWav16kResult> => {
      if (!active) {
        throw new Error("Recorder has already been stopped.");
      }

      const recordedBlob = await new Promise<Blob>((resolve, reject) => {
        mediaRecorder.onerror = () =>
          reject(new Error("Microphone MediaRecorder encountered an error."));
        mediaRecorder.onstop = () => {
          resolve(
            new Blob(chunks, {
              type: mediaRecorder.mimeType || "audio/webm",
            }),
          );
        };
        if (mediaRecorder.state !== "inactive") {
          mediaRecorder.stop();
        } else {
          resolve(
            new Blob(chunks, {
              type: mediaRecorder.mimeType || "audio/webm",
            }),
          );
        }
      });

      const rawArrayBuffer = await recordedBlob.arrayBuffer();
      const decodedBuffer = await audioCtx.decodeAudioData(
        rawArrayBuffer.slice(0),
      );
      const mono16k = await resampleAudioBufferTo16kMono(decodedBuffer);
      await cleanupResources();

      const wavBuffer = encodePcm16MonoWav(mono16k, WISPR_TARGET_SAMPLE_RATE);
      const wavBase64 = arrayBufferToBase64(wavBuffer);

      return {
        wavBase64,
        wavBlob: new Blob([wavBuffer], { type: "audio/wav" }),
        durationSeconds: Number(
          (mono16k.length / WISPR_TARGET_SAMPLE_RATE).toFixed(2),
        ),
        sampleRate: WISPR_TARGET_SAMPLE_RATE,
        byteLength: wavBuffer.byteLength,
      };
    },
  };
}
