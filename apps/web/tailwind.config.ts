import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['var(--font-display)', 'Georgia', 'serif'],
      },
      colors: {
        bg: 'var(--bg)',
        surface: 'var(--surface)',
        'surface-muted': 'var(--surface-muted)',
        border: 'var(--border)',
        fg: 'var(--fg)',
        'fg-muted': 'var(--fg-muted)',
        accent: 'var(--accent)',
        'accent-hover': 'var(--accent-hover)',
        'accent-soft': 'var(--accent-soft)',
        'accent-fg': 'var(--accent-fg)',
        status: {
          available: 'var(--status-available)',
          'available-soft': 'var(--status-available-soft)',
          booked: 'var(--status-booked)',
          'booked-soft': 'var(--status-booked-soft)',
          occupied: 'var(--status-occupied)',
          'occupied-soft': 'var(--status-occupied-soft)',
          blocked: 'var(--status-blocked)',
          'blocked-soft': 'var(--status-blocked-soft)',
          maintenance: 'var(--status-maintenance)',
          'maintenance-soft': 'var(--status-maintenance-soft)',
        },
      },
      borderRadius: {
        card: '0.875rem',
        control: '0.625rem',
      },
    },
  },
  plugins: [],
};

export default config;

