import React from 'react';

// Aurora procedural backdrop. Pure SVG, no external assets.
export function Wallpaper(): JSX.Element {
  return (
    <svg
      viewBox="0 0 1600 1000"
      preserveAspectRatio="xMidYMid slice"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
      aria-hidden
    >
      <defs>
        <radialGradient id="wp-base" cx="50%" cy="35%" r="85%">
          <stop offset="0" stopColor="#161827" />
          <stop offset="0.55" stopColor="#0a0b14" />
          <stop offset="1" stopColor="#04040a" />
        </radialGradient>
        <radialGradient id="wp-1" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#3a4a6a" stopOpacity="0.42" />
          <stop offset="1" stopColor="#3a4a6a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wp-2" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#5a4972" stopOpacity="0.32" />
          <stop offset="1" stopColor="#5a4972" stopOpacity="0" />
        </radialGradient>
        <filter id="wp-blur">
          <feGaussianBlur stdDeviation="80" />
        </filter>
      </defs>
      <rect width="1600" height="1000" fill="url(#wp-base)" />
      <g filter="url(#wp-blur)">
        <ellipse cx="320" cy="260" rx="520" ry="380" fill="url(#wp-1)" />
        <ellipse cx="1260" cy="780" rx="540" ry="380" fill="url(#wp-2)" />
      </g>
    </svg>
  );
}
