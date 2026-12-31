/**
 * In-browser AI proctor for remedial tests (phone, second person, face).
 * Uses TF.js COCO-SSD (lazy jsdelivr CDN) + browser FaceDetector API with an offline Canvas CV fallback.
 */
export interface AiProctorStatus {
  engine: 'coco-ssd' | 'face-detector' | 'canvas-cv';
  facePresent: boolean;
  peopleCount: number;
  phoneDetected: boolean;
}

export interface AiProctorOptions {
  video: HTMLVideoElement;
  checkPhone: boolean;
  checkSecondPerson: boolean;
  checkFace: boolean;
  intervalMs?: number;
  onStatus?: (s: AiProctorStatus) => void;
  onFlag: (f: { type: 'phone-detected' | 'second-person' | 'no-face'; detail: string; snapshot?: string }) => void;
}

declare global {
  interface Window {
    cocoSsd?: { load: (c?: unknown) => Promise<{ detect: (v: HTMLVideoElement) => Promise<Array<{ class: string; score: number }>> }> };
    FaceDetector?: new (o?: { fastMode?: boolean; maxDetectedFaces?: number }) => { detect: (v: HTMLVideoElement) => Promise<unknown[]> };
  }
}

let cocoPromise: Promise<any | null> | null = null;

function loadScript(src: string): Promise<boolean> {
  return new Promise((res) => {
    if (document.querySelector(`script[src="${src}"]`)) return res(true);
    const s = Object.assign(document.createElement('script'), { src, async: true, crossOrigin: 'anonymous' });
    s.onload = () => res(true);
    s.onerror = () => res(false);
    document.head.appendChild(s);
  });
}

function loadCoco(): Promise<any | null> {
  if (!cocoPromise) {
    cocoPromise = (async () => {
      try {
        if (!(await loadScript('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js'))) return null;
        if (!(await loadScript('https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js'))) return null;
        return window.cocoSsd ? await window.cocoSsd.load({ base: 'lite_mobilenet_v2' }) : null;
      } catch {
        return null;
      }
    })();
  }
  return cocoPromise;
}

function canvasCheck(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const d = ctx.getImageData(0, 0, w, h).data;
  const cols = 16;
  const colSkin = new Int32Array(cols);
  let skin = 0, upper = 0, glare = 0, lower = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      if (y < h * 0.78) {
        upper++;
        if (r > 55 && g > 35 && b > 20 && r > g && r > b && Math.abs(r - g) > 10 && r - Math.min(g, b) > 15) {
          skin++;
          colSkin[Math.min(cols - 1, Math.floor((x / w) * cols))]++;
        }
      } else {
        lower++;
        if (r > 235 && g > 235 && b > 240) glare++;
      }
    }
  }

  const facePresent = skin / Math.max(1, upper) >= 0.015;
  let clusters = 0, inCluster = false, gap = 0;
  const thresh = Math.max(12, Math.floor((h * 0.78 * (w / cols)) * 0.06));
  for (let c = 0; c < cols; c++) {
    if (colSkin[c] >= thresh) {
      if (!inCluster) { clusters++; inCluster = true; }
      gap = 0;
    } else if (inCluster && ++gap >= 3) {
      inCluster = false;
    }
  }
  const glareRatio = glare / Math.max(1, lower);
  return { facePresent, peopleCount: !facePresent ? 0 : clusters >= 2 ? 2 : 1, phoneDetected: glareRatio > 0.12 && glareRatio < 0.55 };
}

export function captureVideoSnapshot(video: HTMLVideoElement): string | undefined {
  try {
    if (!video.videoWidth || !video.videoHeight) return undefined;
    const c = Object.assign(document.createElement('canvas'), { width: 240, height: 180 });
    const ctx = c.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(video, 0, 0, 240, 180);
    return c.toDataURL('image/jpeg', 0.48);
  } catch {
    return undefined;
  }
}

export function startRemedialAiProctor(opts: AiProctorOptions): () => void {
  let stopped = false, busy = false, noFaceStreak = 0;
  let coco: any = null;
  let faceDet: any = null;
  const cooldown: Record<string, number> = {};

  if (typeof window.FaceDetector === 'function') {
    try { faceDet = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 4 }); } catch {}
  }
  void loadCoco().then((m) => { if (!stopped && m) coco = m; });

  const canvas = Object.assign(document.createElement('canvas'), { width: 160, height: 120 });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const emit = (type: 'phone-detected' | 'second-person' | 'no-face', detail: string) => {
    const now = Date.now();
    if (now - (cooldown[type] || 0) < 10000) return;
    cooldown[type] = now;
    opts.onFlag({ type, detail, snapshot: captureVideoSnapshot(opts.video) });
  };

  const tick = async () => {
    if (stopped || busy || opts.video.readyState < 2 || !opts.video.videoWidth) return;
    busy = true;
    try {
      let engine: AiProctorStatus['engine'] = 'canvas-cv';
      let facePresent = true, peopleCount = 1, phoneDetected = false;

      if (coco) {
        engine = 'coco-ssd';
        const preds: Array<{ class: string; score: number }> = await coco.detect(opts.video);
        peopleCount = preds.filter((p) => p.class === 'person' && p.score >= 0.45).length;
        facePresent = peopleCount >= 1;
        phoneDetected = preds.some((p) => p.class === 'cell phone' && p.score >= 0.42);
      } else if (faceDet) {
        engine = 'face-detector';
        const faces = await faceDet.detect(opts.video);
        peopleCount = faces.length;
        facePresent = faces.length >= 1;
        if (ctx) { ctx.drawImage(opts.video, 0, 0, 160, 120); phoneDetected = canvasCheck(ctx, 160, 120).phoneDetected; }
      } else if (ctx) {
        ctx.drawImage(opts.video, 0, 0, 160, 120);
        ({ facePresent, peopleCount, phoneDetected } = canvasCheck(ctx, 160, 120));
      }

      if (stopped) return;
      opts.onStatus?.({ engine, facePresent, peopleCount, phoneDetected });
      if (opts.checkPhone && phoneDetected) emit('phone-detected', `AI (${engine}) detected phone`);
      if (opts.checkSecondPerson && peopleCount >= 2) emit('second-person', `AI (${engine}) detected ${peopleCount} people`);
      if (opts.checkFace) {
        noFaceStreak = facePresent ? 0 : noFaceStreak + 1;
        if (noFaceStreak >= 2) emit('no-face', `AI (${engine}) face missing`);
      }
    } catch {
    } finally {
      busy = false;
    }
  };

  const t1 = window.setTimeout(() => void tick(), 1500);
  const t2 = window.setInterval(() => void tick(), opts.intervalMs || 2500);
  return () => { stopped = true; window.clearTimeout(t1); window.clearInterval(t2); };
}
