import { describe, it, expect } from "vitest";
import { Economy } from "./Economy";
import { Arsenal } from "./Arsenal";
import { BALANCE } from "../config/balance";

// Cena mínima — Economy/Arsenal só usam scene.events.emit.
const fakeScene = () => ({ events: { emit: () => {} } }) as unknown as Phaser.Scene;

describe("Economy", () => {
  it("credita e gasta corretamente", () => {
    const e = new Economy(fakeScene());
    expect(e.gold).toBe(0);
    e.add(50);
    expect(e.gold).toBe(50);
    expect(e.trySpend(60)).toBe(false); // sem saldo
    expect(e.gold).toBe(50);
    expect(e.trySpend(30)).toBe(true);
    expect(e.gold).toBe(20);
  });
});

describe("Arsenal (mago)", () => {
  it("começa com a pistola nível 0 equipada e sem melee", () => {
    const a = new Arsenal(fakeScene(), new Economy(fakeScene()));
    expect(a.rangedLevelOf("pistol")).toBe(0);
    expect(a.isRangedEquipped("pistol")).toBe(true);
    expect(a.meleeLevelOf("knife")).toBe(-1);
    expect(a.melee()).toBeNull();
  });

  it("restringe armas pesadas/2-mãos para o mago", () => {
    const eco = new Economy(fakeScene());
    eco.add(1000);
    const a = new Arsenal(fakeScene(), eco);
    expect(a.canUseMelee("knife")).toBe(true);
    expect(a.canUseMelee("machete")).toBe(false); // heavy
    expect(a.canUseMelee("axe2h")).toBe(false); // twoHanded
    expect(a.buyMelee("axe2h")).toBe(false); // classe bloqueia mesmo com ouro
    expect(eco.gold).toBe(1000); // nada gasto
  });

  it("compra e upa armas leves consumindo ouro", () => {
    const eco = new Economy(fakeScene());
    eco.add(1000);
    const a = new Arsenal(fakeScene(), eco);

    const knifeCost = BALANCE.weapons.melee.knife.levels[0].cost;
    expect(a.buyMelee("knife")).toBe(true);
    expect(a.meleeLevelOf("knife")).toBe(0);
    expect(a.isMeleeEquipped("knife")).toBe(true);
    expect(eco.gold).toBe(1000 - knifeCost);
    expect(a.melee()?.damage).toBe(BALANCE.weapons.melee.knife.levels[0].damage);

    // upar a pistola: custo do nível 1
    const upCost = BALANCE.weapons.ranged.pistol.levels[1].cost;
    const before = eco.gold;
    expect(a.buyRanged("pistol")).toBe(true);
    expect(a.rangedLevelOf("pistol")).toBe(1);
    expect(eco.gold).toBe(before - upCost);
    expect(a.ranged().damage).toBe(BALANCE.weapons.ranged.pistol.levels[1].damage);
  });

  it("não compra sem ouro suficiente", () => {
    const eco = new Economy(fakeScene());
    eco.add(5);
    const a = new Arsenal(fakeScene(), eco);
    expect(a.buyMelee("knife")).toBe(false);
    expect(a.meleeLevelOf("knife")).toBe(-1);
  });
});

describe("Arsenal (veterano)", () => {
  it("comeca com a M4A4 equipada e aceita armas de duas maos", () => {
    const a = new Arsenal(fakeScene(), new Economy(fakeScene()), "rifleman");
    expect(a.rangedLevelOf("m4a4")).toBe(0);
    expect(a.isRangedEquipped("m4a4")).toBe(true);
    expect(a.ranged().magSize).toBe(BALANCE.weapons.ranged.m4a4.levels[0].magSize);
    expect(a.canUseMelee("axe2h")).toBe(true);
  });
});
