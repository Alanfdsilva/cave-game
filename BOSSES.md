# Bosses

## Colosso de Cinzas

Chefe das ondas 5, 10 e 15. Usa o mesmo pool de inimigos, mas possui comportamento,
HUD e recompensa próprios.

### Stats base

| HP | Velocidade | Dano de contato | Resistência a knockback |
|---|---|---|---|
| 700 | 60 px/s | 0 | 85% |

Na onda 15, HP e dano recebem o scaling procedural definido em `balance.ts`.

### Fases por vida

#### Fase 1 — 100% até 66%

- Kit limitado ao giro de perto e ao pedregulho.
- Sem pulo e sem grab.
- Pedregulho: 350 ms de preparo, 500 ms de voo e raio 72.

#### Fase 2 — abaixo de 66% até acima de 33%

- Libera giro, pulo, grab e pedregulho.
- Pulo tem cooldown próprio de 3.4s.
- Grab tem preparo mais legível de 560 ms e cooldown próprio de 4.2s.
- O grab só é tentado depois do pulo quando o alvo escapou do giro.

#### Fase 3 — 33% até 0%

- Mantém todo o kit em ritmo agressivo.
- Velocidade de movimento sobe para 86 px/s.
- Pulo: 300 ms de preparo, 280 ms de viagem e cooldown de 1.7s.
- Grab: 220 ms de preparo e cooldown de 2s.
- Pedregulho: 160 ms de preparo, 260 ms de voo e raio ampliado para 110.
- Intervalo geral entre decisões cai para 600 ms.

### Regras dos ataques

- Giro: alcance de ativação 140, raio de dano 155 e dano 22.
- Pulo: alcance até 660, raio de pouso 105 e dano 28.
- Grab: alcance 480, faixa de 70, dano 8 e puxão para perto do giro.
- Pedregulho: dano 20; velocidade e área dependem da fase.

O pulo, o grab e o pedregulho travam a direção ou posição no início do telegraph,
então podem ser desviados.
O chefe não causa dano de contato.

### Feedback

- marcador de spawn maior;
- barra fixa de HP com nome no HUD;
- som grave ao entrar e ao impactar;
- explosão de partículas maior na morte;
- escolha especial entre 4 upgrades após a vitória.

### Asset

Sprite final: `public/assets/sprites/ash-colossus.png`.

Fonte com chroma e recorte intermediário:
`public/assets/sprites/source/`.
