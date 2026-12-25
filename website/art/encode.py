import os
from PIL import Image, ImageDraw

here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, 'out')
img = os.path.join(here, '..', 'public', 'img')
docs = os.path.join(here, '..', '..', 'docs')


def save(image, name, **options):
    path = os.path.join(img, name)
    image.save(path, **options)
    print(name, image.size, os.path.getsize(path) // 1024, 'KB')


for name in ('day', 'night', 'day-phone', 'night-phone'):
    save(Image.open(os.path.join(out, name + '.png')).convert('RGB'), name + '.avif', quality=38, speed=3)

man = Image.open(os.path.join(out, 'man.png'))
man = man.crop(man.getbbox())
for width in (1100, 600):
    small = man.resize((width, round(man.height * width / man.width)), Image.LANCZOS)
    save(small, f'man-{width}.avif', quality=62, speed=3)
save(man.resize((600, round(man.height * 600 / man.width)), Image.LANCZOS), 'man-600.webp', quality=80, method=6)

logo = Image.open(os.path.join(docs, 'logo.png')).convert('RGB')
for size in (512, 180, 96, 48):
    small = logo.resize((size, size), Image.LANCZOS)
    save(small.quantize(256, dither=Image.Dither.FLOYDSTEINBERG) if size > 96 else small, f'logo-{size}.png', optimize=True)

for name in ('before', 'after'):
    shot = Image.open(os.path.join(docs, 'examples', 'src', 'qh', name + '.png')).convert('RGB')
    for corner in ((0, 0), (749, 0), (0, shot.height - 1), (749, shot.height - 1)):
        if sum(shot.getpixel(corner)) < 300:
            ImageDraw.floodfill(shot, corner, (255, 255, 255), thresh=235)
    save(shot, f'quizhub-{name}.avif', quality=55, speed=3)
    save(shot.crop((0, 0, 750, 1500)), f'quizhub-{name}-top.avif', quality=55, speed=3)

for app in ('zones', 'plant', 'dockline', 'bakery'):
    for kind in ('before', 'after'):
        save(Image.open(os.path.join(out, f'{app}-{kind}.png')).convert('RGB'), f'{app}-{kind}.avif', quality=60, speed=3)

styles = Image.open(os.path.join(docs, 'styles', 'gallery.png')).convert('RGB')
save(styles.resize((1600, round(styles.height * 1600 / styles.width)), Image.LANCZOS), 'styles.avif', quality=58, speed=3)

card = Image.open(os.path.join(out, 'card.png')).convert('RGB')
save(card.quantize(256, dither=Image.Dither.FLOYDSTEINBERG), 'card.png', optimize=True)
