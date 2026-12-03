import { Menu, Tray, nativeImage } from "electron";

type TrayOptions = {
  icon: string;
  onOpen: () => void;
  onTogglePause: () => void;
  onQuit: () => void;
};

let tray: Tray | null = null;
let options: TrayOptions | null = null;

export function createTray(next: TrayOptions): void {
  options = next;
  tray = new Tray(nativeImage.createFromPath(next.icon));
  tray.setToolTip("MarketFlow");
  tray.on("click", next.onOpen);
}

export function updateTray({
  unread,
  muted,
}: {
  unread: number;
  muted: boolean;
}): void {
  if (!tray || !options) return;
  tray.setToolTip(unread > 0 ? `MarketFlow · ${unread} unread` : "MarketFlow");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open MarketFlow", click: options.onOpen },
      {
        label:
          unread > 0
            ? `${unread} unread notification${unread === 1 ? "" : "s"}`
            : "No unread notifications",
        enabled: false,
      },
      { type: "separator" },
      {
        label: "Pause notifications for 1 hour",
        type: "checkbox",
        checked: muted,
        click: options.onTogglePause,
      },
      { type: "separator" },
      { label: "Quit MarketFlow", click: options.onQuit },
    ]),
  );
}

export function setTrayIcon(icon: string): void {
  tray?.setImage(nativeImage.createFromPath(icon));
}
