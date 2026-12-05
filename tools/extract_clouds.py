# 按手选的框把云抠出来（2026-12-05）：透明度 = 和当地天色的差（色度低于天 → 白云；亮度低于天 → 背光的灰云底），云本身颜色反推；框边 30 像素渐隐
import sys, json
import numpy as np
from PIL import Image
from scipy import ndimage as nd
src, prefix, ymax, out, rects = sys.argv[1], sys.argv[2], float(sys.argv[3]), sys.argv[4], json.loads(sys.argv[5])
im = np.asarray(Image.open(src).convert('RGB')).astype(np.float32) / 255.0
im = im[: int(im.shape[0] * ymax)]
H, W, _ = im.shape
br = im[..., 2] - im[..., 0]
sky = br > np.percentile(br, 70) * 0.85
def fill(ch, s=60): return nd.gaussian_filter(ch * sky, s) / (nd.gaussian_filter(sky.astype(np.float32), s) + 1e-4)
S = np.stack([fill(im[..., c]) for c in range(3)], -1)
ch, sch = im.max(-1) - im.min(-1), S.max(-1) - S.min(-1)
lum, slum = im.mean(-1), S.mean(-1)
aw = np.clip((1 - ch / np.maximum(sch, 0.05) - 0.15) / 0.55, 0, 1)
ad = np.clip(((slum - lum) / np.maximum(slum, 0.05) - 0.04) * 4.0, 0, 1)
a = nd.gaussian_filter(np.maximum(aw, ad), 0.8)
a = nd.grey_closing(a, size=5)
C = np.clip((im - (1 - a[..., None]) * S) / np.maximum(a[..., None], 0.05), 0, 1)
L = C.mean(-1, keepdims=True); C = L + (C - L) * 0.45
meta = []
for i, rect in enumerate(rects):
    x0, y0, x1, y1 = rect[:4]; force = len(rect) > 4 and rect[4]  # 第五项 1：框里所有洞都补（大片背光云底，颜色和天差不多）
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
    yy, xx = np.mgrid[y0:y1, x0:x1]
    e = np.minimum.reduce([xx - x0, x1 - 1 - xx, yy - y0, y1 - 1 - yy]).astype(np.float32)
    fe = np.clip(e / 30.0, 0, 1)
    fe = fe * fe * (3 - 2 * fe)
    sub = a[y0:y1, x0:x1]
    holes = nd.binary_fill_holes(sub > 0.35) & ~(sub > 0.35)  # 云里背光的灰底被当成天抠掉了：围在云里的洞补实
    hl, hn = nd.label(holes)
    sl_ = slum[y0:y1, x0:x1]; lm = lum[y0:y1, x0:x1]; chs = ch[y0:y1, x0:x1]; schs = sch[y0:y1, x0:x1]
    for k in range(1, hn + 1):  # 真的天（亮度、饱和度都和天一样）不补
        m = hl == k
        if not force and chs[m].mean() > schs[m].mean() * 0.75: holes[m] = False  # 和天一样饱和的是真天；云底发灰（饱和度低）才补
    holes = nd.binary_dilation(holes, iterations=4)  # 洞边那一圈半透明的也盖上（原来留一圈线）
    sub = np.maximum(sub, nd.gaussian_filter(holes.astype(np.float32), 4.0))
    al = sub * fe
    # 颜色直接用照片（去掉一半饱和）：边上混着照片里的天蓝，贴到我们的蓝天上正好；不反推（反推在洞的边上接不齐，出一圈线）
    pix = im[y0:y1, x0:x1]; pl = pix.mean(-1, keepdims=True); cc = pl + (pix - pl) * 0.5
    rgba = np.concatenate([cc, al[..., None]], -1)
    img = Image.fromarray((rgba * 255).astype(np.uint8), 'RGBA')
    if img.width > 1024: img = img.resize((1024, int(img.height * 1024 / img.width)), Image.LANCZOS)
    name = f'{prefix}_{i}.png'; img.save(f'{out}/{name}')
    meta.append({'file': name, 'aspect': round(img.width / img.height, 3)})
print(json.dumps(meta))
