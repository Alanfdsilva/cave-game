# Roadmap

## Fase 7.1 - Segundo personagem: Veterano concluída

- Tela de seleção de personagem antes da run.
- Spritesheet direcional com idle, caminhada e ação.
- M4A4 automática com recarga e apoio de duas mãos.
- Q com granada no cursor, telegraph e explosão em área.
- E com escopeta em cone, knockback e recuo do jogador.
- HUD adaptado ao kit selecionado.

## Fase 0 — Planejamento ✅
Estes documentos.

## Fase 1 — Core jogável (placeholders) ✅
Passos 1–4 do `ARCHITECTURE.md`: player, ataque básico, slime, ondas 1–3.
**Entrega:** dá pra jogar e morrer no browser.

## Fase 2 — Kit completo ✅
Passos 5–6: skills Q/E/Espaço, 3 inimigos, 10 ondas + scaling infinito.
**Entrega:** loop completo do MVP com formas geométricas.

## Fase 3 — Apresentação ✅
Passos 7–8: HUD, game over, pausa, partículas, telegraphs, chão tileado.
**Entrega:** MVP completo, ainda com arte placeholder estilizada.

## Fase 4 — Arte Kakele + áudio ✅
Sprites pixel art (player humanoide 32x48 com idle, caminhada e cast em quatro direções; inimigos 32x32; VFX), ambiente e SFX.
Refinamentos concluídos: escala humana do player, animações direcionais, feedback de dano, barras de HP dos inimigos, números flutuantes, respiração e vinheta de vida baixa.
**Entrega:** MVP visualmente completo e jogável.

## Fase 5 — Progressão da run ✅
Upgrades entre ondas: pausa após limpar a onda, escolha de 3 melhorias e aplicação imediata na run.
**Entrega:** runs com builds diferentes e mais rejogabilidade.

## Fase 6 — Bosses ✅
Boss nas ondas 5/10/15, com ataques telegrafados e recompensa especial.
**Entrega:** picos de desafio e objetivos intermediários.

## Fase 6.5 — Armas, economia e Loja ✅
Botão esquerdo vira arma de fogo equipada (pistola) e botão direito vira golpe melee em cone;
inimigos dropam ouro; a tela entre ondas vira uma Loja onde se compra melhorias de stat e
armas (com restrição de classe). Ver `WEAPONS.md` e `ECONOMY.md`.
**Entrega:** eixo de progressão por ouro/armas e dois novos modos de ataque.

## Fase 7 — Conteúdo (próxima)
Personagens Água / Terra / Ar, cada um com ataque básico e 3 skills próprias.
**Entrega:** estilos de jogo diferentes usando a mesma estrutura.

## Fase 8 — Persistência
High score, melhor onda e estatísticas em `localStorage`.
**Entrega:** progresso local simples entre sessões.

## Estado atual
O MVP, a progressão da run, os bosses e o sistema de armas/economia estão concluídos. As Fases 7–8 são as próximas expansões.
