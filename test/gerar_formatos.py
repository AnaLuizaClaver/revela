"""Um arquivo de cada formato, incluindo HEIC de verdade, um RAW simulado (JPEG embutido), P&B, transparente e um quebrado."""
import sys, os, io, struct
from PIL import Image, ImageCms
import pillow_heif, skimage; pillow_heif.register_heif_opener()
d = sys.argv[1]; os.makedirs(d, exist_ok=True)
sk = os.path.join(os.path.dirname(skimage.__file__), 'data')
gato, rosto = [Image.open(os.path.join(sk, n)).convert('RGB').resize(t, Image.LANCZOS) for n, t in [('chelsea.png', (1804, 1200)), ('astronaut.png', (1500, 1500))]]
gato.save(d+'/a.heic', quality=90); gato.save(d+'/b.png'); gato.save(d+'/c.webp', quality=92); gato.save(d+'/d.tif')
gato.convert('L').save(d+'/e_pb.jpg', quality=92); g = gato.convert('RGBA'); g.putalpha(200); g.save(d+'/f_alfa.png')
b = io.BytesIO(); rosto.save(b, 'JPEG', quality=92); m = io.BytesIO(); rosto.resize((320, 320)).save(m, 'JPEG')
# TIFF mínimo com orientação 6, miniatura e JPEG grande, como em um NEF/ARW
cab = b'II*\0'+struct.pack('<I', 8)+struct.pack('<H', 1)+struct.pack('<HHII', 274, 3, 1, 6)+struct.pack('<I', 0)
open(d+'/g_raw.nef', 'wb').write(cab+b'\0'*500+m.getvalue()+os.urandom(200000).replace(b'\xff', b'\0')+b.getvalue()+os.urandom(50000))
open(d+'/h_quebrada.jpg', 'wb').write(b'isto nao e uma foto'); rosto.save(d+'/i_par.jpg'); open(d+'/i_par.nef', 'wb').write(b'x')
