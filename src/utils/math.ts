import Phaser from "phaser";

// Ângulo do ponto de origem até o cursor (em coordenadas de mundo).
export function aimAngle(fromX: number, fromY: number, worldX: number, worldY: number): number {
  return Math.atan2(worldY - fromY, worldX - fromX);
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

// Ponto aleatório numa das 4 bordas do mundo, garantindo distância mínima do player.
export function randomBorderSpawn(
  worldW: number,
  worldH: number,
  playerX: number,
  playerY: number,
  minDist: number,
  margin = 40
): { x: number; y: number } {
  for (let i = 0; i < 16; i++) {
    const side = Phaser.Math.Between(0, 3);
    let x = 0;
    let y = 0;
    switch (side) {
      case 0: // topo
        x = Phaser.Math.Between(margin, worldW - margin);
        y = margin;
        break;
      case 1: // direita
        x = worldW - margin;
        y = Phaser.Math.Between(margin, worldH - margin);
        break;
      case 2: // baixo
        x = Phaser.Math.Between(margin, worldW - margin);
        y = worldH - margin;
        break;
      default: // esquerda
        x = margin;
        y = Phaser.Math.Between(margin, worldH - margin);
        break;
    }
    if (dist(x, y, playerX, playerY) >= minDist) return { x, y };
  }
  // Fallback: empurra pra borda oposta ao player.
  const x = playerX < worldW / 2 ? worldW - margin : margin;
  const y = playerY < worldH / 2 ? worldH - margin : margin;
  return { x, y };
}
