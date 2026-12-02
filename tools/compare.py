"""对照图：老照片和同角度的模型截图左右并排（新景点标准流程第 ⑤ 步）。

python3.12 tools/compare.py --photo pictures/平湖秋月/平湖秋月_二我轩相册_1911.jpg --shot checks/平湖秋月/对照机位1.png \
    --out checks/平湖秋月/对照_1.jpg [--label "1911 二我轩，从东南湖上往西北"]
"""
import argparse

from PIL import Image, ImageDraw


def cjk_font(size):
    """中文字体（PIL 默认字体没有中文，会显示成方块）"""
    from PIL import ImageFont
    for f in ('/System/Library/Fonts/STHeiti Medium.ttc', '/System/Library/Fonts/Hiragino Sans GB.ttc', '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            pass
    return ImageFont.load_default()

ap = argparse.ArgumentParser()
ap.add_argument('--photo', required=True)
ap.add_argument('--shot', required=True)
ap.add_argument('--out', required=True)
ap.add_argument('--label', default='')
ap.add_argument('--height', type=int, default=700)
a = ap.parse_args()

H = a.height
ims = []
for p in (a.photo, a.shot):
    im = Image.open(p).convert('RGB')
    ims.append(im.resize((round(im.width * H / im.height), H)))
pad = 40
sheet = Image.new('RGB', (ims[0].width + ims[1].width + 12, H + pad), 'white')
sheet.paste(ims[0], (0, pad))
sheet.paste(ims[1], (ims[0].width + 12, pad))
d = ImageDraw.Draw(sheet)
font = cjk_font(22)
d.text((8, 8), ('老照片  ' + a.label).strip(), fill='black', font=font)
d.text((ims[0].width + 20, 8), '模型（同角度）', fill='black', font=font)
sheet.save(a.out, quality=88)
print(a.out)
