# hython post.py in.exr out.jpg [key=value ...]
# depth haze + sky gradient + a soft glow, from a karma exr with a depth part
import sys, numpy as np, OpenEXR
from PIL import Image, ImageFilter

opt = dict(sigma=0.0011, fog=(196, 199, 212), top=(206, 213, 230), bot=(214, 216, 224), exposure=1.0,
           glow=0.14, lift=0.015, sat=0.95, hfog=0.0)


def srgb_to_lin(c):
    c = np.asarray(c, np.float32) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def load(path):
    f = OpenEXR.File(path, separate_channels=True)
    ch = f.parts[0].channels
    rgba = np.dstack([ch[k].pixels.astype(np.float32) for k in "RGBA"])
    z = None
    if len(f.parts) > 1:
        dz = f.parts[1].channels
        z = dz[list(dz)[0]].pixels.astype(np.float32)
    return rgba, z


def comp(rgba, z, o):
    h, w = rgba.shape[:2]
    rgb, a = rgba[..., :3] * o["exposure"], np.clip(rgba[..., 3:4], 0, 1)
    t = np.linspace(0, 1, h, dtype=np.float32)[:, None, None]
    sky = srgb_to_lin(o["top"]) * (1 - t) + srgb_to_lin(o["bot"]) * t
    if z is not None:
        # the depth gets filtered with the empty sky (z = 0), so divide the coverage back out
        d = np.where(a[..., 0] > 0.02, z / np.maximum(a[..., 0], 0.02), 0)[..., None]
        T = np.exp(-o["sigma"] * d)
        fog = srgb_to_lin(o["fog"])
        rgb = rgb * T + a * (1 - T) * fog
    out = rgb + (1 - a) * sky
    # tiny lift + desaturate, the photo has soft blacks
    lum = (out * np.array([0.2126, 0.7152, 0.0722], np.float32)).sum(-1, keepdims=True)
    out = lum + (out - lum) * o["sat"]
    out = out * (1 - o["lift"]) + o["lift"]
    img = Image.fromarray((lin_to_srgb(out) * 255 + 0.5).astype(np.uint8))
    if o["glow"] > 0:
        img = Image.blend(img, img.filter(ImageFilter.GaussianBlur(max(2, w // 160))), o["glow"])
    return img


def parse(args):
    o = dict(opt)
    for a in args:
        k, v = a.split("=")
        o[k] = tuple(float(x) for x in v.split(",")) if "," in v else float(v)
    return o


if __name__ == "__main__":
    o = parse(sys.argv[3:])
    rgba, z = load(sys.argv[1])
    comp(rgba, z, o).save(sys.argv[2], quality=92)
