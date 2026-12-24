const PATHS = {
  pin: 'M12 21.500c-4.500-5-7-8.300-7-11.700a7 7 0 0 1 14 0c0 3.400-2.500 6.700-7 11.700z M12 7a2.700 2.700 0 1 0 0 5.400A2.700 2.700 0 0 0 12 7z',
  next: 'M10 5l7 7-7 7',
  tool: 'M14.5 6.5a4.500 4.500 0 0 1 5.800-3l-3 3 .5 2.200 2.200.5 3-3a4.500 4.500 0 0 1-6 5.500L8 20.500a2.100 2.100 0 0 1-3-3l9-8.500a4.500 4.500 0 0 1 .5-2.500z',
  down: 'M5 9l7 7 7-7',
  sync: 'M4 12a8 8 0 0 1 14-5l2 2 M20 4v5h-5 M20 12a8 8 0 0 1-14 5l-2-2 M4 20v-5h5',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
  close: 'M6 6l12 12 M18 6L6 18',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M4 21c0-9 16-9 16 0',
  users: 'M9 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z M2 20c0-7 14-7 14 0 M16 5.5a3.5 3.5 0 0 1 0 6.5 M18.5 15c2 .8 3.5 2.500 3.500 5',
  key: 'M8 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M11 12l9-9 M16 7l3 3',
  list: 'M8 6h12 M8 12h12 M8 18h12 M4 6h.01 M4 12h.01 M4 18h.01',
  audit: 'M5 3h10l4 4v14H5z M9 12h6 M9 16h6 M9 8h3',
  plugin: 'M9 3v5 M15 3v5 M6 8h12v4a6 6 0 0 1-12 0z M12 18v4',
  exit: 'M10 4H5v16h5 M14 8l4 4-4 4 M18 12H9',
  cursor: 'M5 3l14 8-6 2-2 6z',
  draw: 'M4 8l8-4 8 5-3 10H7z M12 8.5v6 M9 11.5h6',
  edit: 'M6 6h12v12H6z M4 4h4v4H4z M16 4h4v4h-4z M4 16h4v4H4z M16 16h4v4h-4z',
  split: 'M4 5h16v14H4z M14 2l-4 20',
  undo: 'M9 5L4 10l5 5 M4 10h10a5 5 0 0 1 0 10h-3',
  redo: 'M15 5l5 5-5 5 M20 10H10a5 5 0 0 0 0 10h3',
  fit: 'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M16 16l5 5',
  file: 'M3 6h6l2 3h10v10H3z',
  bell: 'M6 17V11a6 6 0 0 1 12 0v6l2 1H4z M10 21h4',
  route: 'M5 20c0-6 14-6 14-12 M5 20a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z M19 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  erase: 'M9 20l-5-5L14 5l6 6-9 9z M9 20h11 M9 10l6 6',
  back: 'M14 5l-7 7 7 7',
};
export type IconName = keyof typeof PATHS;
export const Icon = ({ name }: { name: IconName }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
);
