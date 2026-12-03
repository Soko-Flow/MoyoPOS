import { viaBridge } from "./bridge";
import { api } from "./client";
import { ENDPOINTS } from "./constants";
import type {
  ApiEnvelope,
  AppNotification,
  DeviceNotificationSettings,
  MarketingConsent,
  NotificationPreference,
  NotificationPreferenceChange,
  PageMeta,
} from "./types";

const E = ENDPOINTS.notifications;

export const notificationsApi = {
  list: async ({
    page = 1,
    limit = 20,
    unread,
  }: { page?: number; limit?: number; unread?: boolean } = {}): Promise<{
    items: AppNotification[];
    meta?: PageMeta;
  }> => {
    const response = await api.get<ApiEnvelope<AppNotification[]>>(E.list, {
      params: {
        page,
        limit,
        ...(unread !== undefined && { unread: String(unread) }),
      },
    });
    return { items: response.data.data, meta: response.data.meta };
  },

  unreadCount: async (): Promise<number> =>
    (await api.get<ApiEnvelope<{ count: number }>>(E.unreadCount)).data.data
      .count,

  markRead: async (id: string) =>
    (
      await api.post<ApiEnvelope<{ id: string; readAt: string | null }>>(
        E.read(id),
      )
    ).data.data,

  markAllRead: async () =>
    (await api.post<ApiEnvelope<{ updated: number }>>(E.readAll)).data.data,

  remove: async (id: string): Promise<void> => {
    await api.delete(E.item(id));
  },

  preferences: async (): Promise<NotificationPreference[]> =>
    (await api.get<ApiEnvelope<NotificationPreference[]>>(E.preferences)).data
      .data,

  setPreferences: async (
    preferences: NotificationPreferenceChange[],
  ): Promise<NotificationPreference[]> =>
    (
      await api.put<ApiEnvelope<NotificationPreference[]>>(E.preferences, {
        preferences,
      })
    ).data.data,

  deviceSettings: (): Promise<DeviceNotificationSettings> =>
    viaBridge((b) => b.notifications.getSettings()),

  setDeviceSettings: (
    patch: Partial<DeviceNotificationSettings>,
  ): Promise<DeviceNotificationSettings> =>
    viaBridge((b) => b.notifications.setSettings(patch)),

  testToast: (): Promise<boolean> =>
    viaBridge((b) => b.notifications.testToast()),

  marketing: async (): Promise<MarketingConsent> =>
    (await api.get<ApiEnvelope<MarketingConsent>>(E.marketing)).data.data,

  setMarketing: async (subscribed: boolean): Promise<MarketingConsent> =>
    (await api.put<ApiEnvelope<MarketingConsent>>(E.marketing, { subscribed }))
      .data.data,
};
