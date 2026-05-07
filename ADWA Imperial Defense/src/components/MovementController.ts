import * as Phaser from 'phaser';

/**
 * Handles 8-directional top-down movement for the hero sprite.
 */
export class MovementController {
  private sprite: Phaser.Physics.Arcade.Sprite;
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys;
  private speed: number;
  
  // Custom keys for WASD
  private keys: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };

  constructor(scene: Phaser.Scene, sprite: Phaser.Physics.Arcade.Sprite, speed: number = 200) {
    this.sprite = sprite;
    this.speed = speed;
    
    // Default arrow keys
    this.cursors = scene.input.keyboard!.createCursorKeys();
    
    // WASD keys
    this.keys = scene.input.keyboard!.addKeys('W,A,S,D') as any;
  }

  update() {
    let velocityX = 0;
    let velocityY = 0;

    // Horizontal movement
    if (this.keys.A.isDown || this.cursors.left.isDown) {
      velocityX = -1;
    } else if (this.keys.D.isDown || this.cursors.right.isDown) {
      velocityX = 1;
    }

    // Vertical movement
    if (this.keys.W.isDown || this.cursors.up.isDown) {
      velocityY = -1;
    } else if (this.keys.S.isDown || this.cursors.down.isDown) {
      velocityY = 1;
    }

    // Normalize velocity so diagonal movement isn't faster
    if (velocityX !== 0 || velocityY !== 0) {
      const length = Math.sqrt(velocityX * velocityX + velocityY * velocityY);
      velocityX /= length;
      velocityY /= length;
      
      // Play walking animation if applicable
      // e.g. this.sprite.play('Hero_walk', true);
    } else {
      // e.g. this.sprite.play('Hero_idle');
    }

    // Apply velocity
    this.sprite.setVelocity(velocityX * this.speed, velocityY * this.speed);
  }
}
