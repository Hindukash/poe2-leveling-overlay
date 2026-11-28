import { app } from 'electron';
import { autoUpdater } from 'electron-updater';

export type UpdateState = 'disabled' | 'idle' | 'checking' | 'none' | 'downloading' | 'ready' | 'error';
export interface UpdateStatus { state: UpdateState; message: string; current: string; version?: string; percent?: number }

const SIX_HOURS = 6 * 60 * 60 * 1000;

/**
 * Checks GitHub Releases for a newer version, downloads it in the background (only the
 * changed blocks when possible) and installs it on restart or the next quit.
 * Only works in the installed app: not when running from source or the old portable .exe.
 */
export class Updater {
  status: UpdateStatus = { state: 'idle', message: '', current: app.getVersion() };

  constructor(private onChange: () => void) {}

  private set(patch: Partial<UpdateStatus>) {
    this.status = { ...this.status, ...patch };
    this.onChange();
  }

  start() {
    if (!app.isPackaged) return this.set({ state: 'disabled', message: 'Updates only work in the installed app.' });
    if (process.env.PORTABLE_EXECUTABLE_DIR) return this.set({ state: 'disabled', message: 'This is the portable version. Use the installer to get automatic updates.' });
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on('checking-for-update', () => this.set({ state: 'checking', message: 'Checking for updates…' }));
    autoUpdater.on('update-not-available', () => this.set({ state: 'none', message: 'You have the latest version.' }));
    autoUpdater.on('update-available', (i) => this.set({ state: 'downloading', version: i.version, percent: 0, message: `Downloading version ${i.version}…` }));
    autoUpdater.on('download-progress', (p) => this.set({ percent: Math.round(p.percent), message: `Downloading version ${this.status.version}… ${Math.round(p.percent)}%` }));
    autoUpdater.on('update-downloaded', (i) => this.set({ state: 'ready', version: i.version, message: `Version ${i.version} is ready. Restart to install it (or it installs when you quit).` }));
    autoUpdater.on('error', (err) => this.fail(err));
    this.check();
    setInterval(() => this.check(), SIX_HOURS);
  }

  check() {
    if (this.status.state === 'disabled' || this.status.state === 'downloading' || this.status.state === 'ready') return;
    autoUpdater.checkForUpdates().catch((err) => this.fail(err));
  }

  install() {
    if (this.status.state === 'ready') autoUpdater.quitAndInstall(true, true);
  }

  private fail(err: unknown) {
    const msg = (err as Error)?.message || String(err);
    // No release published yet, or offline: not worth alarming anyone about.
    const quiet = /404|ENOENT|app-update\.yml|net::|ENOTFOUND|ETIMEDOUT|No published versions/i.test(msg);
    this.set({ state: 'error', message: quiet ? 'Could not reach the update server. It will try again later.' : `Update check failed: ${msg.split('\n')[0].slice(0, 160)}` });
  }
}
