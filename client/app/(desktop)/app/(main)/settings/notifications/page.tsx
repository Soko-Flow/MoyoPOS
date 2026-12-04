"use client";

import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { BellRingIcon } from "lucide-react";
import { messageFor } from "@/components/auth/shared";
import { Button } from "@/components/ui/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { notificationsApi } from "@/lib/api";
import type {
  DeviceNotificationSettings,
  MarketingConsent,
  NotificationCategory,
  NotificationChannel,
  NotificationPreference,
  NotificationSound,
} from "@/lib/api";
import { playNotificationSound, SOUND_OPTIONS } from "@/lib/notification-sound";

const HOUR_MS = 60 * 60 * 1000;

const CATEGORY_TEXT: Record<
  NotificationCategory,
  { label: string; description: string }
> = {
  SECURITY: {
    label: "Security alerts",
    description:
      "New sign-ins and changes to your password, passkeys and two-factor sign-in.",
  },
  ACCOUNT: { label: "Account", description: "Changes to your account." },
  SYSTEM: {
    label: "Announcements",
    description: "News about Moyo and planned maintenance.",
  },
  BUSINESS: { label: "Business", description: "Orders, stock and payments." },
};

const CHANNEL_TEXT: Record<NotificationChannel, string> = {
  IN_APP: "In the app",
  DESKTOP: "Desktop alerts",
  EMAIL: "Email",
};

const first = (value: number | readonly number[]) =>
  typeof value === "number" ? value : (value[0] ?? 0);

export default function NotificationSettingsPage() {
  const [prefs, setPrefs] = useState<NotificationPreference[] | null>(null);
  const [device, setDevice] = useState<DeviceNotificationSettings | null>(null);
  const [deviceUnavailable, setDeviceUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [marketing, setMarketing] = useState<MarketingConsent | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const prefWrites = useRef(0);

  const muteUntil = device?.muteUntil ?? null;
  const paused = muteUntil !== null && muteUntil > now;

  useEffect(() => {
    if (muteUntil === null) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.max(0, muteUntil - Date.now()) + 50,
    );
    return () => clearTimeout(timer);
  }, [muteUntil]);

  useEffect(() => {
    notificationsApi
      .preferences()
      .then(setPrefs)
      .catch((err) => setError(messageFor(err)));
    notificationsApi
      .marketing()
      .then(setMarketing)
      .catch((err) => setError(messageFor(err)));
    notificationsApi
      .deviceSettings()
      .then(setDevice)
      .catch(() => setDeviceUnavailable(true));
  }, []);

  async function togglePreference(
    category: NotificationCategory,
    channel: NotificationChannel,
    enabled: boolean,
  ) {
    setPrefs(
      (current) =>
        current?.map((c) =>
          c.category !== category
            ? c
            : {
                ...c,
                channels: c.channels.map((ch) =>
                  ch.channel === channel ? { ...ch, enabled } : ch,
                ),
              },
        ) ?? null,
    );
    const write = ++prefWrites.current;
    try {
      const saved = await notificationsApi.setPreferences([
        { category, channel, enabled },
      ]);
      if (write === prefWrites.current) {
        setPrefs(saved);
        setError(null);
      }
    } catch (err) {
      setError(messageFor(err));
      const reloaded = await notificationsApi.preferences().catch(() => null);
      if (reloaded && write === prefWrites.current) setPrefs(reloaded);
    }
  }

  async function toggleMarketing(subscribed: boolean) {
    setMarketing((current) => (current ? { ...current, subscribed } : current));
    try {
      setMarketing(await notificationsApi.setMarketing(subscribed));
      setError(null);
    } catch (err) {
      setError(messageFor(err));
      notificationsApi
        .marketing()
        .then(setMarketing)
        .catch(() => undefined);
    }
  }

  async function updateDevice(patch: Partial<DeviceNotificationSettings>) {
    setDevice((current) => (current ? { ...current, ...patch } : current));
    if (patch.muteUntil !== undefined) setNow(Date.now());
    try {
      setDevice(await notificationsApi.setDeviceSettings(patch));
      setError(null);
    } catch (err) {
      const saved = await notificationsApi.deviceSettings().catch(() => null);
      if (saved) setDevice(saved);
      setError(messageFor(err));
    }
  }

  async function test() {
    if (!device) return;
    if (device.sound)
      await playNotificationSound(device.soundName, device.volume);
    await notificationsApi.testToast().catch(() => undefined);
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-6 py-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose what Moyo tells you about, and how this computer alerts
          you.
        </p>
      </div>

      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      <Section
        title="What to send you"
        description="Saved to your account, for every device."
      >
        {prefs === null ? (
          <div className="p-4">
            <Skeleton className="h-12" />
          </div>
        ) : (
          prefs.map((category) => (
            <div
              key={category.category}
              className="flex flex-col gap-3 px-4 py-3.5"
            >
              <div>
                <div className="text-sm font-medium">
                  {CATEGORY_TEXT[category.category].label}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {CATEGORY_TEXT[category.category].description}
                </p>
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                {category.channels.map((ch) => (
                  <label
                    key={ch.channel}
                    className="flex items-center gap-2 text-xs"
                  >
                    <Switch
                      size="sm"
                      checked={ch.enabled}
                      disabled={ch.locked}
                      onCheckedChange={(checked) =>
                        void togglePreference(
                          category.category,
                          ch.channel,
                          checked,
                        )
                      }
                    />
                    {CHANNEL_TEXT[ch.channel]}
                    {ch.locked ? (
                      <span className="text-muted-foreground">(always on)</span>
                    ) : null}
                  </label>
                ))}
              </div>
            </div>
          ))
        )}
      </Section>

      <Section
        title="News and offers"
        description="Marketing email. Off unless you turn it on."
      >
        {marketing === null ? (
          <div className="p-4">
            <Skeleton className="h-12" />
          </div>
        ) : (
          <Row
            label="Product news and offers by email"
            description={
              marketing.deliverable
                ? "New features, tips and offers. Every email has an unsubscribe link."
                : "We stopped emailing this address after a bounce or a spam report. Contact support to fix it."
            }
          >
            <Switch
              checked={marketing.subscribed}
              onCheckedChange={(subscribed) => void toggleMarketing(subscribed)}
            />
          </Row>
        )}
      </Section>

      <Section title="This computer" description="Only for this device.">
        {deviceUnavailable ? (
          <p className="px-4 py-3.5 text-xs text-muted-foreground">
            These settings are only available in the Moyo desktop app.
          </p>
        ) : !device ? (
          <div className="p-4">
            <Skeleton className="h-12" />
          </div>
        ) : (
          <>
            <Row
              label="Desktop alerts"
              description="Show a Windows notification when Moyo isn't in front."
            >
              <Switch
                checked={device.desktop}
                onCheckedChange={(desktop) => void updateDevice({ desktop })}
              />
            </Row>

            <Row label="Sound" description="Play a sound with each alert.">
              <Switch
                checked={device.sound}
                onCheckedChange={(sound) => void updateDevice({ sound })}
              />
            </Row>

            <Row
              label="Alert sound"
              description="Security alerts always use the Alert sound."
            >
              <div className="flex items-center gap-2">
                <NativeSelect
                  value={device.soundName}
                  disabled={!device.sound}
                  aria-label="Alert sound"
                  onChange={(event) =>
                    void updateDevice({
                      soundName: event.target.value as NotificationSound,
                    })
                  }
                >
                  {SOUND_OPTIONS.map((option) => (
                    <NativeSelectOption key={option.value} value={option.value}>
                      {option.label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <Button variant="outline" size="sm" onClick={() => void test()}>
                  <BellRingIcon />
                  Test
                </Button>
              </div>
            </Row>

            <Row label="Volume">
              <Slider
                className="w-40"
                min={0}
                max={100}
                disabled={!device.sound}
                value={[Math.round(device.volume * 100)]}
                aria-label="Volume"
                onValueChange={(value) =>
                  setDevice((d) =>
                    d ? { ...d, volume: first(value) / 100 } : d,
                  )
                }
                onValueCommitted={(value) =>
                  void updateDevice({ volume: first(value) / 100 })
                }
              />
            </Row>

            <Row
              label="Pause notifications"
              description={
                paused && muteUntil
                  ? `Paused until ${format(new Date(muteUntil), "p")}. They still appear in the bell.`
                  : "No alerts or sounds for an hour. They still appear in the bell."
              }
            >
              {paused ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void updateDevice({ muteUntil: null })}
                >
                  Resume
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    void updateDevice({ muteUntil: Date.now() + HOUR_MS })
                  }
                >
                  Pause for 1 hour
                </Button>
              )}
            </Row>

            <Row
              label="Keep running in the background"
              description="Closing the window keeps Moyo in the tray, so alerts still arrive. Quit from the tray icon."
            >
              <Switch
                checked={device.runInBackground}
                onCheckedChange={(runInBackground) =>
                  void updateDevice({ runInBackground })
                }
              />
            </Row>

            <Row
              label="Start with Windows"
              description="Open Moyo in the tray when you sign in to Windows. Works in the installed app."
            >
              <Switch
                checked={device.startWithWindows}
                onCheckedChange={(startWithWindows) =>
                  void updateDevice({ startWithWindows })
                }
              />
            </Row>
          </>
        )}
      </Section>
    </div>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-sm font-medium">{title}</h2>
        {description ? (
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        ) : null}
      </div>
      <div className="divide-y border bg-card">{children}</div>
    </section>
  );
}

function Row({
  label,
  description,
  children,
}: {
  label: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-6 px-4 py-3.5">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        {description ? (
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
