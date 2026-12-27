"""Turns the rendered branch and trees into small web pictures. python assets/pictures.py <in folder> <web/public/data>"""
import shutil, sys
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
src, out = sys.argv[1], sys.argv[2]
def bleed(im):                          # carry colour past the cut-out, so edges do not go dark when shrunk
    a = np.array(im.convert('RGBA')); i = distance_transform_edt(a[..., 3] < 128, return_distances=False, return_indices=True); a[..., :3] = a[..., :3][i[0], i[1]]; return Image.fromarray(a)
c = bleed(Image.open(f'{src}/branch.png')); c.save(f'{out}/branch.webp', quality=82, exact=True, method=6)
n = np.array(Image.open(f'{src}/branch_n.png').convert('RGB')); a = np.array(c)[..., 3]; i = distance_transform_edt(a < 128, return_distances=False, return_indices=True); Image.fromarray(n[i[0], i[1]]).save(f'{out}/branch_n.webp', quality=80, method=6)
C, N = Image.new('RGBA', (1024, 512)), Image.new('RGB', (1024, 512), (128, 128, 255))
for k in range(4): C.paste(Image.open(f'{src}/far{k}_color.png'), (256 * k, 0)); N.paste(Image.open(f'{src}/far{k}_normal.png').convert('RGB'), (256 * k, 0))
mask = np.array(C)[..., 3]; C = bleed(C); C.save(f'{out}/far.webp', quality=84, exact=True, method=6)
i = distance_transform_edt(mask < 128, return_distances=False, return_indices=True); Image.fromarray(np.array(N)[i[0], i[1]]).save(f'{out}/far_n.webp', quality=80, method=6)
shutil.copy(f'{src}/trees.json', f'{out}/trees.json')
