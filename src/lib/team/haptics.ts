// Tap: 30ms, for essential buttons.
export function triggerHapticFeedback() {
  if (typeof navigator !== "undefined") navigator.vibrate?.(30);
}
export const triggerLightTap = triggerHapticFeedback;

const END_PATTERN = [250, 120, 250, 120, 500];
let endInterval: ReturnType<typeof setInterval> | null = null;
let torchStream: MediaStream | null = null;

async function tryTorchBlink() {
  try {
    if (!navigator.mediaDevices?.getUserMedia) return;
    torchStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
    });
    const track = torchStream.getVideoTracks()[0];
    if (!track) return;
    const caps = track.getCapabilities() as { torch?: boolean };
    if (!caps.torch) return;
    for (let i = 0; i < 6; i++) {
      await track.applyConstraints({ advanced: [{ torch: i % 2 === 0 } as never] });
      await new Promise((r) => setTimeout(r, 500));
    }
    await track.applyConstraints({ advanced: [{ torch: false } as never] });
  } catch {
    // Torch not available (e.g. iOS Safari): vibration + sound + screen flash remain.
  } finally {
    torchStream?.getTracks().forEach((t) => t.stop());
    torchStream = null;
  }
}

let torchWarmedUp = false;
/**
 * Warm up the torch permission on the first Start tap (a user gesture), so
 * the 00:00 torch blink does not pop a camera-permission dialog mid-game.
 * Best-effort and silent: a denied/unsupported torch only loses the blink,
 * sound + vibration + screen flash remain. The stream is closed at once;
 * the granted permission is what persists.
 */
export function warmUpTorch() {
  if (torchWarmedUp) return;
  torchWarmedUp = true;
  try {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return;
    void navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" } })
      .then((stream) => stream.getTracks().forEach((t) => t.stop()))
      .catch(() => {});
  } catch {
    // Silent: torch is optional.
  }
}

// Timer end: strong vibration + torch blink (3 blinks), repeated until stopped.
export function startTimerEndAlert() {
  stopTimerEndAlert();
  // Strong pattern first (universal fallback, incl. iOS Safari), then the
  // repeating end pattern while the alert is active.
  if (typeof navigator !== "undefined") navigator.vibrate?.([300, 100, 300, 100, 300]);
  endInterval = setInterval(() => {
    navigator.vibrate?.(END_PATTERN);
  }, 2000);
  void tryTorchBlink();
}

export function stopTimerEndAlert() {
  if (endInterval) {
    clearInterval(endInterval);
    endInterval = null;
  }
  if (typeof navigator !== "undefined") navigator.vibrate?.(0);
  torchStream?.getTracks().forEach((t) => t.stop());
  torchStream = null;
}
