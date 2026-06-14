from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "public/assets/source/village-npcs-transparent.png"
OUT_DIR = ROOT / "public/assets/sprites/village"
NAMES = ("brom", "lyra", "vann")
TARGET_BOX = (58, 78)


def visible_bbox(image: Image.Image) -> tuple[int, int, int, int]:
    alpha = image.getchannel("A")
    bbox = alpha.point(lambda value: 255 if value >= 24 else 0).getbbox()
    if bbox is None:
        raise ValueError("NPC cell has no visible pixels")
    left, top, right, bottom = bbox
    return max(0, left - 4), max(0, top - 4), min(image.width, right + 4), min(image.height, bottom + 4)


def main() -> None:
    source = Image.open(SOURCE).convert("RGBA")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    cell_width = source.width / 3

    for index, name in enumerate(NAMES):
        left = round(index * cell_width)
        right = round((index + 1) * cell_width)
        cell = source.crop((left, 0, right, source.height))
        npc = cell.crop(visible_bbox(cell))
        scale = min(TARGET_BOX[0] / npc.width, TARGET_BOX[1] / npc.height)
        size = max(1, round(npc.width * scale)), max(1, round(npc.height * scale))
        npc = npc.resize(size, Image.Resampling.LANCZOS)

        canvas = Image.new("RGBA", TARGET_BOX, (0, 0, 0, 0))
        canvas.alpha_composite(npc, ((TARGET_BOX[0] - npc.width) // 2, TARGET_BOX[1] - npc.height))
        path = OUT_DIR / f"{name}.png"
        canvas.save(path)
        print(path)


if __name__ == "__main__":
    main()
