import React from 'react';
import { CloudUpload, Folder, RefreshCw, Search } from 'lucide-react';
import { Glass } from './Glass';
import type { VideoFile } from '../../shared/types';
import { fileSize, isToday, shortDuration } from '../lib/format';

interface Props {
  intensity: number;
  clips: VideoFile[];
  filterQuery: string;
  filterChip: string;
  selectedClipId: string | null;
  videosFolder: string;
  scanning: boolean;
  onSelect: (id: string) => void;
  onSetFilterQuery: (q: string) => void;
  onSetFilterChip: (c: string) => void;
  onRevealInFinder: (path: string) => void;
  onRescan: () => void;
  onShowUploaded: (url: string) => void;
}

const DEFAULT_CHIPS = ['All', 'Today', 'Tagged'];

export function LibraryCard(props: Props): JSX.Element {
  const {
    intensity,
    clips,
    filterQuery,
    filterChip,
    selectedClipId,
    videosFolder,
    scanning,
    onSelect,
    onSetFilterQuery,
    onSetFilterChip,
    onRevealInFinder,
    onRescan,
    onShowUploaded
  } = props;

  const games = React.useMemo(() => {
    const set = new Set<string>();
    clips.forEach((c) => c.game && set.add(c.game));
    return Array.from(set).slice(0, 3);
  }, [clips]);

  const chips = React.useMemo(() => [...DEFAULT_CHIPS.slice(0, 2), ...games, 'Tagged'], [games]);

  const filtered = React.useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    return clips.filter((c) => {
      const matchesQuery =
        !q ||
        c.name.toLowerCase().includes(q) ||
        (c.game ?? '').toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q));
      if (!matchesQuery) return false;
      if (filterChip === 'All') return true;
      if (filterChip === 'Today') return isToday(c.modified);
      if (filterChip === 'Tagged') return c.tags.length > 0;
      return c.game === filterChip;
    });
  }, [clips, filterQuery, filterChip]);

  const totalBytes = filtered.reduce((sum, c) => sum + c.size, 0);

  return (
    <Glass
      intensity={intensity}
      style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', minHeight: 0 }}
    >
      <div style={{ padding: '16px 16px 10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div className="text-eyebrow">Library</div>
          <div style={{ display: 'flex', gap: 6, color: 'rgba(255,255,255,0.55)' }}>
            <button
              className="icon-btn"
              style={{ width: 22, height: 22, background: 'transparent' }}
              title="Rescan folder for new clips"
              onClick={onRescan}
              disabled={scanning}
            >
              <RefreshCw
                size={14}
                style={{ animation: scanning ? 'spin 1s linear infinite' : undefined }}
              />
            </button>
            <button
              className="icon-btn"
              style={{ width: 22, height: 22, background: 'transparent' }}
              title="Open clips folder"
              onClick={() => onRevealInFinder(videosFolder)}
            >
              <Folder size={14} />
            </button>
            <button
              className="icon-btn"
              style={{ width: 22, height: 22, background: 'transparent' }}
              title="Focus search"
              onClick={() => document.getElementById('library-search')?.focus()}
            >
              <Search size={14} />
            </button>
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 12px',
            background: 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 10
          }}
        >
          <Search size={12} style={{ color: 'rgba(255,255,255,0.55)', flexShrink: 0 }} />
          <input
            id="library-search"
            value={filterQuery}
            onChange={(e) => onSetFilterQuery(e.target.value)}
            placeholder="Search clips, tags, games"
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              fontSize: 12,
              color: 'rgba(255,255,255,0.85)'
            }}
          />
          <span
            style={{
              fontSize: 10,
              color: 'rgba(255,255,255,0.35)',
              fontFamily: '"JetBrains Mono", monospace'
            }}
          >
            ⌘K
          </span>
        </div>
      </div>

      <div
        style={{
          padding: '4px 10px 8px',
          display: 'flex',
          gap: 6,
          flexWrap: 'wrap',
          borderBottom: '1px solid rgba(255,255,255,0.06)'
        }}
      >
        {chips.map((chip) => {
          const active = chip === filterChip;
          return (
            <button
              key={chip}
              onClick={() => onSetFilterChip(chip)}
              style={{
                fontSize: 11,
                padding: '4px 10px',
                borderRadius: 99,
                background: active ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.06)',
                color: active ? '#000' : 'rgba(255,255,255,0.7)',
                fontWeight: active ? 600 : 500,
                letterSpacing: '0.01em',
                border: 'none',
                cursor: 'pointer'
              }}
            >
              {chip}
            </button>
          );
        })}
      </div>

      <div className="scroll-soft" style={{ flex: 1, overflow: 'auto', padding: '10px', minHeight: 0 }}>
        {filtered.length === 0 ? (
          <div
            style={{
              padding: '20px 12px',
              fontSize: 12,
              color: 'rgba(255,255,255,0.45)',
              textAlign: 'center'
            }}
          >
            No clips match.
          </div>
        ) : (
          filtered.map((c) => {
            const active = c.id === selectedClipId;
            return (
              <div
                key={c.id}
                onClick={() => onSelect(c.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onRevealInFinder(c.path);
                }}
                style={{
                  padding: '10px 12px',
                  marginBottom: 6,
                  borderRadius: 12,
                  background: active ? 'rgba(255,255,255,0.10)' : 'transparent',
                  border: active ? '1px solid rgba(255,255,255,0.14)' : '1px solid transparent',
                  position: 'relative',
                  cursor: 'pointer',
                  transition: 'background-color 80ms'
                }}
                onMouseEnter={(e) => {
                  if (!active) (e.currentTarget as HTMLDivElement).style.background = 'rgba(255,255,255,0.04)';
                }}
                onMouseLeave={(e) => {
                  if (!active) (e.currentTarget as HTMLDivElement).style.background = 'transparent';
                }}
              >
                {active && (
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      top: 14,
                      bottom: 14,
                      width: 3,
                      background: '#fff',
                      borderRadius: 3
                    }}
                  />
                )}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: active ? '#fff' : 'rgba(255,255,255,0.85)',
                      letterSpacing: '-0.01em',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {c.name.replace(/\.(mp4|mkv|avi|mov|webm|flv|wmv|m4v)$/i, '').replace('Replay ', '')}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 8, flexShrink: 0 }}>
                    {c.fireshareUrl && (
                      <button
                        className="icon-btn"
                        title="Uploaded to Fireshare. Click for the link."
                        aria-label="Uploaded to Fireshare"
                        style={{ width: 20, height: 20, borderRadius: 6, background: 'transparent' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onShowUploaded(c.fireshareUrl as string);
                        }}
                      >
                        <CloudUpload size={13} />
                      </button>
                    )}
                    {typeof c.duration === 'number' && c.duration > 0 && (
                      <div style={{ fontSize: 10, fontFamily: '"JetBrains Mono", monospace', color: 'rgba(255,255,255,0.55)' }}>
                        {shortDuration(c.duration)}
                      </div>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)', marginTop: 3, display: 'flex', gap: 8 }}>
                  <span>{c.game ?? 'Unknown'}</span>
                  <span>·</span>
                  <span>{fileSize(c.size)}</span>
                </div>
                {c.tags.length > 0 && (
                  <div style={{ display: 'flex', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
                    {c.tags.map((t) => (
                      <span
                        key={t}
                        style={{
                          fontSize: 9,
                          padding: '2px 7px',
                          borderRadius: 99,
                          background: 'rgba(255,255,255,0.08)',
                          color: 'rgba(255,255,255,0.7)',
                          textTransform: 'uppercase',
                          letterSpacing: '0.08em',
                          fontWeight: 600
                        }}
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div
        style={{
          padding: '10px 14px',
          borderTop: '1px solid rgba(255,255,255,0.06)',
          fontSize: 10,
          color: 'rgba(255,255,255,0.45)',
          display: 'flex',
          justifyContent: 'space-between',
          gap: 8
        }}
      >
        <span>
          {filtered.length} clip{filtered.length === 1 ? '' : 's'} · {fileSize(totalBytes)}
        </span>
        <span
          style={{
            fontFamily: '"JetBrains Mono", monospace',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            maxWidth: '60%',
            textAlign: 'right'
          }}
          title={videosFolder}
        >
          {videosFolder}
        </span>
      </div>
    </Glass>
  );
}
