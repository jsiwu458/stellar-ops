/* Deep-space objects: escaping spacecraft and the nearest stars. */
(function (global) {
  'use strict';
  const D2R = Math.PI / 180;
  const EPS = 23.4393 * D2R;
  const AU_PER_LY = 63241.077;
  const KMS_PER_AUYR = 4.740470;   // 1 AU/yr = 4.74 km/s

  // Equatorial direction (RA/Dec degrees) -> unit vector in the ecliptic frame.
  function eclUnit(raDeg, decDeg) {
    const ra = raDeg * D2R, dec = decDeg * D2R;
    const x = Math.cos(dec) * Math.cos(ra), y = Math.cos(dec) * Math.sin(ra), z = Math.sin(dec);
    return { x, y: y * Math.cos(EPS) + z * Math.sin(EPS), z: -y * Math.sin(EPS) + z * Math.cos(EPS) };
  }

  /* Spacecraft on escape trajectories. Approximate published heliocentric distance at an epoch,
     asymptotic speed and outbound direction; positions are extrapolated linearly (good to ~1 AU). */
  const CRAFT = [
    { id: 'voyager1', name: 'VOYAGER 1', launched: 1977, epoch: '2026-11-15', r0: 173.6, kms: 16.9, ra: 258.3, dec: 12.0,
      heading: 'OPHIUCHUS', status: 'ACTIVE · INTERSTELLAR SPACE SINCE 2012', color: '#ffcf4a' },
    { id: 'voyager2', name: 'VOYAGER 2', launched: 1977, epoch: '2025-01-01', r0: 138.9, kms: 15.4, ra: 300.0, dec: -59.0,
      heading: 'PAVO', status: 'ACTIVE · INTERSTELLAR SPACE SINCE 2018', color: '#ffb347' },
    { id: 'pioneer10', name: 'PIONEER 10', launched: 1972, epoch: '2025-01-01', r0: 137.0, kms: 12.0, ra: 78.3, dec: 25.8,
      heading: 'TAURUS', status: 'SILENT · LAST SIGNAL 2003', color: '#a99fc4' },
    { id: 'pioneer11', name: 'PIONEER 11', launched: 1973, epoch: '2025-01-01', r0: 114.9, kms: 11.1, ra: 282.8, dec: -8.4,
      heading: 'SCUTUM', status: 'SILENT · LAST SIGNAL 1995', color: '#a99fc4' },
    { id: 'newhorizons', name: 'NEW HORIZONS', launched: 2006, epoch: '2025-01-01', r0: 60.6, kms: 13.7, ra: 291.0, dec: -20.5,
      heading: 'SAGITTARIUS', status: 'ACTIVE · KUIPER BELT EXTENDED MISSION', color: '#7ee0b0' },
  ].map(c => Object.assign(c, { dir: eclUnit(c.ra, c.dec), t0: Date.parse(c.epoch + 'T00:00:00Z') }));

  function craftPosition(c, date) {
    const yrs = (date.getTime() - c.t0) / (365.25 * 86400e3);
    const r = c.r0 + c.kms / KMS_PER_AUYR * yrs;
    return { x: c.dir.x * r, y: c.dir.y * r, z: c.dir.z * r, r };
  }

  /* Nearest stars (and a few bright neighbours). [name, RA deg, Dec deg, distance ly, spectral type, note] */
  const NEAR = /** @type {[string, number, number, number, string, string][]} */ ([
    ['PROXIMA CENTAURI', 217.43, -62.68, 4.24, 'M5.5V', 'NEAREST KNOWN STAR · FLARE STAR WITH PLANETS'],
    ['ALPHA CENTAURI', 219.90, -60.83, 4.37, 'G2V', 'NEAREST SUN-LIKE STARS · BINARY A/B'],
    ["BARNARD'S STAR", 269.45, 4.69, 5.96, 'M4V', 'FASTEST PROPER MOTION IN THE SKY'],
    ['WOLF 359', 164.12, 7.01, 7.86, 'M6V', 'FAINT RED DWARF'],
    ['LALANDE 21185', 165.83, 35.97, 8.31, 'M2V', 'RED DWARF WITH PLANETS'],
    ['SIRIUS', 101.29, -16.72, 8.60, 'A1V', "BRIGHTEST STAR IN EARTH'S NIGHT SKY"],
    ['LUYTEN 726-8', 24.76, -17.95, 8.73, 'M5.5V', 'BINARY · UV CETI FLARE STAR'],
    ['ROSS 154', 282.46, -23.84, 9.70, 'M3.5V', 'RED DWARF'],
    ['ROSS 248', 355.48, 44.18, 10.3, 'M5.5V', 'RED DWARF'],
    ['EPSILON ERIDANI', 53.23, -9.46, 10.5, 'K2V', 'YOUNG STAR WITH DEBRIS DISK'],
    ['LACAILLE 9352', 346.47, -35.85, 10.7, 'M0.5V', 'RED DWARF WITH PLANETS'],
    ['ROSS 128', 176.94, 0.80, 11.0, 'M4V', 'QUIET RED DWARF WITH PLANET'],
    ['EZ AQUARII', 339.64, -15.30, 11.1, 'M5V', 'TRIPLE RED DWARF SYSTEM'],
    ['PROCYON', 114.83, 5.22, 11.4, 'F5IV', 'BRIGHT BINARY WITH WHITE DWARF'],
    ['61 CYGNI', 316.73, 38.75, 11.4, 'K5V', 'FIRST STELLAR DISTANCE MEASURED · 1838'],
    ['STRUVE 2398', 280.70, 59.63, 11.5, 'M3V', 'RED DWARF BINARY'],
    ['GROOMBRIDGE 34', 4.60, 44.02, 11.6, 'M1.5V', 'RED DWARF BINARY'],
    ['DX CANCRI', 127.45, 26.78, 11.8, 'M6.5V', 'RED DWARF'],
    ['EPSILON INDI', 330.84, -56.79, 11.9, 'K5V', 'STAR WITH BROWN DWARF PAIR'],
    ['TAU CETI', 26.02, -15.94, 11.9, 'G8V', 'NEAREST SOLITARY SUN-LIKE STAR'],
    ['GJ 1061', 54.00, -44.51, 12.0, 'M5.5V', 'RED DWARF WITH PLANETS'],
    ["LUYTEN'S STAR", 111.85, 5.23, 12.2, 'M3.5V', 'RED DWARF WITH PLANETS'],
    ["TEEGARDEN'S STAR", 43.25, 16.88, 12.5, 'M7V', 'RED DWARF WITH PLANETS'],
    ["KAPTEYN'S STAR", 77.92, -45.02, 12.8, 'M1V', 'ANCIENT HALO STAR'],
    ['LACAILLE 8760', 319.31, -38.87, 12.9, 'M0V', 'BRIGHT RED DWARF'],
    ['KRUGER 60', 336.99, 57.70, 13.1, 'M3V', 'RED DWARF BINARY'],
    ['OMICRON2 ERIDANI', 63.82, -7.65, 16.3, 'K0V', 'TRIPLE · INCL. WHITE DWARF'],
    ['70 OPHIUCHI', 271.36, 2.50, 16.6, 'K0V', 'ORANGE DWARF BINARY'],
    ['ALTAIR', 297.70, 8.87, 16.7, 'A7V', 'RAPID ROTATOR'],
    ['SIGMA DRACONIS', 293.09, 69.66, 18.8, 'K0V', 'ORANGE DWARF'],
    ['ETA CASSIOPEIAE', 12.28, 57.82, 19.4, 'G0V', 'SUN-LIKE BINARY'],
  ]).map(([name, ra, dec, ly, type, note]) => {
    const u = eclUnit(ra, dec);
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    return { id, name, ra, dec, ly, type, note, x: u.x * ly * AU_PER_LY, y: u.y * ly * AU_PER_LY, z: u.z * ly * AU_PER_LY };
  });

  const TYPE_COLORS = { O: '#9bb0ff', B: '#aabfff', A: '#e4ebff', F: '#fff4e8', G: '#ffe7a8', K: '#ffc27a', M: '#ff8a5c' };
  const starColor = type => TYPE_COLORS[type[0]] || '#ffffff';

  global.Space = { CRAFT, NEAR, craftPosition, starColor, eclUnit, AU_PER_LY, KMS_PER_AUYR };
})(typeof window !== 'undefined' ? window : globalThis);
