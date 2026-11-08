
import sys
from PIL import Image, ImageDraw, ImageFont

def annotate(img_path, out_path, markers, font_size=28):
    """markers: list of (number, x, y) where x,y is the point to mark (center-left of field)"""
    img = Image.open(img_path).convert("RGB")
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", font_size)
    except Exception:
        font = ImageFont.load_default()
    radius = font_size * 0.75
    for num, x, y in markers:
        # dark red circle
        draw.ellipse([x-radius, y-radius, x+radius, y+radius], fill=(178, 34, 34), outline=(255,255,255), width=3)
        text = str(num)
        bbox = draw.textbbox((0,0), text, font=font)
        tw, th = bbox[2]-bbox[0], bbox[3]-bbox[1]
        draw.text((x - tw/2 - bbox[0], y - th/2 - bbox[1]), text, fill=(255,255,255), font=font)
    img.save(out_path)
    print("saved", out_path, img.size)

if __name__ == "__main__":
    import json
    spec_path = sys.argv[1]
    with open(spec_path) as f:
        spec = json.load(f)
    annotate(spec["img"], spec["out"], spec["markers"], spec.get("font_size", 28))
