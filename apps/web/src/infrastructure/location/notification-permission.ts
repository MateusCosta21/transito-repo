import { registerPlugin } from '@capacitor/core';

interface NotificationPermissionPlugin {
  request(): Promise<{ granted: boolean }>;
}

export interface NotificationPermissionGateway {
  request(): Promise<boolean>;
}

const nativePermission = registerPlugin<NotificationPermissionPlugin>('NotificationPermission');

export const notificationPermission: NotificationPermissionGateway = {
  async request() {
    return (await nativePermission.request()).granted;
  },
};
