import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { PHRASES } from "../core/phrases.ts";
import { playBeep, playOops, playShutter } from "../audio/sounds.ts";
import { speak } from "../audio/voice.ts";
import { currentOrientation } from "../app/picture.ts";
import { geometryFor } from "../app/label.ts";
import { go } from "../app/nav.ts";
import { averageBrightness, captureForOrientation, cropToDots, loadImageFile } from "../app/photo.ts";
import { usePrinterState } from "../app/printer.ts";
import { useApp } from "../app/store.ts";
import { Btn } from "../ui/Btn.tsx";
import { Dotty } from "../ui/Dotty.tsx";
import { BackIcon } from "../ui/BackIcon.tsx";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function Camera() {
  const lang = useApp((s) => s.lang);
  const label = useApp((s) => s.label);
  const setCapture = useApp((s) => s.setCapture);
  const chooseFromPhotos = useApp((s) => s.chooseFromPhotos);
  const cameraOn = useApp((s) => s.cameraOn);
  const printerState = usePrinterState();
  const orientation = useMemo(() => currentOrientation(), []);
  const ready = printerState.status === "ready";
  const dpmm = ready ? printerState.dpmm : 8;
  const headDots = ready ? printerState.headDots : 384;
  const geom = useMemo(
    () => geometryFor(label, orientation, dpmm, headDots),
    [label, orientation, dpmm, headDots],
  );
  const pageRatio = geom.pageW / geom.pageH;

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pickRef = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  // Camera switched off by parents: straight to the screen without a camera (photos only).
  const [cameraError, setCameraError] = useState(!cameraOn);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    if (cameraError && cameraOn) speak("cameraClosed", lang);
  }, [cameraError, cameraOn, lang]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (cameraError) return;
    let cancelled = false;
    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera");
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1280 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        setCameraError(false);
      } catch {
        if (!cancelled) setCameraError(true);
      }
    };
    void start();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [facing, cameraError]);

  const finishCapture = (source: HTMLCanvasElement, dark: boolean) => {
    setCapture({ source, orientation, dpmm, dark });
    go("looks");
  };

  const captureVideo = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setCameraError(true);
      return;
    }
    const target = captureForOrientation(label, orientation, dpmm, headDots);
    const source = cropToDots(video, video.videoWidth, video.videoHeight, target.width, target.height, facing === "user");
    const dark = averageBrightness(source) < 60;
    playShutter();
    setFlash(true);
    await sleep(220);
    if (!alive.current) return;
    setFlash(false);
    finishCapture(source, dark);
  };

  const onShutter = async () => {
    if (countdown !== null || cameraError) return;
    speak("smile", lang);
    for (const n of [3, 2, 1]) {
      if (!alive.current) return;
      setCountdown(n);
      playBeep();
      await sleep(800);
    }
    if (!alive.current) return;
    setCountdown(null);
    await captureVideo();
  };

  /** `fresh`: just taken with the device's own camera app. Only then can "find more light" help. */
  const onFile = async (file: File | undefined, fresh = false) => {
    if (!file) return;
    try {
      const { source } = await loadImageFile(file);
      if (!alive.current) return;
      // The whole picture goes on: it is fitted to the sticker on the Looks screen.
      const dark = fresh && averageBrightness(source) < 60;
      setCapture({ source, orientation, dpmm, dark, fromFile: true });
      go("looks");
    } catch {
      // A file the browser cannot read (for example HEIC on some phones): stay here, nothing breaks.
      playOops();
      speak("oops", lang);
    }
  };

  const photosButton = chooseFromPhotos && (
    <>
      <Btn
        className="cam-photos"
        icon="1F5BC"
        label={PHRASES.photos[lang]}
        disabled={countdown !== null}
        onClick={() => pickRef.current?.click()}
      />
      <input
        ref={pickRef}
        className="file-input"
        type="file"
        accept="image/*"
        onChange={(e) => {
          void onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </>
  );

  if (cameraError) {
    return (
      <main className="screen camera camera-error-screen" data-screen="camera">
        <div className="camera-error">
          <Dotty mood="asleep" />
          <p className="sr-only">{PHRASES.cameraClosed[lang]}</p>
          {cameraOn && (
            <>
              <button
                type="button"
                className="connect-go take-photo"
                aria-label={PHRASES.takePhoto[lang]}
                onClick={() => fileRef.current?.click()}
              >
                <img src="icons/1F4F7.svg" alt="" />
              </button>
              <input
                ref={fileRef}
                className="file-input"
                type="file"
                accept="image/*"
                capture="user"
                onChange={(e) => void onFile(e.target.files?.[0], true)}
              />
            </>
          )}
          {photosButton}
          <Btn label={PHRASES.goBack[lang]} onClick={() => go("home")}>
            <BackIcon />
          </Btn>
        </div>
      </main>
    );
  }

  return (
    <main
      className="screen camera"
      data-screen="camera"
      style={{ "--ratio": String(pageRatio) } as CSSProperties}
    >
      <div className="camera-frame">
        <video ref={videoRef} className={facing === "user" ? "mirror" : ""} playsInline muted autoPlay />
        {countdown !== null && (
          <div className="countdown" key={countdown} aria-live="assertive">
            {countdown}
          </div>
        )}
        {flash && <div className="camera-flash" />}
      </div>

      <div className="camera-controls">
        <div className="cam-left">
          <Btn className="cam-back" label={PHRASES.goBack[lang]} onClick={() => go("home")}>
            <BackIcon />
          </Btn>
          {photosButton}
        </div>
        <button
          type="button"
          className="shutter"
          aria-label={PHRASES.takePhoto[lang]}
          disabled={countdown !== null}
          onClick={() => void onShutter()}
        >
          <i />
        </button>
        <Btn
          className="cam-flip"
          icon="1F504"
          label={PHRASES.flipCamera[lang]}
          disabled={countdown !== null}
          onClick={() => setFacing((f) => (f === "user" ? "environment" : "user"))}
        />
      </div>
    </main>
  );
}
