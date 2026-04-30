import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ini from 'ini';
import { app } from 'electron';
import type { AppConfig, Density } from '../shared/types';

const SECTION = 'Settings';

const DEFAULT_CONFIG: AppConfig = {
  hotkey: 'CommandOrControl+Shift+V',
  videosFolder: '',
  glassIntensity: 1.0,
  density: 'comfy',
  autoUpdate: true,
  alwaysOnTop: true
};

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function asBool(v: unknown, fallback: boolean): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') {
    const s = v.toLowerCase().trim();
    if (s === 'true' || s === '1' || s === 'yes' || s === 'on') return true;
    if (s === 'false' || s === '0' || s === 'no' || s === 'off') return false;
  }
  return fallback;
}

function asDensity(v: unknown): Density {
  return v === 'compact' ? 'compact' : 'comfy';
}

export class ConfigManager {
  private readonly configPath: string;
  private config: AppConfig;

  constructor() {
    // In packaged builds the config lives in userData (e.g.
    // %APPDATA%/ClipsOverlay/config.ini on Windows). That directory survives
    // installer upgrades — putting it next to the .exe meant NSIS wiped the
    // file on every update. In dev we keep it in cwd so it's easy to inspect.
    if (app.isPackaged) {
      this.configPath = path.join(app.getPath('userData'), 'config.ini');
      this.migrateLegacyConfig();
    } else {
      this.configPath = path.join(process.cwd(), 'config.ini');
    }
    this.config = this.load();
  }

  // One-shot migration for users upgrading from a build that wrote config.ini
  // next to the executable. Best-effort: if the old file is gone (NSIS may
  // delete it on uninstall), defaults are used and the user re-enters them
  // once. From that point on, the file lives in userData and persists.
  private migrateLegacyConfig(): void {
    try {
      if (fs.existsSync(this.configPath)) return;
      const legacy = path.join(path.dirname(app.getPath('exe')), 'config.ini');
      if (!fs.existsSync(legacy)) return;
      fs.mkdirSync(path.dirname(this.configPath), { recursive: true });
      fs.copyFileSync(legacy, this.configPath);
      console.log(`[config] migrated ${legacy} → ${this.configPath}`);
    } catch (err) {
      console.error('[config] legacy migration failed:', err);
    }
  }

  private defaults(): AppConfig {
    return {
      ...DEFAULT_CONFIG,
      videosFolder: path.join(app.getPath('videos'), 'clips')
    };
  }

  private load(): AppConfig {
    const fallback = this.defaults();
    try {
      if (!fs.existsSync(this.configPath)) {
        this.write(fallback);
        return fallback;
      }
      const parsed = ini.parse(fs.readFileSync(this.configPath, 'utf-8'));
      const s = (parsed[SECTION] ?? {}) as Record<string, unknown>;
      const rawFolder =
        typeof s.videosFolder === 'string' && (s.videosFolder as string).length > 0
          ? (s.videosFolder as string)
          : fallback.videosFolder;
      // Resolve relative paths (e.g. "./videos") against the config file's
      // directory — that way scanner / clip:// protocol always see absolute
      // paths regardless of how the user wrote it in the ini.
      const videosFolder = path.resolve(path.dirname(this.configPath), rawFolder);
      return {
        hotkey: typeof s.hotkey === 'string' && s.hotkey.length > 0 ? (s.hotkey as string) : fallback.hotkey,
        videosFolder,
        glassIntensity: clamp(
          typeof s.glassIntensity === 'number'
            ? (s.glassIntensity as number)
            : parseFloat(String(s.glassIntensity ?? fallback.glassIntensity)),
          0.3,
          1.6
        ),
        density: asDensity(s.density),
        autoUpdate: asBool(s.autoUpdate, fallback.autoUpdate),
        alwaysOnTop: asBool(s.alwaysOnTop, fallback.alwaysOnTop)
      };
    } catch (err) {
      console.error('[config] load failed, using defaults:', err);
      return fallback;
    }
  }

  private write(cfg: AppConfig): void {
    const body = ini.stringify(
      {
        [SECTION]: {
          hotkey: cfg.hotkey,
          videosFolder: cfg.videosFolder,
          glassIntensity: cfg.glassIntensity,
          density: cfg.density,
          autoUpdate: cfg.autoUpdate,
          alwaysOnTop: cfg.alwaysOnTop
        }
      },
      { whitespace: true }
    );
    const header = [
      '; ClipsOverlay configuration',
      '; hotkey: Electron accelerator (CommandOrControl, Shift, Alt, etc.)',
      '; videosFolder: absolute path to your clip library',
      '; glassIntensity: 0.3 – 1.6 (scales blur, saturation, tint)',
      '; density: comfy | compact',
      '; autoUpdate / alwaysOnTop: true | false',
      ''
    ].join('\n');
    fs.writeFileSync(this.configPath, header + body, 'utf-8');
  }

  public get(): AppConfig {
    return this.config;
  }

  public path(): string {
    return this.configPath;
  }

  public save(partial: Partial<AppConfig>): AppConfig {
    const nextFolderRaw = partial.videosFolder ?? this.config.videosFolder;
    const videosFolder = path.resolve(path.dirname(this.configPath), nextFolderRaw);
    this.config = {
      ...this.config,
      ...partial,
      videosFolder,
      glassIntensity: clamp(partial.glassIntensity ?? this.config.glassIntensity, 0.3, 1.6),
      density: asDensity(partial.density ?? this.config.density),
      autoUpdate: asBool(partial.autoUpdate ?? this.config.autoUpdate, this.config.autoUpdate),
      alwaysOnTop: asBool(partial.alwaysOnTop ?? this.config.alwaysOnTop, this.config.alwaysOnTop)
    };
    this.write(this.config);
    return this.config;
  }

  public reload(): AppConfig {
    this.config = this.load();
    return this.config;
  }
}
