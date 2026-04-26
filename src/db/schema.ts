export interface Asset {
  id: string;
  ml_id?: string | null;
  uri: string;
  filename: string | null;
  size_bytes: number | null;
  width: number | null;
  height: number | null;
  created_at: number;
  is_screenshot: number;
  // Bundle detection fields
  is_blurry?: number;
  is_burst?: number;
  is_whatsapp?: number;
  is_video?: number;
  duration_ms?: number;
  mime_type?: string;
  content_hash?: string;
  // Blur scoring metadata (null until the worker-runtime scanner processes the
  // asset). is_blurry is kept as a cached derived flag for fast index scans;
  // blur_score keeps the raw Laplacian variance so the threshold stays tunable
  // without re-running the scan.
  blur_score?: number | null;
  blur_scanned_at?: number | null;
  // Perceptual hash (dHash) for near-duplicate / similar-photo grouping.
  // 16 hex chars = 64 bits. NULL until the phashScanner reaches the asset.
  phash?: string | null;
  phash_scanned_at?: number | null;
}

export interface Intent {
  id: string;
  asset_id: string;
  action: 'keep' | 'delete';
  created_at: number;
}

export interface AssetDecision {
  id: string;
  asset_id: string;
  album_id: string;
  decision: 'keep' | 'delete';
  decided_at: number;
}

export interface AlbumProgress {
  album_id: string;
  album_title: string;
  album_type: 'all' | 'smart' | 'user';
  total_assets: number;
  decided_assets: number;
  last_decided_asset_id: string | null;
  last_decided_at: number | null;
  updated_at: number;
}

export interface UndecidedAsset {
  asset_id: string;
  album_id: string;
  position: number;
  uri: string;
  created_at: number;
}

export interface AlbumMembership {
  asset_id: string;
  album_id: string;
  added_at: number;
}

export const SCHEMA = {
  assets: `
    CREATE TABLE IF NOT EXISTS assets (
      id TEXT PRIMARY KEY,
      ml_id TEXT,
      uri TEXT NOT NULL,
      filename TEXT,
      size_bytes INTEGER,
      width INTEGER,
      height INTEGER,
      created_at INTEGER NOT NULL,
      is_screenshot INTEGER DEFAULT 0,
      is_blurry INTEGER DEFAULT 0,
      is_burst INTEGER DEFAULT 0,
      is_whatsapp INTEGER DEFAULT 0,
      is_video INTEGER DEFAULT 0,
      duration_ms INTEGER,
      mime_type TEXT,
      content_hash TEXT,
      blur_score REAL,
      blur_scanned_at INTEGER,
      phash TEXT,
      phash_scanned_at INTEGER
    )
  `,

  intents: `
    CREATE TABLE IF NOT EXISTS intents (
      id TEXT PRIMARY KEY,
      asset_id TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('keep', 'delete')),
      created_at INTEGER NOT NULL,
      FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE
    )
  `,

  asset_decisions: `
    CREATE TABLE IF NOT EXISTS asset_decisions (
      id TEXT PRIMARY KEY,
      asset_id TEXT NOT NULL,
      album_id TEXT NOT NULL,
      decision TEXT NOT NULL CHECK(decision IN ('keep', 'delete')),
      decided_at INTEGER NOT NULL,
      UNIQUE(asset_id, album_id),
      FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE
    )
  `,

  album_progress: `
    CREATE TABLE IF NOT EXISTS album_progress (
      album_id TEXT PRIMARY KEY,
      album_title TEXT NOT NULL,
      album_type TEXT NOT NULL CHECK(album_type IN ('all', 'smart', 'user')),
      total_assets INTEGER NOT NULL,
      decided_assets INTEGER NOT NULL DEFAULT 0,
      last_decided_asset_id TEXT,
      last_decided_at INTEGER,
      updated_at INTEGER NOT NULL
    )
  `,

  undecided_assets: `
    CREATE TABLE IF NOT EXISTS undecided_assets (
      asset_id TEXT NOT NULL,
      album_id TEXT NOT NULL,
      position INTEGER NOT NULL,
      uri TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (asset_id, album_id)
    )
  `,

  album_memberships: `
    CREATE TABLE IF NOT EXISTS album_memberships (
      asset_id TEXT NOT NULL,
      album_id TEXT NOT NULL,
      added_at INTEGER NOT NULL,
      PRIMARY KEY (asset_id, album_id),
      FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE
    )
  `,

  favorites: `
    CREATE TABLE IF NOT EXISTS favorites (
      asset_id TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE
    )
  `,

  // App-scoped custom albums and membership
  custom_albums: `
    CREATE TABLE IF NOT EXISTS custom_albums (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )
  `,
  custom_album_items: `
    CREATE TABLE IF NOT EXISTS custom_album_items (
      album_id TEXT NOT NULL,
      asset_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (album_id, asset_id),
      FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE,
      FOREIGN KEY (album_id) REFERENCES custom_albums(id) ON DELETE CASCADE
    )
  `,

  // Per-session "skip" memory for the compare screen so a skipped duplicate
  // group doesn't reappear until the user re-enters the bundle. Pruned on
  // bundle re-entry and after 24h to keep the table tiny.
  compare_skips: `
    CREATE TABLE IF NOT EXISTS compare_skips (
      group_id TEXT PRIMARY KEY,
      skipped_at INTEGER NOT NULL
    )
  `,

  indexes: [
    'CREATE INDEX IF NOT EXISTS idx_assets_created ON assets(created_at)',
    'CREATE INDEX IF NOT EXISTS idx_assets_mlid ON assets(ml_id)',
    'CREATE INDEX IF NOT EXISTS idx_assets_screenshot ON assets(is_screenshot)',
    'CREATE INDEX IF NOT EXISTS idx_intents_asset ON intents(asset_id)',
    'CREATE INDEX IF NOT EXISTS idx_intents_action ON intents(action)',
    // Index for efficient duplicate detection
    'CREATE INDEX IF NOT EXISTS idx_assets_duplicates ON assets(size_bytes, width, height)',
    // Bundle detection indexes
    'CREATE INDEX IF NOT EXISTS idx_assets_blurry ON assets(is_blurry)',
    'CREATE INDEX IF NOT EXISTS idx_assets_burst ON assets(is_burst)',
    'CREATE INDEX IF NOT EXISTS idx_assets_whatsapp ON assets(is_whatsapp)',
    'CREATE INDEX IF NOT EXISTS idx_assets_large ON assets(size_bytes)',
    'CREATE INDEX IF NOT EXISTS idx_assets_video ON assets(is_video, duration_ms)',
    'CREATE INDEX IF NOT EXISTS idx_assets_hash ON assets(content_hash)',
    // Composite index: blur scanner paginates over un-scanned rows newest-first.
    'CREATE INDEX IF NOT EXISTS idx_assets_blur_scan ON assets(blur_scanned_at, created_at)',
    // Perceptual-hash scan paginates the same way and grouping queries hit the prefix.
    'CREATE INDEX IF NOT EXISTS idx_assets_phash_scan ON assets(phash_scanned_at, created_at)',
    'CREATE INDEX IF NOT EXISTS idx_assets_phash ON assets(phash)',
    // Album decision indexes
    'CREATE INDEX IF NOT EXISTS idx_asset_decisions_album ON asset_decisions(album_id)',
    'CREATE INDEX IF NOT EXISTS idx_asset_decisions_asset ON asset_decisions(asset_id)',
    'CREATE INDEX IF NOT EXISTS idx_album_progress_type ON album_progress(album_type)',
    // Undecided assets indexes for fast queries
    'CREATE INDEX IF NOT EXISTS idx_undecided_album_position ON undecided_assets(album_id, position)',
    'CREATE INDEX IF NOT EXISTS idx_undecided_created ON undecided_assets(created_at)',
    'CREATE INDEX IF NOT EXISTS idx_favorites_created ON favorites(created_at)',
    'CREATE INDEX IF NOT EXISTS idx_custom_albums_title ON custom_albums(title)',
    'CREATE INDEX IF NOT EXISTS idx_custom_album_items_album ON custom_album_items(album_id)',
    // Album membership indexes for fast lookups
    'CREATE INDEX IF NOT EXISTS idx_album_memberships_asset ON album_memberships(asset_id)',
    'CREATE INDEX IF NOT EXISTS idx_album_memberships_album ON album_memberships(album_id)',
    // Compare skips: pruning by skipped_at runs every bundle entry.
    'CREATE INDEX IF NOT EXISTS idx_compare_skips_skipped_at ON compare_skips(skipped_at)',
  ],
};
