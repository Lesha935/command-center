// Command Center — Custom Crisp Vector SVG Icon Pack (100% offline, zero OS emojis)
(() => {
  const PATHS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V19a1.5 1.5 0 0 0 1.5 1.5H10v-5.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5.5h3.5A1.5 1.5 0 0 0 19 19V9.5"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 15.5-5-5a1.5 1.5 0 0 0-2.1 0L6.5 18"/>',
    monitor: '<rect x="3" y="3.5" width="18" height="17" rx="3"/><path d="M7.5 15.5v-3.5"/><path d="M12 15.5v-7"/><path d="M16.5 15.5v-5"/>',
    clapper: '<rect x="3" y="5" width="18" height="15" rx="2.5"/><path d="M3 9.5h18"/><path d="m7.5 5 2 4.5"/><path d="m13 5 2 4.5"/>',
    brain: '<path d="M9.5 4.5a2.8 2.8 0 0 0-2.6 3.8A3 3 0 0 0 5 11.2a3 3 0 0 0 1.2 2.4A2.9 2.9 0 0 0 9 18.5h1.5V4.5H9.5Z"/><path d="M14.5 4.5a2.8 2.8 0 0 1 2.6 3.8 3 3 0 0 1 1.9 2.9 3 3 0 0 1-1.2 2.4 2.9 2.9 0 0 1-2.8 4.9h-1.5V4.5h1Z"/><path d="M12 4.5v14"/>',
    gamepad: '<rect x="2.5" y="7" width="19" height="10.5" rx="5"/><path d="M7 10.5v3.5"/><path d="M5.25 12.25h3.5"/><circle cx="15.5" cy="11.2" r="0.85" fill="currentColor" stroke="none"/><circle cx="17.8" cy="13.2" r="0.85" fill="currentColor" stroke="none"/>',
    note: '<path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5l-5-5Z"/><path d="M14 3.5v5h5"/><path d="M8.5 12.5h7"/><path d="M8.5 16h4.5"/>',
    sound: '<path d="M11 5.5 6.5 9H3.5v6h3l4.5 3.5v-13Z"/><path d="M15.2 9.2a4 4 0 0 1 0 5.6"/><path d="M18.2 6.8a7.4 7.4 0 0 1 0 10.4"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.2a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.2a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.2a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.2a1.6 1.6 0 0 0-1.4 1Z"/>',

    sparkles: '<path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z"/><path d="M19.5 16.5v3"/><path d="M18 18h3"/><path d="M5.5 4.5v2"/><path d="M4.5 5.5h2"/>',
    rocket: '<path d="M14.5 3.5c3.2 0 6 .8 6 6 0 4-3.8 7.5-7.5 9.2l-3.7-3.7C11 11.3 14.5 7.5 14.5 3.5Z"/><path d="M9.3 15 6 15.8l2.2 2.2.8-3.3"/><circle cx="15" cy="9" r="1.4"/><path d="m5 19 2.2-2.2"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M3.5 9.5h17"/><path d="M8.5 14h2"/><path d="M13.5 14h2"/>',
    snow: '<path d="M12 2.5v19"/><path d="M3.8 7.2 20.2 16.8"/><path d="M20.2 7.2 3.8 16.8"/><path d="m9.5 4.5 2.5 2 2.5-2"/><path d="m9.5 19.5 2.5-2 2.5 2"/>',
    brush: '<path d="m19.5 4.5-6.5 6.5"/><path d="M10.5 11.5c-2.5-.5-5 1.2-6 4 2.8.8 5.2 1.8 7.5 3.5 2-2.5 2.8-5.5 1-7.5l-2.5 0Z"/>',
    eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.7"/>',
    warn: '<path d="M12 3.5 2.8 19.5h18.4L12 3.5Z"/><path d="M12 9.5v4.5"/><circle cx="12" cy="16.8" r="0.8" fill="currentColor" stroke="none"/>',
    dice: '<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><circle cx="8.5" cy="8.5" r="1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="8.5" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="8.5" cy="15.5" r="1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="15.5" r="1" fill="currentColor" stroke="none"/>',
    scissors: '<circle cx="6.5" cy="7" r="2.5"/><circle cx="6.5" cy="17" r="2.5"/><path d="m20 4.5-11.5 9"/><path d="m20 19.5-11.5-9"/>',
    clipboard: '<rect x="5" y="4.5" width="14" height="16" rx="2.2"/><path d="M9 3h6a1 1 0 0 1 1 1v2H8V4a1 1 0 0 1 1-1Z"/><path d="M9 11h6"/><path d="M9 15h4.5"/>',
    flame: '<path d="M12 3c2.5 3 5.5 6 5.5 10a5.5 5.5 0 0 1-11 0c0-2.5 1.3-4.6 2.8-6 .2 1.8 1 2.7 1.7 3 .5-2 .6-4.5 1-7Z"/>',
    save: '<path d="M5 3.5h11l3 3v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-15Z"/><path d="M8.5 3.5V9h6V3.5"/><rect x="8.5" y="13.5" width="7" height="7" rx="1"/>',
    bolt: '<path d="M13 2.5 5 13h6l-1 8.5L19 11h-6l0-8.5Z"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>',
    folderOpen: '<path d="M3 8a2 2 0 0 1 2-2h4l2 2h7.5a2 2 0 0 1 2 2"/><path d="M3 18.5 5.2 11h16l-2.1 7.5H3Z"/>',
    books: '<path d="M4.5 5.5h4v14h-4z"/><path d="M9.5 4.5h4v15h-4z"/><path d="m14.8 6 3.7-1 2.5 13.5-3.7 1Z"/>',
    chat: '<path d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H9l-4.5 3.5V17H4a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 4 5.5Z"/>',
    inbox: '<path d="M3.5 13h4.5l1.5 2.5h5L16 13h4.5"/><path d="M5 4.5h14l1.5 8.5v5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-5L5 4.5Z"/>',
    ban: '<circle cx="12" cy="12" r="8.5"/><path d="m6.2 6.2 11.6 11.6"/>',
    timer: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9.5v4l2.5 1.5"/><path d="M9.5 2.5h5"/><path d="M12 2.5v3"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4.5v4h-4"/>',
    smile: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14a4 4 0 0 0 7 0"/><circle cx="9.2" cy="9.8" r="0.8" fill="currentColor" stroke="none"/><circle cx="14.8" cy="9.8" r="0.8" fill="currentColor" stroke="none"/>',
    galaxy: '<circle cx="12" cy="12" r="2.2"/><path d="M4.2 15.5c2.2 3.2 8.2 3.3 12.6.2s6.1-7.8 3.8-10.9c-2.2-3.2-8.2-3.3-12.6-.2"/><path d="M6.5 5.5v1.5"/><path d="M18.5 17.5v1.5"/>',
    cityNight: '<path d="M3.5 20.5v-10h5v10"/><path d="M8.5 20.5v-14h7v14"/><path d="M15.5 20.5v-8h5v8"/><path d="M11 9.5h2"/><path d="M11 13h2"/><path d="M18 4a2.2 2.2 0 1 0 0 4.4"/>',
    pine: '<path d="m12 3 4.8 6.5h-2.5L18 15h-3.2l2.2 4H7l2.2-4H6l3.7-5.5H7.2L12 3Z"/><path d="M12 19v2.5"/>',
    desktop: '<rect x="3" y="4" width="18" height="12.5" rx="2"/><path d="M8 20h8"/><path d="M12 16.5V20"/>',
    phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
    trash: '<path d="M4 6.5h16"/><path d="M9.5 6.5v-2h5v2"/><path d="M6.5 6.5l1 13a1.5 1.5 0 0 0 1.5 1.4h6a1.5 1.5 0 0 0 1.5-1.4l1-13"/><path d="M10 11v5.5"/><path d="M14 11v5.5"/>',
    cube: '<path d="m12 2.8 8 4.6v9.2l-8 4.6-8-4.6V7.4l8-4.6Z"/><path d="m4 7.4 8 4.6 8-4.6"/><path d="M12 12v9.2"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.8 12h16.4"/><path d="M12 3.5a12.5 12.5 0 0 1 0 17"/><path d="M12 3.5a12.5 12.5 0 0 0 0 17"/>',
    bell: '<path d="M6 10a6 6 0 1 1 12 0c0 4 1.5 6 1.5 6h-15S6 14 6 10Z"/><path d="M10 19a2.2 2.2 0 0 0 4 0"/>',
    bellOff: '<path d="M3.5 3.5 20.5 20.5"/><path d="M8.5 5.2A6 6 0 0 1 18 10c0 2.5.6 4.2 1.1 5.2"/><path d="M6 10c0 4-1.5 6-1.5 6H15"/><path d="M10 19a2.2 2.2 0 0 0 4 0"/>',
    rain: '<path d="M6.5 14a3.5 3.5 0 0 1 .4-7A5 5 0 0 1 16.6 6a3.6 3.6 0 0 1 .9 7H6.5Z"/><path d="m8.5 17-1 3"/><path d="m12.5 17-1 3"/><path d="m16.5 17-1 3"/>',
    coffee: '<path d="M4.5 9h12v5.5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5V9Z"/><path d="M16.5 10.5H18a2.5 2.5 0 0 1 0 5h-1.5"/><path d="M8.5 4.5v2"/><path d="M12.5 4.5v2"/>',
    dotOk: '<circle cx="12" cy="12" r="9"/>',
    move: '<path d="M12 3.5v17"/><path d="M3.5 12h17"/><path d="m9.5 6 2.5-2.5L14.5 6"/><path d="m9.5 18 2.5 2.5 2.5-2.5"/><path d="m6 9.5-2.5 2.5L6 14.5"/><path d="m18 9.5 2.5 2.5-2.5 2.5"/>',
    hourglass: '<path d="M6.5 3.5h11"/><path d="M6.5 20.5h11"/><path d="M7.5 3.5c0 4.5 4.5 6 4.5 8.5s-4.5 4-4.5 8.5"/><path d="M16.5 3.5c0 4.5-4.5 6-4.5 8.5s4.5 4 4.5 8.5"/>',
    moon: '<path d="M18.5 14.5A7 7 0 0 1 9.5 5.5a7.5 7.5 0 1 0 9 9Z"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/>',
    close: '<path d="M6 6l12 12"/><path d="M18 6 6 18"/>',
    music: '<path d="M9 17.5V6l10-2v11.5"/><circle cx="7" cy="17.5" r="2.2"/><circle cx="17" cy="15.5" r="2.2"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    alarm: '<circle cx="12" cy="13" r="7"/><path d="M12 9.5v3.5l2 1.5"/><path d="m4.5 6.5 3-2.5"/><path d="m19.5 6.5-3-2.5"/>',
    film: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M7.5 4.5v15"/><path d="M16.5 4.5v15"/><path d="M3 10h4.5"/><path d="M3 14h4.5"/><path d="M16.5 10H21"/><path d="M16.5 14H21"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    star: '<path d="m12 3 2.7 5.5 6 .9-4.4 4.2 1 6L12 16.7 6.7 19.6l1-6L3.3 9.4l6-.9L12 3Z"/>',
    antenna: '<path d="M12 12v8.5"/><circle cx="12" cy="10.5" r="1.4"/><path d="M8.5 7.5a5 5 0 0 0 0 6"/><path d="M15.5 7.5a5 5 0 0 1 0 6"/><path d="M5.5 5a9 9 0 0 0 0 11"/><path d="M18.5 5a9 9 0 0 1 0 11"/>',
    satellite: '<path d="m13 7 4 4-6 6-4-4 6-6Z"/><path d="m5 10 3 3"/><path d="m16 11 3 3"/><path d="m3 8 4-4 3 3-4 4Z"/><path d="m14 19 4-4 3 3-4 4Z"/>',
    orbit: '<circle cx="12" cy="12" r="4"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(-22 12 12)"/>',
    train: '<rect x="5" y="3.5" width="14" height="13.5" rx="3"/><path d="M5 11.5h14"/><path d="M8.5 17 6.5 20.5"/><path d="m15.5 17 2 3.5"/><circle cx="9" cy="14.2" r="0.8" fill="currentColor" stroke="none"/><circle cx="15" cy="14.2" r="0.8" fill="currentColor" stroke="none"/>',
    car: '<path d="M4.5 14.5 6 9.5a2 2 0 0 1 1.9-1.5h8.2A2 2 0 0 1 18 9.5l1.5 5"/><rect x="3.5" y="13.5" width="17" height="5" rx="1.5"/><circle cx="7.5" cy="18.5" r="1.6"/><circle cx="16.5" cy="18.5" r="1.6"/>',
    window: '<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M12 3.5v17"/><path d="M4 12h16"/>',
    mountain: '<path d="m2.5 19 6.8-11 4.2 6.5 2.5-3.8L21.5 19H2.5Z"/>',
    wave: '<path d="M2.5 12c2.5-4 5-4 7.5 0s5 4 7.5 0 2.8-2 4-1"/>',
    footprints: '<ellipse cx="8.5" cy="15" rx="2" ry="3.3"/><ellipse cx="15.5" cy="9" rx="2" ry="3.3"/><circle cx="8.5" cy="9.8" r="1.1"/><circle cx="15.5" cy="14.5" r="1.1"/>',
    candle: '<path d="M12 3c1.5 1.8 2 2.8 2 3.8a2 2 0 1 1-4 0c0-1 .5-2 2-3.8Z"/><rect x="9" y="10.5" width="6" height="10" rx="1.2"/>',
    anchor: '<circle cx="12" cy="5.5" r="2"/><path d="M12 7.5v13"/><path d="M6.5 13a5.5 5.5 0 0 0 11 0"/><path d="M8.5 10.5h7"/>',
    ship: '<path d="M4 15.5 12 19l8-3.5"/><path d="M6 15V9.5h12V15"/><path d="M10 9.5V5.5h4v4"/>',
    plane: '<path d="M2.5 15.5 21 9l-2 3.2-10 4.8-3.5-.8-3-.7Z"/><path d="m11 12.2-3.5-4.7 2.2-.5 5.5 3.6"/>',
    edit: '<path d="M15.5 4.5 19.5 8.5 8.5 19.5H4.5v-4l11-11Z"/>',
    pause: '<rect x="6.5" y="4.5" width="3.8" height="15" rx="1"/><rect x="13.7" y="4.5" width="3.8" height="15" rx="1"/>',
    palette: '<circle cx="12" cy="12" r="8.5"/><circle cx="9" cy="9.5" r="1" fill="currentColor" stroke="none"/><circle cx="14.5" cy="8.5" r="1" fill="currentColor" stroke="none"/><circle cx="16" cy="13.5" r="1" fill="currentColor" stroke="none"/><circle cx="10.5" cy="15.5" r="1.2" fill="currentColor" stroke="none"/>',

    pixel: '<rect x="4" y="4" width="6" height="6" rx="0.8"/><rect x="14" y="4" width="6" height="6" rx="0.8"/><rect x="4" y="14" width="6" height="6" rx="0.8"/><rect x="14" y="14" width="6" height="6" rx="0.8" fill="currentColor" stroke="none"/>',
    play: '<path d="M7.5 5.2v13.6L18.5 12 7.5 5.2Z"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    thermometer: '<path d="M14 14.04V5a2 2 0 1 0-4 0v9.04a4 4 0 1 0 4 0Z"/><path d="M12 11v5.5"/><circle cx="12" cy="17.5" r="1.2" fill="currentColor" stroke="none"/>',
    cpu: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/><rect x="10" y="10" width="4" height="4" rx="0.6"/><path d="M9.5 3.5v3"/><path d="M14.5 3.5v3"/><path d="M9.5 17.5v3"/><path d="M14.5 17.5v3"/><path d="M3.5 9.5h3"/><path d="M3.5 14.5h3"/><path d="M17.5 9.5h3"/><path d="M17.5 14.5h3"/>',
    memory: '<rect x="3" y="7.5" width="18" height="9" rx="1.6"/><path d="M7.5 10.5v3"/><path d="M12 10.5v3"/><path d="M16.5 10.5v3"/><path d="M7 16.5v2"/><path d="M12 16.5v2"/><path d="M17 16.5v2"/>',
    disk: '<rect x="4" y="4.5" width="16" height="15" rx="2.5"/><path d="M4 14h16"/><circle cx="8" cy="16.8" r="0.9" fill="currentColor" stroke="none"/><path d="M11.5 16.8h4.5"/>',
    pin: '<path d="M9 4.5h6l-1 5 3.5 3.5v1.5h-11V13L10 9.5l-1-5Z"/><path d="M12 14.5V21"/>',
    undo: '<path d="M4.5 9H14a5 5 0 0 1 0 10h-3"/><path d="M8.5 5 4.5 9l4 4"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    shield: '<path d="M12 3.2 4.8 6.3v5.4c0 4.6 3.1 7.8 7.2 9.1 4.1-1.3 7.2-4.5 7.2-9.1V6.3L12 3.2Z"/>',
    check: '<path d="m5.2 12.6 4.4 4.4L18.8 7.2"/>',
    command: '<path d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3Z"/>',
    keyboard: '<rect x="2.8" y="6" width="18.4" height="12" rx="2.4"/><path d="M6.5 10h1"/><path d="M10 10h1"/><path d="M13.5 10h1"/><path d="M17 10h.5"/><path d="M7.5 14h9"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11.2v4.8"/><circle cx="12" cy="8.1" r="0.85" fill="currentColor" stroke="none"/>',
    help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 0 1 4.9.8c0 1.6-2.5 2.1-2.5 3.6"/><circle cx="12" cy="16.9" r="0.85" fill="currentColor" stroke="none"/>',
    sliders: '<path d="M4 6.5h9.5"/><path d="M17.5 6.5H20"/><circle cx="15.5" cy="6.5" r="2"/><path d="M4 12h3.5"/><path d="M11.5 12H20"/><circle cx="9.5" cy="12" r="2"/><path d="M4 17.5h11.5"/><path d="M19.5 17.5H20"/><circle cx="17.5" cy="17.5" r="2"/>',
    layers: '<path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8 12 3.5Z"/><path d="m3.5 12 8.5 4.5 8.5-4.5"/><path d="m3.5 16 8.5 4.5 8.5-4.5"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3"/>',
    power: '<path d="M12 3.5v8"/><path d="M7.2 6.8a7.5 7.5 0 1 0 9.6 0"/>',
    expand: '<path d="M14.5 4.5h5v5"/><path d="M9.5 19.5h-5v-5"/><path d="m19.5 4.5-5.8 5.8"/><path d="m4.5 19.5 5.8-5.8"/>',
    collapse: '<path d="M14 9.5h5.5V4"/><path d="M10 14.5H4.5V20"/><path d="m19.5 4-5.5 5.5"/><path d="m4.5 20 5.5-5.5"/>',
    chevronLeft: '<path d="m15 6-6 6 6 6"/>',
    chevronRight: '<path d="m9 6 6 6-6 6"/>',
    arrowLeft: '<path d="M19 12H5"/><path d="m11 6-6 6 6 6"/>',
    arrowRight: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
    grid: '<rect x="4" y="4" width="6.8" height="6.8" rx="1.6"/><rect x="13.2" y="4" width="6.8" height="6.8" rx="1.6"/><rect x="4" y="13.2" width="6.8" height="6.8" rx="1.6"/><rect x="13.2" y="13.2" width="6.8" height="6.8" rx="1.6"/>',
    video: '<rect x="3.5" y="6.5" width="12.5" height="11" rx="2.2"/><path d="m16 10 4.5-2.5v9L16 14"/>',
    activity: '<path d="M3 12h4l2.5-7 5 14L17 12h4"/>',
  };

  // Map every single emoji used in Command Center to our custom crisp SVG icon
  const EMOJI_MAP = {
    "🏠": ["home"],
    "🖼️": ["image"], "🖼": ["image"],
    "📊": ["monitor"],
    "🎬": ["clapper"],
    "🧠": ["brain"],
    "🎮": ["gamepad"], "🕹️": ["gamepad"], "🕹": ["gamepad"],
    "📝": ["note"],
    "🔊": ["sound"],
    "⚙️": ["settings"], "⚙": ["settings"],
    "✨": ["sparkles", "cc-ico-live"],
    "🚀": ["rocket"],
    "📅": ["calendar"],
    "❄️": ["snow"], "❄": ["snow"], "🌨️": ["snow"], "🌨": ["snow"],
    "🧹": ["brush"],
    "👁️": ["eye"], "👁": ["eye"],
    "⚠️": ["warn", "cc-ico-warn"], "⚠": ["warn", "cc-ico-warn"],
    "🎲": ["dice"],
    "✂️": ["scissors"], "✂": ["scissors"],
    "📋": ["clipboard"],
    "🔥": ["flame"],
    "💾": ["save"],
    "⚡": ["bolt"],
    "📁": ["folder"],
    "📂": ["folderOpen"],
    "📚": ["books"],
    "💬": ["chat"],
    "📥": ["inbox"],
    "🚫": ["ban", "cc-ico-danger"],
    "⏱️": ["timer"], "⏱": ["timer"],
    "🔄": ["refresh"],
    "😂": ["smile"],
    "🌌": ["galaxy"],
    "🌃": ["cityNight"], "🌆": ["cityNight"], "🏢": ["cityNight"],
    "🎄": ["pine"], "🌲": ["pine"],
    "🖥️": ["desktop"], "🖥": ["desktop"],
    "📱": ["phone"],
    "🗑️": ["trash"], "🗑": ["trash"],
    "🧊": ["cube"],
    "🎯": ["target"],
    "🌐": ["globe"],
    "🔔": ["bell"],
    "🔕": ["bellOff"],
    "🌧️": ["rain"], "🌧": ["rain"],
    "☕": ["coffee"],
    "🟢": ["dotOk", "cc-ico-dot-ok"],
    "✥": ["move"],
    "⏳": ["hourglass"],
    "🌙": ["moon"], "🌕": ["moon"],
    "🔒": ["lock"],
    "✖️": ["close"], "✖": ["close"],
    "🎵": ["music"],
    "➕": ["plus"],
    "⏰": ["alarm"],
    "🎞️": ["film"], "🎞": ["film"],
    "🔎": ["search"], "⌕": ["search"],
    "⭐": ["star"],
    "📡": ["antenna"],
    "🛰️": ["satellite"], "🛰": ["satellite"],
    "🕳️": ["orbit"], "🕳": ["orbit"],
    "🚆": ["train"], "🚇": ["train"], "🚊": ["train"],
    "🚢": ["ship"],
    "✈️": ["plane"], "✈": ["plane"],
    "🚗": ["car"],
    "🪟": ["window"],
    "🕯️": ["candle"], "🕯": ["candle"],
    "🌊": ["wave"],
    "🏔️": ["mountain"], "🏔": ["mountain"],
    "👣": ["footprints"],
    "✎": ["edit"],
    "⏸️": ["pause"], "⏸": ["pause"],
    "▶️": ["play"], "▶": ["play"],
    "■": ["stop"],
    "↺": ["undo"],
    "↻": ["refresh"],
    "⤢": ["expand"],
    "⤡": ["collapse"],
    "〰️": ["wave"], "〰": ["wave"],
    "🎨": ["palette"],
  };

  // Build single sorted regex (longest first so emoji+FE0F always matches cleanly)
  const keys = Object.keys(EMOJI_MAP).sort((a, b) => b.length - a.length);
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const EMOJI_RE = new RegExp(keys.map(escRe).join("|"), "g");

  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "SELECT", "OPTION", "CODE", "PRE", "SVG", "TITLE"]);

  function createSvgEl(name, extraCls) {
    const body = PATHS[name];
    if (!body) return null;
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", `cc-ico${extraCls ? " " + extraCls : ""}`);
    svg.innerHTML = body;
    return svg;
  }

  function svgMarkup(name, extraCls = "") {
    const body = PATHS[name];
    if (!body) return "";
    const safeCls = String(extraCls || "").replace(/["<>]/g, "").trim();
    return `<svg class="cc-ico${safeCls ? " " + safeCls : ""}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  }

  function hydrateIconEl(el) {
    if (!el || el.nodeType !== 1 || !el.dataset || !el.dataset.icon) return;
    const name = el.dataset.icon;
    if (el.dataset.iconHydrated === name) return;
    const svg = createSvgEl(name, "cc-ico-only");
    if (!svg) return;
    el.innerHTML = "";
    el.appendChild(svg);
    el.dataset.iconHydrated = name;
  }

  function hydrateDataIcons(root = document) {
    if (!root) return;
    if (root.nodeType === 1 && root.hasAttribute("data-icon")) {
      hydrateIconEl(root);
    }
    if (typeof root.querySelectorAll === "function") {
      root.querySelectorAll("[data-icon]").forEach(hydrateIconEl);
    }
  }

  function shouldSkipNode(node) {
    let p = node.parentNode;
    while (p && p.nodeType === 1) {
      const tag = p.tagName ? p.tagName.toUpperCase() : "";
      if (SKIP_TAGS.has(tag) || p.dataset?.noIconReplace === "1") return true;
      p = p.parentNode;
    }
    return false;
  }

  function replaceTextNode(textNode) {
    const val = textNode.nodeValue;
    if (!val || val.length > 600) return;
    EMOJI_RE.lastIndex = 0;
    if (!EMOJI_RE.test(val)) return;
    EMOJI_RE.lastIndex = 0;
    if (shouldSkipNode(textNode)) return;

    const parent = textNode.parentNode;
    if (!parent) return;

    const frag = document.createDocumentFragment();
    let lastIdx = 0;
    let match;
    while ((match = EMOJI_RE.exec(val)) !== null) {
      if (match.index > lastIdx) {
        frag.appendChild(document.createTextNode(val.slice(lastIdx, match.index)));
      }
      const token = match[0];
      const [name, tint] = EMOJI_MAP[token] || [];
      if (name && PATHS[name]) {
        const after = val.slice(match.index + token.length);
        const before = val.slice(0, match.index);
        const onlyGlyph = !before.trim() && !after.trim();
        const trailOnly = Boolean(before.trim()) && !after.trim();
        const cls = [tint || "", onlyGlyph ? "cc-ico-only" : (trailOnly ? "cc-ico-trail" : "cc-ico-inline")].filter(Boolean).join(" ");
        const svg = createSvgEl(name, cls);
        if (svg) frag.appendChild(svg);
        // Swallow a single immediate space after an inline emoji so custom SVG spacing stays crisp
        if (!onlyGlyph && after.startsWith(" ")) {
          lastIdx = match.index + token.length + 1;
          EMOJI_RE.lastIndex = lastIdx;
          continue;
        }
      } else {
        frag.appendChild(document.createTextNode(token));
      }
      lastIdx = match.index + token.length;
    }
    if (lastIdx < val.length) {
      frag.appendChild(document.createTextNode(val.slice(lastIdx)));
    }
    parent.replaceChild(frag, textNode);
  }

  let observing = false;
  let pending = false;
  let pendingFull = false;
  const pendingRoots = new Set();

  function replaceAll(root = document.body) {
    if (!root) return;
    if (root.nodeType === 3) {
      if (root.parentNode) replaceTextNode(root);
      return;
    }
    if (root.nodeType === 1) {
      const tag = root.tagName ? root.tagName.toUpperCase() : "";
      if (SKIP_TAGS.has(tag) || root.dataset?.noIconReplace === "1") return;
      hydrateDataIcons(root);
    } else if (root.nodeType === 9) {
      hydrateDataIcons(root);
    }
    const walkRoot = root.nodeType === 9 ? root.body : root;
    if (!walkRoot) return;
    const walker = document.createTreeWalker(walkRoot, NodeFilter.SHOW_TEXT, null);
    const nodes = [];
    let cur;
    while ((cur = walker.nextNode())) {
      const val = cur.nodeValue;
      if (!val || val.length > 600) continue;
      EMOJI_RE.lastIndex = 0;
      if (EMOJI_RE.test(val)) nodes.push(cur);
    }
    for (const n of nodes) {
      if (n.parentNode) replaceTextNode(n);
    }
  }

  function flushPending() {
    pending = false;
    if (pendingFull) {
      pendingFull = false;
      pendingRoots.clear();
      replaceAll(document.body);
      return;
    }
    const roots = Array.from(pendingRoots);
    pendingRoots.clear();
    for (const r of roots) {
      if (r && r.isConnected) replaceAll(r);
    }
  }

  function scheduleTarget(node) {
    if (!node) return;
    if (node.nodeType === 1 && node.classList && node.classList.contains("cc-ico")) return;
    if (pendingFull) return;
    pendingRoots.add(node);
    if (pendingRoots.size > 40) {
      pendingFull = true;
      pendingRoots.clear();
    }
    if (pending) return;
    pending = true;
    requestAnimationFrame(flushPending);
  }

  function installObserver() {
    if (observing || !document.body || typeof MutationObserver !== "function") return;
    observing = true;
    const obs = new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === "childList") {
          for (const n of m.addedNodes) {
            if (n.nodeType === 1 || n.nodeType === 3) scheduleTarget(n);
          }
        } else if (m.type === "characterData") {
          scheduleTarget(m.target);
        } else if (m.type === "attributes" && m.attributeName === "data-icon") {
          hydrateIconEl(m.target);
        }
      }
    });
    obs.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["data-icon"],
    });
  }

  window.CC_ICONS = {
    svg: svgMarkup,
    has: (name) => Boolean(PATHS[name]),
    names: () => Object.keys(PATHS),
    replace: replaceAll,
    hydrate: hydrateDataIcons,
    installObserver,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      hydrateDataIcons(document);
      replaceAll(document.body);
      installObserver();
    });
  } else {
    hydrateDataIcons(document);
    replaceAll(document.body);
    installObserver();
  }
})();
