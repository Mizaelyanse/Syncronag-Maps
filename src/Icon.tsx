const PATHS = {
  cursor: 'M5 3l14 8-6 2-2 6z',
  draw: 'M4 8l8-4 8 5-3 10H7z M12 8.5v6 M9 11.5h6',
  edit: 'M6 6h12v12H6z M4 4h4v4H4z M16 4h4v4h-4z M4 16h4v4H4z M16 16h4v4h-4z',
  split: 'M4 5h16v14H4z M14 2l-4 20',
  undo: 'M9 5L4 10l5 5 M4 10h10a5 5 0 0 1 0 10h-3',
  redo: 'M15 5l5 5-5 5 M20 10H10a5 5 0 0 0 0 10h3',
  fit: 'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M16 16l5 5',
  file: 'M3 6h6l2 3h10v10H3z',
  back: 'M14 5l-7 7 7 7',
};
export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
);
