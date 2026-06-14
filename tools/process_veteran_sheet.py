from pathlib import Path
from collections import deque

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "public/assets/source/veteran-animation-transparent.png"
SHEET_OUT = ROOT / "public/assets/sprites/soldier-sheet.png"
PREVIEW_OUT = ROOT / "public/assets/source/veteran-animation-preview.png"
ARM_OUT = ROOT / "public/assets/sprites/veteran-arm.png"

FRAME_W = 32
FRAME_H = 48
COLS = 4
ROWS = 4
TARGET_HEIGHT = 46
MAX_WIDTH = 31


def character_bbox(image: Image.Image) -> tuple[int, int, int, int]:
    alpha = image.getchannel("A")
    pixels = alpha.load()
    visited = bytearray(image.width * image.height)
    largest: list[tuple[int, int]] = []

    for y in range(image.height):
        for x in range(image.width):
            index = y * image.width + x
            if visited[index] or pixels[x, y] < 32:
                continue
            visited[index] = 1
            queue = deque([(x, y)])
            component: list[tuple[int, int]] = []
            while queue:
                px, py = queue.popleft()
                component.append((px, py))
                for nx, ny in ((px - 1, py), (px + 1, py), (px, py - 1), (px, py + 1)):
                    if nx < 0 or ny < 0 or nx >= image.width or ny >= image.height:
                        continue
                    neighbor = ny * image.width + nx
                    if visited[neighbor] or pixels[nx, ny] < 32:
                        continue
                    visited[neighbor] = 1
                    queue.append((nx, ny))
            if len(component) > len(largest):
                largest = component

    if not largest:
        raise ValueError("Animation cell has no visible pixels")
    xs = [point[0] for point in largest]
    ys = [point[1] for point in largest]
    return (
        max(0, min(xs) - 2),
        max(0, min(ys) - 2),
        min(image.width, max(xs) + 3),
        min(image.height, max(ys) + 3),
    )


def main() -> None:
    source = Image.open(SOURCE).convert("RGBA")
    sheet = Image.new("RGBA", (FRAME_W * COLS, FRAME_H * ROWS), (0, 0, 0, 0))
    cell_w = source.width / COLS
    cell_h = source.height / ROWS

    for row in range(ROWS):
        for col in range(COLS):
            left = round(col * cell_w)
            top = round(row * cell_h)
            right = round((col + 1) * cell_w)
            bottom = round((row + 1) * cell_h)
            cell = source.crop((left, top, right, bottom))
            character = cell.crop(character_bbox(cell))

            scale = min(TARGET_HEIGHT / character.height, MAX_WIDTH / character.width)
            width = max(1, round(character.width * scale))
            height = max(1, round(character.height * scale))
            character = character.resize((width, height), Image.Resampling.LANCZOS)

            x = col * FRAME_W + (FRAME_W - width) // 2
            y = row * FRAME_H + FRAME_H - height - 1
            sheet.alpha_composite(character, (x, y))

    SHEET_OUT.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(SHEET_OUT)

    preview = Image.new("RGBA", (sheet.width * 4, sheet.height * 4), (24, 19, 15, 255))
    preview.alpha_composite(sheet.resize(preview.size, Image.Resampling.NEAREST))
    preview.save(PREVIEW_OUT)

    # The weapon rig uses a detached arm. Extract it from the generated
    # right-facing action pose so its rendering matches the character.
    arm = source.crop((1070, 400, 1175, 458))
    arm = arm.crop(character_bbox(arm))
    arm.thumbnail((18, 8), Image.Resampling.LANCZOS)
    ARM_OUT.parent.mkdir(parents=True, exist_ok=True)
    arm.save(ARM_OUT)

    print(SHEET_OUT)
    print(PREVIEW_OUT)
    print(ARM_OUT)


if __name__ == "__main__":
    main()
