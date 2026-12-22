"""Gera 400 fotos com resposta conhecida: cenas diferentes, cada uma com uma rajada de versões boas e ruins."""
import sys, os, random, json, datetime
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance
import skimage, sklearn.datasets
saida, total = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 400
os.makedirs(saida, exist_ok=True)
sk = os.path.join(os.path.dirname(skimage.__file__), 'data'); sl = os.path.join(os.path.dirname(sklearn.datasets.__file__), 'images')
base = [Image.open(os.path.join(d, n)).convert('RGB') for d, n in [(sk,'astronaut.png'),(sk,'coffee.png'),(sk,'chelsea.png'),(sk,'rocket.jpg'),(sk,'motorcycle_left.png'),(sl,'china.jpg'),(sl,'flower.jpg')]]
def recorte(im, r):
    w, h = im.size; e = r.uniform(.62, .95); cw, ch = w*e, w*e*2/3
    if ch > h: ch, cw = h*.95, h*.95*1.5
    if cw > w: cw, ch = w, w/1.5
    x, y = r.uniform(0, w-cw), r.uniform(0, min(h-ch, h*.12) if im is base[0] else h-ch)
    return x, y, cw, ch
def fazer(k):
    r = random.Random(k); cena, pos = divmod(k, 8); im = base[cena % 7]; rc = random.Random(1000+cena)
    x, y, cw, ch = recorte(im, rc); j = cw*.012
    x = min(max(0, x+r.uniform(-j, j)), im.width-cw); y = min(max(0, y+r.uniform(-j, j)), im.height-ch)
    im = im.crop((x, y, x+cw, y+ch)).resize((1800, 1200), Image.LANCZOS).filter(ImageFilter.UnsharpMask(3, 130, 0))
    if cena % 2: im = im.transpose(Image.FLIP_LEFT_RIGHT)
    tipo = ['boa','boa','tremida','desfocada','escura','estourada','amarelada','boa'][pos]
    if tipo == 'tremida':
        a = np.asarray(im, np.float32); a = sum(np.roll(a, d, 1) for d in range(-14, 15))/29; im = Image.fromarray(a.astype('uint8'))
    if tipo == 'desfocada': im = im.filter(ImageFilter.GaussianBlur(9))
    if tipo == 'escura': im = Image.fromarray((255*(np.asarray(im)/255.)**1.0*.13).astype('uint8'))
    if tipo == 'estourada': im = Image.fromarray(np.clip(np.asarray(im, np.float32)*3.2+90, 0, 255).astype('uint8'))
    if tipo == 'amarelada': im = Image.fromarray((np.asarray(im)*np.array([1., .86, .58])).astype('uint8'))
    a = np.asarray(im, np.float32)+np.random.default_rng(k).normal(0, 1.5, (1200, 1800, 1)); im = Image.fromarray(np.clip(a, 0, 255).astype('uint8'))
    ex = Image.Exif(); d = datetime.datetime(2026, 5, 1, 10)+datetime.timedelta(minutes=5*cena, seconds=pos)
    ex.get_ifd(0x8769)[36867] = d.strftime('%Y:%m:%d %H:%M:%S'); ex[271] = 'Teste'; ex[272] = 'Camera X'
    if k % 16 == 9: ex[274] = 6; im = im.transpose(Image.ROTATE_90)
    im.save(os.path.join(saida, f'IMG_{k:04d}.jpg'), quality=93, exif=ex)
    return f'IMG_{k:04d}.jpg', {'cena': cena, 'tipo': tipo}
with ThreadPoolExecutor(4) as p: g = dict(p.map(fazer, range(total)))
json.dump(g, open(os.path.join(saida, '..', 'gabarito.json'), 'w'))
