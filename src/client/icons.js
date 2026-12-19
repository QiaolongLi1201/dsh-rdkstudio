/* Inline SVG icons (own artwork, 24px grid) used across the Workbench UI. */
const RdkIcons = (() => {
  const make = (paths, extra) => function Icon({ size = 18, strokeWidth = 1.8, ...rest }) {
    return React.createElement('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, ...rest }, ...paths.map((d, i) => React.createElement('path', { key: i, d })), ...(extra || []).map((attrs, i) => React.createElement(attrs.tag || 'circle', { key: 'x' + i, ...attrs.attrs })))
  }
  return {
    Flash: make(['M13 2 4.5 13.5H11L9.5 22 19 9.5h-6.5L13 2z']),
    Board: make(['M7 7h10v10H7z', 'M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4']),
    Desktop: make(['M3 5h18v11H3z', 'M8 21h8M12 16v5']),
    Terminal: make(['M4 6l5 5-5 5', 'M11 18h9', 'M3 3h18v18H3z']),
    Code: make(['m8 7-5 5 5 5', 'm16 7 5 5-5 5', 'm13 4-3 16']),
    Folder: make(['M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6z']),
    File: make(['M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6z', 'M14 3v6h6']),
    Sparkle: make(['M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z', 'M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z']),
    Send: make(['M22 2 11 13', 'M22 2l-7 20-4-9-9-4 20-7z']),
    Refresh: make(['M20 11a8 8 0 0 0-14.9-3M4 4v4h4', 'M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4']),
    Plus: make(['M12 5v14M5 12h14']),
    Trash: make(['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13', 'M10 11v6M14 11v6']),
    X: make(['M6 6l12 12M18 6 6 18']),
    Check: make(['m5 12 5 5L20 7']),
    ChevronRight: make(['m9 6 6 6-6 6']),
    ChevronLeft: make(['m15 6-6 6 6 6']),
    ChevronUp: make(['m6 15 6-6 6 6']),
    Play: make(['M7 4v16l13-8L7 4z']),
    Stop: make(['M6 6h12v12H6z']),
    Card: make(['M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z', 'M7 11h4M7 15h7']),
    Download: make(['M12 3v12', 'm7 10 5 5 5-5', 'M4 19h16']),
    Upload: make(['M12 21V9', 'm7 14 5-5 5 5', 'M4 5h16']),
    Wifi: make(['M2 9a16 16 0 0 1 20 0', 'M5.5 12.5a10.5 10.5 0 0 1 13 0', 'M9 16a5.5 5.5 0 0 1 6 0', 'M12 19.5h.01']),
    Eye: make(['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z']),
    Lock: make(['M6 11h12v10H6z', 'M8 11V7a4 4 0 0 1 8 0v4']),
    Copy: make(['M9 9h11v11H9z', 'M5 15H4V4h11v1']),
    Power: make(['M12 3v9', 'M6.3 6.3a8 8 0 1 0 11.4 0']),
    Info: make(['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 11v6M12 7.5h.01']),
    Cpu: make(['M8 8h8v8H8z', 'M5 10h3M5 14h3M16 10h3M16 14h3M10 5v3M14 5v3M10 16v3M14 16v3']),
    Image: make(['M3 5h18v14H3z', 'M3 15l5-5 4 4 3-3 6 6', 'M16 8.5h.01']),
    Key: make(['M14 6a4 4 0 1 1-3.5 5.9L4 18.4V21h3l1-1v-2h2l1-1.6A4 4 0 0 0 14 6z', 'M16.5 8.5h.01']),
    Home: make(['M4 11 12 4l8 7', 'M6 10v10h12V10']),
    Radar: make(['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 12 18 6', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z']),
  }
})()