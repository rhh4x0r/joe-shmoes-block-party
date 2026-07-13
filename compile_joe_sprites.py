"""Compile approved Joe portraits into compact colored ASCILINE glyph sprites."""

from collections import deque
import json
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parent
SIZE = 18
COLORS = 16
BACKGROUND_THRESHOLD = 20
GLYPH_RAMP = "@%#*+=-:."
ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_"
JOES = {"bruiser": 531, "runner": 111, "king": 2189}


def foreground_mask(image):
    pixels = list(image.get_flattened_data())
    background = set()
    queue = deque()
    for x in range(SIZE):
        queue.extend(((x, 0), (x, SIZE - 1)))
    for y in range(SIZE):
        queue.extend(((0, y), (SIZE - 1, y)))

    while queue:
        x, y = queue.popleft()
        index = y * SIZE + x
        if index in background:
            continue
        background.add(index)
        color = pixels[index]
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if not (0 <= nx < SIZE and 0 <= ny < SIZE):
                continue
            neighbor = ny * SIZE + nx
            if neighbor in background:
                continue
            distance = sum((color[channel] - pixels[neighbor][channel]) ** 2 for channel in range(3)) ** .5
            if distance < BACKGROUND_THRESHOLD:
                queue.append((nx, ny))

    foreground = set(range(SIZE * SIZE)) - background
    components = []
    while foreground:
        seed = foreground.pop()
        component = {seed}
        queue = deque([seed])
        while queue:
            index = queue.popleft()
            x, y = index % SIZE, index // SIZE
            for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                neighbor = ny * SIZE + nx
                if 0 <= nx < SIZE and 0 <= ny < SIZE and neighbor in foreground:
                    foreground.remove(neighbor)
                    component.add(neighbor)
                    queue.append(neighbor)
        components.append(component)
    return max(components, key=len)


def compile_sprite(number):
    source = Image.open(ROOT / "assets" / "joes" / f"{number}.png").convert("RGB")
    image = source.crop((95, 65, 465, 435)).resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    mask = foreground_mask(image)
    source_pixels = list(image.get_flattened_data())
    subject_pixels = [source_pixels[index] for index in sorted(mask)]
    strip = Image.new("RGB", (len(subject_pixels), 1))
    strip.putdata(subject_pixels)
    quantized = strip.quantize(colors=COLORS, method=Image.Quantize.MEDIANCUT)
    palette_data = quantized.getpalette()
    palette = {
        ALPHABET[index]: "#%02x%02x%02x" % tuple(palette_data[index * 3:index * 3 + 3])
        for index in range(COLORS)
    }
    quantized_indices = iter(quantized.get_flattened_data())
    index_map = {source_index: next(quantized_indices) for source_index in sorted(mask)}
    rows = []
    for y in range(SIZE):
        rows.append("".join(
            ALPHABET[index_map[y * SIZE + x]] if y * SIZE + x in mask else "."
            for x in range(SIZE)
        ))
    return rows, palette


def main():
    compiled = {name: compile_sprite(number) for name, number in JOES.items()}
    print("/** Precompiled colored ASCILINE Mode 3 Joe sprites. */")
    print("(function(global){'use strict';")
    print("function compile(colorRows,glyphRows,palette){const cells=[];for(let row=0;row<colorRows.length;row++){for(let col=0;col<colorRows[row].length;col++){const key=colorRows[row][col];cells.push(key==='.'?null:{glyph:glyphRows[row][col],color:palette[key]});}}return{cols:colorRows[0].length,rows:colorRows.length,cells};}")
    print("const sprites={")
    for name, (rows, palette) in compiled.items():
        source = Image.open(ROOT / "assets" / "joes" / f"{JOES[name]}.png").convert("RGB")
        image = source.crop((95, 65, 465, 435)).resize((SIZE, SIZE), Image.Resampling.LANCZOS)
        pixels = list(image.get_flattened_data())
        glyph_rows = []
        for row_index, color_row in enumerate(rows):
            glyph_rows.append("".join(
                " " if key == "." else GLYPH_RAMP[min(len(GLYPH_RAMP) - 1, int((.2126 * pixels[row_index * SIZE + col][0] + .7152 * pixels[row_index * SIZE + col][1] + .0722 * pixels[row_index * SIZE + col][2]) / 256 * len(GLYPH_RAMP)))]
                for col, key in enumerate(color_row)
            ))
        print(f"{name}:compile({json.dumps(rows, separators=(',', ':'))},{json.dumps(glyph_rows, separators=(',', ':'))},{json.dumps(palette, separators=(',', ':'))}),")
    print("};global.JOE_ASCII_SPRITES=Object.freeze(sprites);})(window);")


if __name__ == "__main__":
    main()
