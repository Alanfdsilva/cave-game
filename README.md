# Ember Waves (nome provisório)

## Atualização: segundo personagem

Antes de cada run existe uma tela de seleção entre o **Mago de Fogo** e o **Veterano**.
O Veterano inicia com uma M4A4 automática, usa uma granada de impacto no Q e uma escopeta
de combate no E. Detalhes completos em `CHARACTERS.md`.

Wave-survival 2D relaxante. Visual pixel art top-down estilo Kakele Online, gameplay de skills estilo LoL, estrutura de ondas estilo Brotato.

## Pitch
Você controla um Elemental de Fogo numa arena aberta. Inimigos chegam em ondas. Sobreviva usando 3 skills com cooldown. Tom relaxante: ritmo moderado, paleta quente/suave, sem punição pesada.

## Pilares de design
1. **Relaxante** — ondas com pausas, sem timers agressivos, morte = reinício rápido da onda.
2. **Skills com peso** — poucas skills, cada uma importa (cooldown, mira, posicionamento), não spam automático.
3. **Leitura clara** — pixel art limpo, telegraphs visíveis, poucos inimigos de cada vez no início.

## Documentos
| Arquivo | Conteúdo |
|---|---|
| `TECH_STACK.md` | Tecnologias e justificativas |
| `GAME_DESIGN.md` | GDD: loop, controles, arena, inimigos, progressão |
| `SKILLS.md` | Personagem Elemental de Fogo + 3 skills detalhadas |
| `WAVES.md` | Sistema de ondas, scaling, spawns |
| `UPGRADES.md` | Catálogo e regras dos upgrades entre ondas |
| `WEAPONS.md` | Armas (tiro + melee em cone), classes e níveis |
| `VILLAGE.md` | Hub da Vila da Brasa, lojas, NPCs e entrada da dungeon |
| `ECONOMY.md` | Ouro e a Loja entre ondas |
| `BOSSES.md` | Colosso de Cinzas, ataques e recompensa especial |
| `ARCHITECTURE.md` | Estrutura de código, pastas, sistemas — guia de implementação |
| `ROADMAP.md` | Milestones de execução em fases |

## Status
🎮 Fases 0–6 concluídas + sistema de armas/economia. Inclui player humanoide direcional, tiro (arma de fogo equipada) no botão esquerdo, golpe melee em cone no botão direito, Q/E/Dash, 3 inimigos, bosses nas ondas 5/10/15, ondas 1–10 + scaling procedural, ouro dropado por inimigo, Loja entre ondas (compra de melhorias e armas com classe), HUD, pausa, telegraphs, feedback completo de dano, estado visual de vida baixa, pixel art, áudio procedural, game over e restart.

Rodar: `npm install` → `npm run dev`. Controles: **WASD/setas** mover, **mouse** mirar, **clique esquerdo** tiro da arma equipada, **clique direito** golpe melee em cone, **Q** Bola de Fogo, **E** Rastro Ardente, **Espaço** Dash, **ESC** pausa.

Próxima fase: **Fase 7 — Conteúdo**, com personagens Água, Terra e Ar.
