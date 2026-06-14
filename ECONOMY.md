# Economia e Loja

## Ouro
Moeda única da run. Creditado automaticamente ao matar inimigos (sem catar drops) e em bônus.
Números em `src/config/balance.ts` (`economy`); estado em `src/systems/Economy.ts`.

- Por inimigo: `economy.gold[kind]` (creditado em `CombatSystem.registerKill` via `Enemy.goldValue`).
- Bônus ao limpar a onda: `waveClearBonus`.
- Bônus extra ao derrotar o chefe: `bossClearBonus` (além do ouro do próprio boss).

O HUD mostra o ouro atual (evento `GOLD_CHANGED`).

## Loja (entre ondas)
Substitui a antiga escolha grátis de upgrade. Ao limpar a onda, abre a `ShopScene`
(`src/scenes/ShopScene.ts`) com o jogo pausado. **Tudo é comprado com ouro:**

- **Melhorias de stat** — o catálogo de `RunUpgradeSystem` (vitalidade, velocidade, dano, etc.).
  Compráveis várias vezes; o custo sobe a cada nível já adquirido (`upgradeCost`).
- **Armas** — comprar/upar/equipar ranged e melee (ver `WEAPONS.md`). Itens de classe inválida
  aparecem travados.

O botão **"Próxima onda"** (ou Enter) fecha a Loja e retoma o interlúdio até a próxima onda.
As compras chamam handlers no `GameScene` (`buyUpgrade`, `buyRanged`, `buyMelee`, `equipRanged`,
`equipMelee`, `closeShop`), que validam o saldo via `Economy.trySpend`.
