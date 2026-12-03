// Colours point at the Liquid Glass tokens in src/styles.css, so pages and
// the shell share one palette.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: 'var(--ink)',
        muted: 'var(--muted)',
        subtle: 'var(--subtle)',
        line: 'var(--stroke)',
        'line-strong': 'var(--stroke-strong)',
        violet: { DEFAULT: 'var(--violet)', bright: 'var(--violet-bright)' },
        danger: 'var(--danger)',
      },
      fontFamily: {
        display: ['Manrope', 'Inter', 'sans-serif'],
        mono: ['"DM Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
