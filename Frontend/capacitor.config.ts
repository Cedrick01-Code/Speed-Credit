import type { CapacitorConfig } from "@capacitor/cli"

const config: CapacitorConfig = {
  appId: "com.speedcredit.app",
  appName: "Speed Credit",
  webDir: "dist",
  bundledWebRuntime: false,
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false
  },
  plugins: {
    Geolocation: {
      permissions: ["location", "coarseLocation"]
    }
  }
}

export default config
