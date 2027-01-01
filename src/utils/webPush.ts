/**
 * Web Push notification permission helper ready for VAPID keys via VITE_VAPID_PUBLIC_KEY.
 * Safe no-op fallback in browsers without Service Worker or PushManager support.
 */

export type WebPushPermissionResult =
  | { status: 'unsupported' }
  | { status: 'missing_vapid'; permission: NotificationPermission }
  | { status: 'denied'; permission: NotificationPermission }
  | { status: 'default'; permission: NotificationPermission }
  | { status: 'subscribed'; permission: 'granted'; subscription: PushSubscriptionJSON };

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isWebPushSupported()) return 'unsupported';
  return Notification.permission;
}

export function getVapidPublicKey(): string {
  const key = import.meta.env.VITE_VAPID_PUBLIC_KEY;
  return typeof key === 'string' ? key.trim() : '';
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const normalized = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(normalized);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function getExistingPushSubscription(): Promise<PushSubscriptionJSON | null> {
  if (!isWebPushSupported()) return null;
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    return subscription ? subscription.toJSON() : null;
  } catch {
    return null;
  }
}

export async function requestPushPermissionAndSubscribe(
  vapidPublicKeyOverride?: string,
): Promise<WebPushPermissionResult> {
  if (!isWebPushSupported()) {
    return { status: 'unsupported' };
  }

  const permission = await Notification.requestPermission();
  if (permission === 'denied') {
    return { status: 'denied', permission };
  }
  if (permission !== 'granted') {
    return { status: 'default', permission };
  }

  const vapidKey = (vapidPublicKeyOverride ?? getVapidPublicKey()).trim();
  if (!vapidKey) {
    return { status: 'missing_vapid', permission };
  }

  const registration = await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  if (existing) {
    return { status: 'subscribed', permission: 'granted', subscription: existing.toJSON() };
  }

  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidKey),
  });

  return {
    status: 'subscribed',
    permission: 'granted',
    subscription: subscription.toJSON(),
  };
}
