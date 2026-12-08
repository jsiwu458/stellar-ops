/* Bright-star catalogue (J2000). [name, RA hours, Dec degrees, visual magnitude] */
(function (global) {
  'use strict';
  /** @type {[string, number, number, number][]} */
  const S = [
    ['SIRIUS', 6.752, -16.716, -1.46], ['CANOPUS', 6.399, -52.696, -0.74], ['RIGIL KENT', 14.660, -60.834, -0.27],
    ['ARCTURUS', 14.261, 19.182, -0.05], ['VEGA', 18.616, 38.784, 0.03], ['CAPELLA', 5.278, 45.998, 0.08],
    ['RIGEL', 5.242, -8.202, 0.13], ['PROCYON', 7.655, 5.225, 0.34], ['ACHERNAR', 1.629, -57.237, 0.46],
    ['BETELGEUSE', 5.919, 7.407, 0.50], ['HADAR', 14.064, -60.373, 0.61], ['ALTAIR', 19.846, 8.868, 0.76],
    ['ACRUX', 12.443, -63.099, 0.76], ['ALDEBARAN', 4.599, 16.509, 0.86], ['ANTARES', 16.490, -26.432, 0.96],
    ['SPICA', 13.420, -11.161, 0.97], ['POLLUX', 7.755, 28.026, 1.14], ['FOMALHAUT', 22.961, -29.622, 1.16],
    ['DENEB', 20.690, 45.280, 1.25], ['MIMOSA', 12.795, -59.689, 1.25], ['REGULUS', 10.140, 11.967, 1.35],
    ['ADHARA', 6.977, -28.972, 1.50], ['CASTOR', 7.577, 31.888, 1.58], ['SHAULA', 17.560, -37.104, 1.62],
    ['GACRUX', 12.519, -57.113, 1.63], ['BELLATRIX', 5.419, 6.350, 1.64], ['ELNATH', 5.438, 28.608, 1.65],
    ['MIAPLACIDUS', 9.220, -69.717, 1.68], ['ALNILAM', 5.604, -1.202, 1.69], ['ALNAIR', 22.137, -46.961, 1.74],
    ['ALNITAK', 5.679, -1.943, 1.77], ['ALIOTH', 12.900, 55.960, 1.76], ['DUBHE', 11.062, 61.751, 1.79],
    ['MIRFAK', 3.405, 49.861, 1.79], ['WEZEN', 7.140, -26.393, 1.83], ['REGOR', 8.159, -47.337, 1.83],
    ['KAUS AUSTRALIS', 18.403, -34.385, 1.85], ['AVIOR', 8.375, -59.509, 1.86], ['ALKAID', 13.792, 49.313, 1.86],
    ['SARGAS', 17.622, -42.998, 1.86], ['MENKALINAN', 5.992, 44.947, 1.90], ['ATRIA', 16.811, -69.028, 1.92],
    ['ALHENA', 6.629, 16.399, 1.93], ['PEACOCK', 20.427, -56.735, 1.94], ['DELTA VEL', 8.745, -54.709, 1.93],
    ['POLARIS', 2.530, 89.264, 1.98], ['MIRZAM', 6.378, -17.956, 1.98], ['ALPHARD', 9.460, -8.659, 1.98],
    ['HAMAL', 2.120, 23.462, 2.00], ['ALGIEBA', 10.333, 19.842, 2.08], ['DIPHDA', 0.727, -17.987, 2.04],
    ['MIZAR', 13.399, 54.925, 2.04], ['NUNKI', 18.921, -26.297, 2.05], ['MIRACH', 1.162, 35.621, 2.05],
    ['ALPHERATZ', 0.140, 29.091, 2.06], ['MENKENT', 14.111, -36.370, 2.06], ['KOCHAB', 14.845, 74.156, 2.08],
    ['RASALHAGUE', 17.582, 12.560, 2.08], ['SAIPH', 5.796, -9.670, 2.09], ['ALGOL', 3.136, 40.956, 2.10],
    ['ALMACH', 2.065, 42.330, 2.10], ['DENEBOLA', 11.818, 14.572, 2.13], ['ELTANIN', 17.943, 51.489, 2.23],
    ['SADR', 20.370, 40.257, 2.23], ['ALPHECCA', 15.578, 26.715, 2.23], ['MINTAKA', 5.533, -0.299, 2.23],
    ['SCHEDAR', 0.675, 56.537, 2.24], ['CAPH', 0.153, 59.150, 2.28], ['DSCHUBBA', 16.006, -22.622, 2.29],
    ['IZAR', 14.750, 27.074, 2.35], ['MERAK', 11.031, 56.382, 2.37], ['ENIF', 21.736, 9.875, 2.39],
    ['ANKAA', 0.438, -42.306, 2.40], ['SCHEAT', 23.063, 28.083, 2.42], ['SABIK', 17.173, -15.725, 2.43],
    ['PHECDA', 11.897, 53.695, 2.44], ['ALDERAMIN', 21.310, 62.586, 2.45], ['NAVI', 0.945, 60.717, 2.47],
    ['GIENAH', 20.770, 33.970, 2.48], ['MARKAB', 23.079, 15.205, 2.49], ['ZOSMA', 11.235, 20.524, 2.56],
    ['UNUKALHAI', 15.738, 6.426, 2.63], ['RUCHBAH', 1.430, 60.235, 2.68], ['PORRIMA', 12.694, -1.449, 2.74],
    ['ZUBENELGENUBI', 14.848, -16.042, 2.75], ['ALGENIB', 0.220, 15.184, 2.83], ['VINDEMIATRIX', 13.036, 10.959, 2.83],
    ['ALCYONE', 3.791, 24.105, 2.87], ['ALBIREO', 19.512, 27.960, 3.05], ['MEGREZ', 12.257, 57.033, 3.31],
    ['SEGIN', 1.907, 63.670, 3.37], ['SHELIAK', 18.835, 33.363, 3.52], ['SULAFAT', 18.982, 32.690, 3.25],
  ];

  /** @type {[string, string][]} */
  const LINES = [
    // Orion
    ['BETELGEUSE', 'BELLATRIX'], ['BETELGEUSE', 'ALNITAK'], ['BELLATRIX', 'MINTAKA'], ['ALNITAK', 'ALNILAM'],
    ['ALNILAM', 'MINTAKA'], ['ALNITAK', 'SAIPH'], ['MINTAKA', 'RIGEL'],
    // Plough
    ['DUBHE', 'MERAK'], ['MERAK', 'PHECDA'], ['PHECDA', 'MEGREZ'], ['MEGREZ', 'DUBHE'], ['MEGREZ', 'ALIOTH'],
    ['ALIOTH', 'MIZAR'], ['MIZAR', 'ALKAID'],
    // Cassiopeia
    ['CAPH', 'SCHEDAR'], ['SCHEDAR', 'NAVI'], ['NAVI', 'RUCHBAH'], ['RUCHBAH', 'SEGIN'],
    // Cygnus
    ['DENEB', 'SADR'], ['SADR', 'ALBIREO'], ['GIENAH', 'SADR'],
    // Lyra
    ['VEGA', 'SHELIAK'], ['SHELIAK', 'SULAFAT'], ['SULAFAT', 'VEGA'],
    // Crux
    ['ACRUX', 'GACRUX'], ['MIMOSA', 'DELTA VEL'],
    // Scorpius
    ['DSCHUBBA', 'ANTARES'], ['ANTARES', 'SARGAS'], ['SARGAS', 'SHAULA'],
    // Leo
    ['REGULUS', 'ALGIEBA'], ['ALGIEBA', 'ZOSMA'], ['ZOSMA', 'DENEBOLA'], ['DENEBOLA', 'REGULUS'],
    // Pegasus / Andromeda
    ['MARKAB', 'SCHEAT'], ['SCHEAT', 'ALPHERATZ'], ['ALPHERATZ', 'ALGENIB'], ['ALGENIB', 'MARKAB'],
    ['ALPHERATZ', 'MIRACH'], ['MIRACH', 'ALMACH'],
    // Gemini, Taurus, Auriga
    ['CASTOR', 'POLLUX'], ['ALDEBARAN', 'ELNATH'], ['CAPELLA', 'MENKALINAN'], ['CAPELLA', 'ELNATH'],
    // Summer triangle
    ['VEGA', 'DENEB'], ['DENEB', 'ALTAIR'], ['ALTAIR', 'VEGA'],
    // Canis Major
    ['SIRIUS', 'MIRZAM'], ['SIRIUS', 'ADHARA'], ['ADHARA', 'WEZEN'],
  ];

  global.STARS = S.map(([name, raH, dec, mag]) => ({ name, ra: raH * 15, dec, mag }));
  global.STAR_LINES = LINES;
})(typeof window !== 'undefined' ? window : globalThis);
