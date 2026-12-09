// Magnetic declination (variation) of a place - what the QDM tool needs to turn a true bearing into the
// magnetic one (frontend utils/geo.js, profile.magneticDeclinationDeg) and what the autofill of a new airport
// (airportAutofill.js) fills in, so nobody has to look it up.
//
// The World Magnetic Model 2025 of NOAA/NCEI and the British Geological Survey (valid 2025.0 - 2030.0, public
// domain), evaluated the way NOAA's own reference code does: spherical harmonics up to degree 12, the
// coefficients below are the unchanged WMM.COF of
//   https://www.ngdc.noaa.gov/geomag/WMM/data/WMM2025/wmm2025_Windows.zip  (bin/WMM.COF)
// The self-test at the bottom reproduces NOAA's published test values (WMM2025_TEST_VALUES.txt).
// Every five years NOAA publishes a new file: paste it over WMM_COF and update the test values.
// Beyond the validity the result drifts (about 0.1 degree a year in Europe) - the profile editor shows it as a
// suggestion only.
const WMM_COF = `
    2025.0            WMM-2025        11/13/2024
  1  0  -29351.8       0.0       12.0        0.0
  1  1   -1410.8    4545.4        9.7      -21.5
  2  0   -2556.6       0.0      -11.6        0.0
  2  1    2951.1   -3133.6       -5.2      -27.7
  2  2    1649.3    -815.1       -8.0      -12.1
  3  0    1361.0       0.0       -1.3        0.0
  3  1   -2404.1     -56.6       -4.2        4.0
  3  2    1243.8     237.5        0.4       -0.3
  3  3     453.6    -549.5      -15.6       -4.1
  4  0     895.0       0.0       -1.6        0.0
  4  1     799.5     278.6       -2.4       -1.1
  4  2      55.7    -133.9       -6.0        4.1
  4  3    -281.1     212.0        5.6        1.6
  4  4      12.1    -375.6       -7.0       -4.4
  5  0    -233.2       0.0        0.6        0.0
  5  1     368.9      45.4        1.4       -0.5
  5  2     187.2     220.2        0.0        2.2
  5  3    -138.7    -122.9        0.6        0.4
  5  4    -142.0      43.0        2.2        1.7
  5  5      20.9     106.1        0.9        1.9
  6  0      64.4       0.0       -0.2        0.0
  6  1      63.8     -18.4       -0.4        0.3
  6  2      76.9      16.8        0.9       -1.6
  6  3    -115.7      48.8        1.2       -0.4
  6  4     -40.9     -59.8       -0.9        0.9
  6  5      14.9      10.9        0.3        0.7
  6  6     -60.7      72.7        0.9        0.9
  7  0      79.5       0.0       -0.0        0.0
  7  1     -77.0     -48.9       -0.1        0.6
  7  2      -8.8     -14.4       -0.1        0.5
  7  3      59.3      -1.0        0.5       -0.8
  7  4      15.8      23.4       -0.1        0.0
  7  5       2.5      -7.4       -0.8       -1.0
  7  6     -11.1     -25.1       -0.8        0.6
  7  7      14.2      -2.3        0.8       -0.2
  8  0      23.2       0.0       -0.1        0.0
  8  1      10.8       7.1        0.2       -0.2
  8  2     -17.5     -12.6        0.0        0.5
  8  3       2.0      11.4        0.5       -0.4
  8  4     -21.7      -9.7       -0.1        0.4
  8  5      16.9      12.7        0.3       -0.5
  8  6      15.0       0.7        0.2       -0.6
  8  7     -16.8      -5.2       -0.0        0.3
  8  8       0.9       3.9        0.2        0.2
  9  0       4.6       0.0       -0.0        0.0
  9  1       7.8     -24.8       -0.1       -0.3
  9  2       3.0      12.2        0.1        0.3
  9  3      -0.2       8.3        0.3       -0.3
  9  4      -2.5      -3.3       -0.3        0.3
  9  5     -13.1      -5.2        0.0        0.2
  9  6       2.4       7.2        0.3       -0.1
  9  7       8.6      -0.6       -0.1       -0.2
  9  8      -8.7       0.8        0.1        0.4
  9  9     -12.9      10.0       -0.1        0.1
 10  0      -1.3       0.0        0.1        0.0
 10  1      -6.4       3.3        0.0        0.0
 10  2       0.2       0.0        0.1       -0.0
 10  3       2.0       2.4        0.1       -0.2
 10  4      -1.0       5.3       -0.0        0.1
 10  5      -0.6      -9.1       -0.3       -0.1
 10  6      -0.9       0.4        0.0        0.1
 10  7       1.5      -4.2       -0.1        0.0
 10  8       0.9      -3.8       -0.1       -0.1
 10  9      -2.7       0.9       -0.0        0.2
 10 10      -3.9      -9.1       -0.0       -0.0
 11  0       2.9       0.0        0.0        0.0
 11  1      -1.5       0.0       -0.0       -0.0
 11  2      -2.5       2.9        0.0        0.1
 11  3       2.4      -0.6        0.0       -0.0
 11  4      -0.6       0.2        0.0        0.1
 11  5      -0.1       0.5       -0.1       -0.0
 11  6      -0.6      -0.3        0.0       -0.0
 11  7      -0.1      -1.2       -0.0        0.1
 11  8       1.1      -1.7       -0.1       -0.0
 11  9      -1.0      -2.9       -0.1        0.0
 11 10      -0.2      -1.8       -0.1        0.0
 11 11       2.6      -2.3       -0.1        0.0
 12  0      -2.0       0.0        0.0        0.0
 12  1      -0.2      -1.3        0.0       -0.0
 12  2       0.3       0.7       -0.0        0.0
 12  3       1.2       1.0       -0.0       -0.1
 12  4      -1.3      -1.4       -0.0        0.1
 12  5       0.6      -0.0       -0.0       -0.0
 12  6       0.6       0.6        0.1       -0.0
 12  7       0.5      -0.1       -0.0       -0.0
 12  8      -0.1       0.8        0.0        0.0
 12  9      -0.4       0.1        0.0       -0.0
 12 10      -0.2      -1.0       -0.1       -0.0
 12 11      -1.3       0.1       -0.0        0.0
 12 12      -0.7       0.2       -0.1       -0.1
999999999999999999999999999999999999999999999999
999999999999999999999999999999999999999999999999
`;

const A_KM = 6378.137; // WGS84 semi-major axis
const F = 1 / 298.257223563;
const E2 = F * (2 - F);
const RE_KM = 6371.2; // the model's reference radius
const DEG = Math.PI / 180;
const N_MAX = 12;

function parseCof(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const epoch = Number(lines[0].trim().split(/\s+/)[0]);
  const rows = lines
    .slice(1)
    .map((l) => l.trim().split(/\s+/).map(Number))
    .filter((r) => r.length === 6 && r[0] >= 1 && r[0] <= N_MAX);
  return { epoch, rows };
}
const MODEL = parseCof(WMM_COF);

// Schmidt semi-normalised associated Legendre functions of sin(latitude) and their derivatives by latitude
function legendre(sinP, cosP) {
  const P = [];
  const dP = [];
  for (let n = 0; n <= N_MAX; n += 1) {
    P.push(new Array(n + 1).fill(0));
    dP.push(new Array(n + 1).fill(0));
  }
  P[0][0] = 1;
  for (let n = 1; n <= N_MAX; n += 1) {
    for (let m = 0; m <= n; m += 1) {
      if (n === m) {
        const k = n === 1 ? 1 : Math.sqrt((2 * n - 1) / (2 * n));
        P[n][n] = k * cosP * P[n - 1][n - 1];
        dP[n][n] = k * (cosP * dP[n - 1][n - 1] - sinP * P[n - 1][n - 1]);
      } else if (m === n - 1) {
        const k = Math.sqrt(2 * n - 1);
        P[n][m] = k * sinP * P[n - 1][m];
        dP[n][m] = k * (sinP * dP[n - 1][m] + cosP * P[n - 1][m]);
      } else {
        const d = Math.sqrt(n * n - m * m);
        const e = Math.sqrt((n - 1) * (n - 1) - m * m);
        P[n][m] = ((2 * n - 1) * sinP * P[n - 1][m] - e * P[n - 2][m]) / d;
        dP[n][m] = ((2 * n - 1) * (sinP * dP[n - 1][m] + cosP * P[n - 1][m]) - e * dP[n - 2][m]) / d;
      }
    }
  }
  return { P, dP };
}

// decimal year of a date (2026-07-02 -> about 2026.5)
function decimalYear(date) {
  const year = date.getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 1, 0, 1);
  return year + (date.getTime() - start) / (end - start);
}

// Declination in degrees, east positive (magnetic = true - declination). lat/lon geodetic degrees, height km above
// the ellipsoid, time as decimal year.
function declination(latDeg, lonDeg, { heightKm = 0, year = decimalYear(new Date()) } = {}) {
  const lat = Math.max(-89.99, Math.min(89.99, latDeg)) * DEG;
  const lon = lonDeg * DEG;
  // geodetic -> geocentric spherical
  const rc = A_KM / Math.sqrt(1 - E2 * Math.sin(lat) ** 2);
  const p = (rc + heightKm) * Math.cos(lat);
  const z = (rc * (1 - E2) + heightKm) * Math.sin(lat);
  const r = Math.hypot(p, z);
  const latG = Math.asin(z / r);
  const { P, dP } = legendre(Math.sin(latG), Math.cos(latG));

  const dt = year - MODEL.epoch;
  let bR = 0;
  let bPhi = 0;
  let bLam = 0;
  for (const [n, m, g0, h0, gDot, hDot] of MODEL.rows) {
    const g = g0 + dt * gDot;
    const h = h0 + dt * hDot;
    const ratio = (RE_KM / r) ** (n + 2);
    const cm = Math.cos(m * lon);
    const sm = Math.sin(m * lon);
    bR += (n + 1) * ratio * (g * cm + h * sm) * P[n][m];
    bPhi -= ratio * (g * cm + h * sm) * dP[n][m];
    bLam += (ratio * m * (g * sm - h * cm) * P[n][m]) / Math.cos(latG);
  }
  // spherical north/east/down -> geodetic north/east
  const psi = latG - lat;
  const north = bPhi * Math.cos(psi) + bR * Math.sin(psi);
  return Math.atan2(bLam, north) / DEG;
}

module.exports = { declination, decimalYear, MODEL };

// `node src/magneticVariation.js` - NOAA's published test values (declination column), and a few places
// whose magnetic variation every pilot knows roughly.
if (require.main === module) {
  const assert = require('node:assert/strict');
  assert.equal(MODEL.epoch, 2025);
  assert.equal(MODEL.rows.length, 90, 'degree 12: 90 coefficient rows');
  // year, height km, lat, lon, declination (WMM2025_TEST_VALUES.txt)
  const tests = [
    [2025.0, 0, 80, 0, 1.28], [2025.0, 0, 0, 120, -0.16], [2025.0, 0, -80, 240, 68.78],
    [2025.0, 100, 80, 0, 0.85], [2025.0, 100, 0, 120, -0.15], [2025.0, 100, -80, 240, 68.21],
    [2027.5, 0, 80, 0, 2.59], [2027.5, 0, 0, 120, -0.24], [2027.5, 0, -80, 240, 68.49],
    [2027.5, 100, 80, 0, 2.16], [2027.5, 100, 0, 120, -0.23], [2027.5, 100, -80, 240, 67.93],
  ];
  for (const [year, heightKm, lat, lon, expected] of tests) {
    const got = declination(lat, lon, { heightKm, year });
    assert.ok(Math.abs(got - expected) < 0.02, `${year} h=${heightKm} ${lat}/${lon}: ${got.toFixed(3)} instead of ${expected}`);
  }
  assert.ok(Math.abs(decimalYear(new Date(Date.UTC(2026, 6, 2))) - 2026.5) < 0.01);
  // Frankfurt has been at +3 to +4 degrees east for years (the profile says 3.6), Munich a little more, Reykjavik is clearly west
  const frankfurt = declination(50.0333, 8.5706, { year: 2026.9 });
  const munich = declination(48.3538, 11.7861, { year: 2026.9 });
  assert.ok(frankfurt > 3 && frankfurt < 4.6, `Frankfurt ${frankfurt}`);
  assert.ok(munich > frankfurt && munich < 5.6, `Munich ${munich}`);
  assert.ok(declination(64.13, -21.94, { year: 2026.9 }) < -8, 'Reykjavik');
  console.log(`magneticVariation: ok (Frankfurt ${frankfurt.toFixed(2)}, Munich ${munich.toFixed(2)})`);
}
