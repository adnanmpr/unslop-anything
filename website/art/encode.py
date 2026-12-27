import os
from PIL import Image

here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, 'out')
img = os.path.join(here, '..', 'public', 'img')
docs = os.path.join(here, '..', '..', 'docs')


def save(image, name, **options):
    path = os.path.join(img, name)
    image.save(path, **options)
    print(name, image.size, os.path.getsize(path) // 1024, 'KB')


for name in ('day', 'day-phone'):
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


def square(shot, radius=56):
    width, height = shot.size
    for left, top in ((0, 0), (width - radius, 0), (0, height - radius), (width - radius, height - radius)):
        corner = (left and width - 1, top and height - 1)
        if sum(shot.getpixel(corner)) > 300:
            continue
        cx, cy = (left or radius), (top or radius)
        for x in range(left, left + radius):
            for y in range(top, top + radius):
                if (x + .5 - cx) ** 2 + (y + .5 - cy) ** 2 > (radius - 4) ** 2:
                    shot.putpixel((x, y), (255, 255, 255))
    return shot


for name in ('before', 'after'):
    shot = square(Image.open(os.path.join(docs, 'examples', 'src', 'qh', name + '.png')).convert('RGB'))
    save(shot, f'quizhub-{name}.avif', quality=55, speed=3)
    save(shot.crop((0, 0, 750, 1120)), f'quizhub-{name}-top.avif', quality=55, speed=3)

for app in ('zones', 'plant', 'dockline', 'bakery'):
    for kind in ('before', 'after'):
        for name in (f'{app}-{kind}', f'{app}-{kind}-phone'):
            if os.path.exists(os.path.join(out, name + '.png')):
                save(Image.open(os.path.join(out, name + '.png')).convert('RGB'), name + '.avif', quality=60, speed=3)

os.makedirs(os.path.join(img, 'screens'), exist_ok=True)
for file in sorted(os.listdir(os.path.join(out, 'screens'))):
    save(Image.open(os.path.join(out, 'screens', file)).convert('RGB'), f'screens/{file[:-4]}.avif', quality=60, speed=3)

styles = Image.open(os.path.join(docs, 'styles', 'gallery.png')).convert('RGB')
os.makedirs(os.path.join(img, 'styles'), exist_ok=True)
for at, name in enumerate(('material-you', 'ios-native', 'monochrome', 'editorial')):
    left = 140 + 816 * at
    phone = styles.crop((left, 397, left + 712, 1909))
    for y in [*range(90), *range(phone.height - 90, phone.height)]:
        for side in (range(110), range(phone.width - 1, phone.width - 111, -1)):
            row = [phone.getpixel((x, y)) for x in side]
            edge = next(x for x in range(98) if min(row[x]) > 200)
            edge += 12 if edge > 30 else 3
            for x in side[:edge]:
                phone.putpixel((x, y), row[edge])
    save(phone, f'styles/{name}.avif', quality=60, speed=3)

save(Image.open(os.path.join(out, 'card.png')).convert('RGB'), 'card.jpg', quality=86, subsampling=0, optimize=True)
