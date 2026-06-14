# Armas

## Veterano e M4A4

O **Veterano** aceita armas `light`, `heavy` e `twoHanded` e inicia cada run com a **M4A4**.
A M4A4 é automática, tem magazine de 30 balas no nível inicial e um rig visual de duas mãos.

- **Q - Granada de impacto:** viaja até o cursor, mostra a área de impacto e explode em área.
- **E - Escopeta de combate:** tiro em cone de curto alcance com knockback e recuo do jogador.
  Não usa munição; sua recarga é somente o cooldown.

O combate físico do player usa duas armas equipadas, compradas/upadas na Loja com ouro.
Os números ficam em `src/config/balance.ts` (`weapons`), a lógica de posse/equipar/classe em
`src/systems/Arsenal.ts`, e o disparo/golpe em `src/systems/SkillSystem.ts`.

## Mãos e classes
Cada arma tem um peso (`hand`): `light` (uma mão leve), `heavy` (uma mão pesada) ou `twoHanded`.
Cada classe permite só certas mãos (`balance.classes`). O **Mago de Fogo** casta spells com uma
das mãos, então só usa armas **leves** — na prática, uma pistola + uma faca/adaga. Facão, machado
e machado de duas mãos existem no catálogo mas ficam travados para o mago (liberados em classes
futuras como Guerreiro).

## Botão esquerdo — arma de fogo (ranged)
Tiro contínuo enquanto segura o botão, mirado no cursor. Stats vêm da arma equipada
(`Arsenal.ranged()`): `damage`, `fireRate`, `speed`, `range`, `radius`. Ainda multiplicados pelos
modificadores da run (`basicDamage`, `basicFireRate`). Substitui a antiga Fagulha.

- **Pistola** (`light`) — arma inicial do mago, níveis 0–3.

## Botão direito — golpe melee em cone
Golpe em arco na direção do cursor, com cooldown próprio por arma (`Arsenal.melee()`):
`damage`, `coneAngleDeg`, `range`, `cooldownMs`. Acerta todos os inimigos dentro do arco e do
alcance (mesmo padrão de varredura da Rastro Ardente) e dá um leve knockback.

- **Faca / Adaga** (`light`) — disponíveis para o mago.
- **Facão / Machado** (`heavy`), **Machado de Duas Mãos** (`twoHanded`) — travados para o mago.

## Níveis e compra
Cada arma tem `levels[]` (0-based) com `cost` para chegar àquele nível. Comprar uma arma nova custa
o `cost` do nível 0 e a equipa; upar custa o `cost` do próximo nível. Tudo passa pela Loja
(ver `ECONOMY.md`).
