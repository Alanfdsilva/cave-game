# Arquitetura — Guia de Implementação

> Este arquivo é a referência principal para o Claude na fase de execução. Ler junto com `TECH_STACK.md`, `SKILLS.md` e `WAVES.md`.

## Estrutura de pastas
```
ember-waves/
├── index.html
├── vite.config.ts
├── src/
│   ├── main.ts                 # Phaser.Game config (pixelArt: true, arcade physics)
│   ├── config/
│   │   └── balance.ts          # TODOS os números: skills, inimigos, waves, player, armas, economia
│   ├── scenes/
│   │   ├── BootScene.ts        # carrega/gera assets
│   │   ├── GameScene.ts        # arena, loop principal
│   │   ├── HUDScene.ts         # roda em paralelo ao GameScene
│   │   ├── PauseScene.ts
│   │   ├── ShopScene.ts        # Loja entre ondas: melhorias + armas com ouro
│   │   └── GameOverScene.ts
│   ├── entities/
│   │   ├── Player.ts           # movimento WASD, HP, regen
│   │   ├── Enemy.ts            # classe base (HP, dano contato, morte, ouro)
│   │   ├── enemies/            # Slime.ts, Bat.ts, Golem.ts (estendem Enemy)
│   │   └── projectiles/        # Spark.ts (tiro), Fireball.ts, FireTrailPatch.ts
│   ├── systems/
│   │   ├── SkillSystem.ts      # input mouse (tiro/melee) + Q/E/Espaço, cooldowns
│   │   ├── WaveSystem.ts       # composição, spawn em grupos, fila, intervalo
│   │   ├── CombatSystem.ts     # overlaps, aplicação de dano, kills, ouro
│   │   ├── Economy.ts          # ouro da run (add/spend)
│   │   ├── Arsenal.ts          # armas possuídas/equipadas, classe, compra/upgrade
│   │   ├── RunUpgradeSystem.ts # catálogo, níveis e modificadores da run
│   │   └── AudioSystem.ts      # ambiente e SFX procedurais via WebAudio
│   └── utils/
│       └── math.ts             # aimAngle(player, pointer), etc.
└── public/assets/              # spritesheet do player, inimigos e chão
```

## Decisões de implementação
1. **Pools**: projéteis e inimigos via `Phaser.GameObjects.Group` com `maxSize` e reuso (`get`/`killAndHide`). Nunca `new`/`destroy` por frame.
2. **Cooldowns**: timestamps (`scene.time.now`), não timers encadeados. `SkillSystem` guarda `readyAt[skill]`.
3. **Dano de contato**: `physics.add.overlap(player, enemiesGroup)` + cooldown por inimigo (`lastHitAt`), evita stunlock.
4. **HUD desacoplado**: `GameScene` emite eventos (`hp-changed`, `wave-started`, `gold-changed`, etc.) via `scene.events`; `HUDScene` só escuta. Zero referência direta.
5. **Rastro Ardente (E)**: a cada 100ms enquanto ativo, dropa um `FireTrailPatch` na posição do player (pool, máx ~30). Patch tem overlap com inimigos + tick de dano a cada 0.5s.
6. **Dash (Espaço)**: impulso curto na direção do WASD; parado, usa a direção do cursor. Sem invulnerabilidade no MVP.
7. **Assets com fallback**: `BootScene` carrega sprites pixel art; texturas geradas por código permanecem como fallback para VFX e assets ausentes.
8. **Inimigos**: `preUpdate` com steering simples — slime: seek direto; morcego: seek + seno perpendicular; golem: seek com aceleração lenta. Sem pathfinding (arena aberta).
9. **Player direcional**: spritesheet 4x4 com idle, dois passos e cast para baixo/direita/esquerda/cima.
10. **Servidor de desenvolvimento**: HMR desativado para evitar cenas Phaser antigas misturadas com código novo; mudanças exigem reload.
11. **Upgrades da run**: modificadores ficam num objeto compartilhado por `Player` e `SkillSystem`; aplicados por compra na Loja.
12. **Bosses**: continuam no pool de `Enemy`, com máquina de estados por timestamp e três fases baseadas em HP (>66%, 66–33%, <=33%). Pulo e grab possuem cooldowns independentes. Animação por rig de recortes do render (corpo + braços), ver `colossus-rig.json` + `tools/slice_colossus.py`. Todo dano passa pelo `CombatSystem`.
13. **Armas e economia**: botão esquerdo dispara a arma ranged equipada e o direito faz um golpe melee em cone, ambos lidos do `Arsenal` (restrição por classe). Inimigos têm `goldValue`; `CombatSystem.registerKill(gold)` credita na `Economy`. A `ShopScene` gasta ouro em melhorias e armas. Ver `WEAPONS.md` e `ECONOMY.md`.

## Ordem implementada
1. Setup Vite + Phaser, arena vazia, player WASD + câmera com zoom.
2. Ataque básico com mira no mouse.
3. Slime + CombatSystem (dano, morte, HP do player).
4. WaveSystem com ondas 1–3.
5. Skills Q, E e Espaço.
6. Morcego + Golem, ondas até 10 + scaling procedural.
7. HUD completo + GameOver + pausa.
8. Polish: partículas, telegraphs, tile de chão, áudio.
9. Sprites direcionais, feedback de combate e estado visual de vida baixa.
10. Escolha de upgrades após cada onda e modificadores acumuláveis.
11. Colosso de Cinzas nas ondas 5/10/15, barra de chefe, ataques telegrafados e recompensa.
12. Armas (tiro + melee em cone), ouro dropado e Loja entre ondas (substitui a escolha grátis).

## Critérios de pronto do MVP
- Run completa jogável: onda 1 → morte → restart, sem erro de console.
- 60 FPS estáveis com 15 inimigos + projéteis (verificar com pool).
- Todos os números de balance vindos de `balance.ts`.
- Cooldowns de Q/E/Espaço visíveis no HUD batem com `SKILLS.md`.
- Player muda direção e anima ao andar/castar.
- Dano causado e recebido possui feedback visual legível.
