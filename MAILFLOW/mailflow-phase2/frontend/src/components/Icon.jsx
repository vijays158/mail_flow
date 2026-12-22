// Small inline SVG icon set (outline style, 24x24), so we need no icon library.
const PATHS = {
  dashboard: 'M3.75 3.75h6.5v6.5h-6.5zM13.75 3.75h6.5v6.5h-6.5zM3.75 13.75h6.5v6.5h-6.5zM13.75 13.75h6.5v6.5h-6.5z',
  users: 'M15 19.5v-1.25A3.25 3.25 0 0 0 11.75 15h-5.5A3.25 3.25 0 0 0 3 18.25v1.25M9 11.5a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5ZM21 19.5v-1.25a3.25 3.25 0 0 0-2.5-3.16M15.5 5.1a3.25 3.25 0 0 1 0 6.3',
  template: 'M5.25 3.75h13.5v16.5H5.25zM8.25 8.25h7.5M8.25 12h7.5M8.25 15.75h4.5',
  send: 'M4.5 12 3 4.5 21 12 3 19.5 4.5 12Zm0 0h7.5',
  logs: 'M8.25 6.75h11.25M8.25 12h11.25M8.25 17.25h11.25M4.5 6.75h.01M4.5 12h.01M4.5 17.25h.01',
  chart: 'M3.75 20.25h16.5M6.75 16.5V10.5M11.25 16.5V6.75M15.75 16.5v-4.5M20.25 16.5V8.25',
  logout: 'M15.75 8.25 19.5 12l-3.75 3.75M19.5 12H9M12.75 20.25h-6a1.5 1.5 0 0 1-1.5-1.5V5.25a1.5 1.5 0 0 1 1.5-1.5h6',
  menu: 'M3.75 6.75h16.5M3.75 12h16.5M3.75 17.25h16.5',
  close: 'M6 18 18 6M6 6l12 12',
  mail: 'M3.75 6.75A1.5 1.5 0 0 1 5.25 5.25h13.5a1.5 1.5 0 0 1 1.5 1.5v10.5a1.5 1.5 0 0 1-1.5 1.5H5.25a1.5 1.5 0 0 1-1.5-1.5V6.75Zm0 0L12 12.75l8.25-6',
  clock: 'M12 7.5V12l3 1.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  shield: 'M12 3 4.5 6v5.25c0 4.5 3.2 8.4 7.5 9.75 4.3-1.35 7.5-5.25 7.5-9.75V6L12 3Z',
  upload: 'M12 15.75V4.5m0 0L8.25 8.25M12 4.5l3.75 3.75M4.5 15.75v2.25a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-2.25',
  check: 'm4.5 12.75 4.5 4.5 10.5-10.5',
  arrowRight: 'M4.5 12h15m0 0-6-6m6 6-6 6',
};

export default function Icon({ name, className = 'h-5 w-5', strokeWidth = 1.75 }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
