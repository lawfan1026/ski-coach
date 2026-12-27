"""Cuts the real mountains, forests, runs and lifts around each resort into small files for the web app.

Heights: Natural Resources Canada, Medium Resolution Digital Elevation Model (Open Government Licence - Canada).
Forest and water: ESA WorldCover 2021 (CC BY 4.0). Runs, lifts, cliffs: OpenStreetMap contributors via Overture Maps (ODbL).
python assets/mountains.py <web/public/data> <region> <folder with the Overture parquet files> <file prefix>
"""
import base64, gzip, json, re, sys
import numpy as np, rasterio, pyarrow.parquet as pq
from rasterio.vrt import WarpedVRT
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from pyproj import Transformer
import shapely.wkb
out, region, folder, pre = sys.argv[1:5]
REG = dict(whistler=dict(name='Whistler Blackcomb', lon=-122.92, lat=50.085, r=7000), grouse=dict(name='Grouse Mountain', lon=-123.08, lat=49.385, r=2600))[region]
crs = f"+proj=aeqd +lat_0={REG['lat']} +lon_0={REG['lon']} +datum=WGS84 +units=m"
DEM = '/vsicurl/https://canelevation-dem.s3.ca-central-1.amazonaws.com/mrdem-30/mrdem-30-dtm.tif'
def cover_tiles():
    la, lo = int(REG['lat'] // 3 * 3), int(-(-(-REG['lon']) // 3) * 3)
    names = {(la + a, lo + b) for a in (0, 3, -3) for b in (0, 3, -3) if abs(la + a + 1.5 - REG['lat']) < 1.8 and abs(lo + b - 1.5 + REG['lon']) < 1.9}
    return [f'/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{a:02d}W{b:03d}_Map.tif' for a, b in names]
env = dict(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', AWS_NO_SIGN_REQUEST='YES')
def cut(path, half, step, how):
    n = int(2 * half / step) + 1
    with rasterio.Env(**env), rasterio.open(path) as d, WarpedVRT(d, crs=crs, transform=from_origin(-half - step / 2, half + step / 2, step, step), width=n, height=n, resampling=how) as v: return v.read(1)
pack = lambda a: base64.b64encode(gzip.compress(np.ascontiguousarray(a).tobytes(), 9)).decode()
def delta(a): a = a.astype(np.int32); a[:, 1:] = np.diff(a, axis=1); return a.astype('<i2')      # small steps squeeze better
def layer(half, step):
    z = cut(DEM, half, step, Resampling.cubic if step < 60 else Resampling.average).astype(float); z[~np.isfinite(z) | (z < -50) | (z > 5000)] = 0
    tree, water = np.zeros_like(z), np.zeros_like(z); k = max(1, round(step / 15)); fine = step / k
    for p in cover_tiles():
        n = z.shape[0] * k
        with rasterio.Env(**env), rasterio.open(p) as d, WarpedVRT(d, crs=crs, transform=from_origin(-half - step / 2, half + step / 2, fine, fine), width=n, height=n, resampling=Resampling.nearest) as v: c = v.read(1)
        f = lambda m: m.reshape(z.shape[0], k, z.shape[1], k).mean((1, 3)); tree = np.maximum(tree, f(c == 10)); water = np.maximum(water, f(c == 80))
    code = np.round(tree * 200).astype(np.uint8); code[water > .5] = 255
    print(region, half, step, z.shape, z.min().round(), z.max().round(), 'trees %.2f water %.2f' % (tree.mean(), water.mean()), flush=True)
    return dict(half=half, step=step, n=int(z.shape[0]), z=pack(delta(np.round(z * 5))), cover=pack(code)), z
inner, Z = layer(REG['r'], 25 if region == 'grouse' else 30); outer, _ = layer(21000, 140)

to = Transformer.from_crs('EPSG:4326', crs, always_xy=True)
RUDE = re.compile(r'pussy|poop|shit|ass\b|bitch|dick|cock|cunt|fuck|tits|boob|whore|slut|asian|squaw|gypsy|penis|sex|nipple|balls\b|wank|bastard|crap|hooker|come chute|hershey', re.I)
def lines(g): return [g] if g.geom_type == 'LineString' else list(g.geoms) if g.geom_type == 'MultiLineString' else [g.exterior] if g.geom_type == 'Polygon' else []
def height(x, y):
    s, h = inner['step'], inner['half']; c, r = (np.clip(x, -h, h) + h) / s, (h - np.clip(y, -h, h)) / s; i, j = np.minimum(c.astype(int), inner['n'] - 2), np.minimum(r.astype(int), inner['n'] - 2); u, v = c - i, r - j
    return (Z[j, i] * (1 - u) + Z[j, i + 1] * u) * (1 - v) + (Z[j + 1, i] * (1 - u) + Z[j + 1, i + 1] * u) * v
from scipy.ndimage import gaussian_filter
ZS = gaussian_filter(Z, 1.0); GY, GX = np.gradient(ZS, inner['step'])
def fall(x, y, length=170):
    """Average slope, in degrees, following the fall line from here."""
    s, h, x0, y0 = inner['step'], inner['half'], x, y
    for _ in range(length // 10):
        i, j = int(np.clip(round((x + h) / s), 0, inner['n'] - 1)), int(np.clip(round((h - y) / s), 0, inner['n'] - 1)); g = np.array([-GX[j, i], GY[j, i]]); l = np.hypot(*g)
        if l < .03: break
        x, y = x + 10 * g[0] / l, y + 10 * g[1] / l
    d = np.hypot(x - x0, y - y0); return 0 if d < 90 else float(np.degrees(np.arctan((height(np.array(x0), np.array(y0)) - height(np.array(x), np.array(y))) / d)))
runs = {}
t = pq.read_table(f'{folder}/{pre}land_use.parquet').to_pylist()
LEVEL = dict(novice='green', easy='green', intermediate='blue', advanced='black', expert='double', freeride='double', extreme='double')
for r in t:
    if r.get('class') != 'downhill': continue
    n = r.get('names') or {}; n = re.sub(r'\s*\((closed|temporarily)[^)]*\)', '', (n.get('primary') or '').strip(), flags=re.I); g = shapely.wkb.loads(r['geometry'])
    if not n or RUDE.search(n) or g.geom_type not in ('LineString', 'MultiLineString'): continue
    tags = dict(r.get('source_tags') or [])
    for l in lines(g):
        c = np.array(l.coords)[:, :2]; x, y = to.transform(c[:, 0], c[:, 1]); q = np.c_[x, y]
        if np.abs(q).max() > REG['r'] - 60: continue
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
        if s[-1] < 60: continue
        z = height(q[:, 0], q[:, 1]); q = q if z[0] >= z[-1] else q[::-1]
        runs.setdefault(n, []).append((s[-1], q, LEVEL.get(tags.get('piste:difficulty'), ''), tags.get('piste:grooming', '')))
listed = []
for n, parts in sorted(runs.items()):
    # Join pieces that share an end, and keep the longest result.
    parts = [dict(q=p[1], d=p[2], g=p[3]) for p in parts]; again = True
    while again and len(parts) > 1:
        again = False
        for a in parts:
            for b in parts:
                if a is not b and np.hypot(*(a['q'][-1] - b['q'][0])) < 12: a['q'] = np.r_[a['q'], b['q'][1:]]; a['d'] = a['d'] or b['d']; parts = [p for p in parts if p is not b]; again = True; break
            if again: break
    p = max(parts, key=lambda p: np.hypot(*np.diff(p['q'], axis=0).T).sum()); q = p['q']; s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
    u = np.linspace(0, s[-1], max(2, int(s[-1] / 20) + 1)); xy = np.c_[np.interp(u, s, q[:, 0]), np.interp(u, s, q[:, 1])]; z = height(xy[:, 0], xy[:, 1])
    drop = z[0] - z[-1]
    if drop < 12: continue
    # A lesson starts where the fall line below the run is steepest.
    grade = [fall(x, y) for x, y in xy]; k = int(np.argmax(grade)); steep = grade[k]
    keep = [0]; [keep.append(i) for i in range(1, len(xy) - 1) if u[i] - u[keep[-1]] >= 35]; keep.append(len(xy) - 1)
    listed.append(dict(n=n, d=p['d'], g=p['g'], len=round(float(s[-1])), drop=round(float(drop)), top=round(float(z[0])), pitch=round(float(steep), 1), at=round(float(u[k])), p=np.round(xy[keep]).astype(int).ravel().tolist()))
lifts = []
try:
    for r in pq.read_table(f'{folder}/{pre}infrastructure.parquet').to_pylist():
        if r.get('subtype') not in ('aerialway',) and r.get('class') not in ('chair_lift', 'gondola', 'cable_car', 't-bar', 'mixed_lift', 'magic_carpet', 'platter', 'drag_lift', 'aerialway'): continue
        for l in lines(shapely.wkb.loads(r['geometry'])):
            c = np.array(l.coords)[:, :2]; x, y = to.transform(c[:, 0], c[:, 1]); q = np.c_[x, y]
            if len(q) > 1 and np.abs(q).max() < REG['r'] and np.hypot(*np.diff(q, axis=0).T).sum() > 150: lifts.append(dict(n=((r.get('names') or {}).get('primary') or ''), c=r.get('class'), p=np.round(q).astype(int).ravel().tolist()))
except FileNotFoundError: pass
json.dump(dict(region=region, name=REG['name'], lon=REG['lon'], lat=REG['lat'], inner=inner, outer=outer, runs=listed, lifts=lifts), open(f'{out}/{region}.json', 'w'), separators=(',', ':'))
print(region, 'runs', len(listed), 'lifts', len(lifts), [r['n'] for r in listed if r['n'] in ('Kaleidoscope', 'Boomer Bowl')], sorted({r['d'] for r in listed}))
