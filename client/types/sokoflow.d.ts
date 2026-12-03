export {};

declare global {
  interface Window {
    sokoflow?: {
      app: {
        getDevice(): Promise<{
          id: string;
          name: string;
          platform: "windows" | "macos" | "linux";
          appVersion: string;
        }>;
      };
    };
  }
}
