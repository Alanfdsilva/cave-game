# Fatia o render unico do Colosso (1182x1330) em pecas para o rig de animacao:
# corpo (bracos removidos, ombreiras mantidas p/ cobrir a junta), braco esq, braco dir e a pedra.
# Exporta PNGs em game-res + colossus-rig.json com os pivos de ombro relativos ao centro do corpo.
import json
from PIL import Image, ImageDraw

SRC = "public/assets/sprites/source/ash-colossus-transparent.png"
OUT = "public/assets/sprites/colossus"
F = 0.16  # downscale para resolucao de jogo

im = Image.open(SRC).convert("RGBA")

# Caixas e pivos (coords originais). Corte ABAIXO da ombreira -> a placa do ombro
# fica no corpo e esconde a junta de rotacao.
armL_box = (95, 380, 410, 878);  armL_pivot = (345, 430)
armR_box = (778, 372, 1092, 888); armR_pivot = (852, 420)
rock_box = (175, 175, 365, 365)  # placa rochosa do ombro -> pedra (material casa)

# corpo = render com as caixas dos bracos apagadas
body = im.copy()
bd = ImageDraw.Draw(body)
bd.rectangle(armL_box, fill=(0, 0, 0, 0))
bd.rectangle(armR_box, fill=(0, 0, 0, 0))
body_bbox = body.getbbox()  # coords originais
body_center = ((body_bbox[0] + body_bbox[2]) / 2, (body_bbox[1] + body_bbox[3]) / 2)

def export_arm(box, pivot, name):
    crop = im.crop(box)
    bb = crop.getbbox()
    trimmed = crop.crop(bb)
    # pivo em coords da imagem recortada -> aparada
    pl = (pivot[0] - box[0] - bb[0], pivot[1] - box[1] - bb[1])
    sw, sh = max(1, round(trimmed.width * F)), max(1, round(trimmed.height * F))
    scaled = trimmed.resize((sw, sh), Image.LANCZOS)
    scaled.save(f"{OUT}/{name}.png")
    return dict(
        tex=name, w=sw, h=sh,
        originX=pl[0] / trimmed.width, originY=pl[1] / trimmed.height,
        shoulderX=(pivot[0] - body_center[0]) * F, shoulderY=(pivot[1] - body_center[1]) * F,
    )

# corpo aparado; seu centro coincide com body_center -> origem 0.5,0.5 no engine
body_trim = body.crop(body_bbox)
bw, bh = round(body_trim.width * F), round(body_trim.height * F)
body_scaled = body_trim.resize((bw, bh), Image.LANCZOS)
body_scaled.save(f"{OUT}/colossus-body.png")

rock = im.crop(rock_box)
rb = rock.getbbox(); rock = rock.crop(rb)
rw, rh = round(rock.width * F), round(rock.height * F)
rock.resize((rw, rh), Image.LANCZOS).save(f"{OUT}/colossus-rock.png")

rig = dict(
    scale=F,
    body=dict(tex="colossus-body", w=bw, h=bh),
    armL=export_arm(armL_box, armL_pivot, "colossus-arm-l"),
    armR=export_arm(armR_box, armR_pivot, "colossus-arm-r"),
    rock=dict(tex="colossus-rock", w=rw, h=rh),
)
with open(f"{OUT}/colossus-rig.json", "w") as fp:
    json.dump(rig, fp, indent=2)
print(json.dumps(rig, indent=2))
