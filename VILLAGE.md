# Vila da Brasa

A Vila da Brasa e o hub de preparacao antes de cada dungeon.

## Servicos

- **Forja do Brom:** compra, melhoria e equipamento de armas.
- **Arcanos de Lyra:** upgrades de atributos e habilidades.
- **Elixires de Vann:** pocoes de cura para a expedicao.
- **Caverna das Cinzas:** entrada da dungeon atual.

## Direcao visual

O hub usa gramado, estrada de pedra clara, praca central, lojas com fachadas e placas proprias,
bancas de mercado, poco, arvores, flores, bancos e lampioes. Cada lojista possui sprite
renderizado no mesmo estilo dos personagens jogaveis.

Os elementos interativos permanecem alinhados com as coordenadas da `VillageScene`. Obstaculos
visuais importantes bloqueiam o movimento para evitar que o personagem atravesse predios,
arvores, bancas e o poco.

## Controles

- `WASD`: mover.
- `F`: conversar com um lojista ou entrar na dungeon.
- `ESC`: fechar um painel de loja.

## Assets

- Fonte gerada: `public/assets/source/village-npcs-chroma.png`.
- Fonte transparente: `public/assets/source/village-npcs-transparent.png`.
- Sprites finais: `public/assets/sprites/village/`.
- Processamento: `tools/process_village_npcs.py`.
