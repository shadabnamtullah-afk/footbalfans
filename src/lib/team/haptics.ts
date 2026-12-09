export function triggerHapticFeedback() {
  if (typeof navigator !== "undefined") navigator.vibrate?.(15);
}
