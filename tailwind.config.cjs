/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/**/*.{html,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Tight"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace']
      },
      colors: {
        traffic: {
          red: '#ff5f57',
          yellow: '#febc2e',
          green: '#28c840'
        },
        track: {
          desktop: '#9bb0ff',
          mic: '#a3ffd1',
          discord: '#ffb86c',
          game: '#ff8ad8'
        },
        meter: {
          good: '#46d77e',
          warn: '#ffd24a',
          peak: '#ff5f57'
        }
      },
      borderRadius: {
        glass: '18px',
        transport: '14px',
        row: '12px',
        pill: '10px'
      },
      boxShadow: {
        glass: '0 30px 60px -20px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.08)',
        thumb: '0 2px 6px rgba(0,0,0,0.4)',
        playhead: '0 0 12px rgba(255,255,255,0.8)'
      },
      letterSpacing: {
        tightish: '-0.01em',
        eyebrow: '0.18em',
        meta: '0.05em'
      }
    }
  },
  plugins: []
};
