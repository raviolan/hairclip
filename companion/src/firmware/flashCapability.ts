export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const mobileHint = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile;
  return !!mobileHint || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function canUseFirmwareUpdater(): boolean {
  return typeof navigator !== 'undefined' && typeof window !== 'undefined' &&
    window.isSecureContext && !isMobileDevice() && 'serial' in navigator;
}
