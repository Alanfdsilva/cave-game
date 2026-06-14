# Personagens

## Mago de Fogo

- Arma inicial: Pistola.
- Q: Bola de Fogo.
- E: Rastro Ardente.
- Espaco: Dash.
- Restricao de armas: somente `light`.

## Veterano

Um veterano de idade avançada, forte e irreverente: torso nu, colete aberto, calça jeans,
cabelo branco, barba branca cheia e óculos escuros. Usa alto volume de fogo e ferramentas
para controlar grupos.

- Arma inicial: M4A4 automatica.
- Restricao de armas: `light`, `heavy` e `twoHanded`.
- Q: Granada de impacto.
- E: Escopeta de combate.
- Espaco: Dash.

### Q - Granada de impacto

A granada sai da arma e percorre um arco ate a posicao do mouse, respeitando o alcance maximo.
Um circulo marca a area antes do impacto. Ao pousar, causa dano em area e knockback.

- Dano: 38.
- Raio: 76 px.
- Alcance maximo: 560 px.
- Tempo de voo: 520 ms.
- Cooldown: 5,2 s.

### E - Escopeta de combate

O Veterano saca uma escopeta temporaria e dispara um cone de curto alcance. O tiro empurra
inimigos e tambem move o personagem para tras pela impulsao. A skill nao possui magazine nem
recarga de arma; fica indisponivel apenas durante o cooldown.

- Dano: 30.
- Cone: 72 graus.
- Alcance: 165 px.
- Recuo do personagem: 72 px em 150 ms.
- Cooldown: 6,8 s.

## Arte e animacoes

Os dois personagens usam spritesheets de 32x48 px, organizados em quatro linhas direcionais:
baixo, direita, esquerda e cima. Cada linha possui idle, dois passos de caminhada e uma pose
de acao. O Veterano possui rig separado para M4A4, braco de apoio, magazine, clarao de disparo
e troca temporaria para a escopeta.

O Veterano segue o mesmo pipeline visual do Mago de Fogo: render pixel art detalhado gerado em
alta resolucao, fundo chroma removido, quadros recortados e normalizados para a folha final.
Fontes em `public/assets/source/veteran-animation-*`; processamento em
`tools/process_veteran_sheet.py`.
