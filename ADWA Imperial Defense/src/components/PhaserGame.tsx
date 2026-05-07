import React, { useEffect, useRef } from 'react';
import * as Phaser from 'phaser';

interface PhaserGameProps {
  mode?: string;
  coins?: number;
  ownedWeapons?: string[];
  equippedWeapon?: string;
  onScoreUpdate: (score: number) => void;
  onHealthUpdate: (health: number) => void;
  onGameOver: (score: number) => void;
  onWaveUpdate: (wave: number, progress: number) => void;
  onWeaponChange: (weapon: string) => void;
  onCoinCollected: () => void;
  initialWeaponLevels: number[];
}

const PhaserGame: React.FC<PhaserGameProps> = ({ 
  mode,
  coins,
  ownedWeapons,
  equippedWeapon,
  onScoreUpdate, 
  onHealthUpdate, 
  onGameOver,
  onWaveUpdate,
  onWeaponChange,
  onCoinCollected,
  initialWeaponLevels
}) => {
  const gameContainerRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Phaser.Game | null>(null);

  const modeRef = useRef(mode);
  useEffect(() => {
    modeRef.current = mode;
    if (gameRef.current) {
      gameRef.current.events.emit('SET_MODE', mode);
    }
  }, [mode]);

  // Sync React state down to Phaser global event emitter
  useEffect(() => {
    if (gameRef.current) {
      gameRef.current.events.emit('SYNC_DATA', { coins, ownedWeapons, equippedWeapon });
    }
  }, [coins, ownedWeapons, equippedWeapon]);

  useEffect(() => {
    if (!gameContainerRef.current) return;

    const WEAPONS = [
      { 
        name: 'IMPERIAL RIFLE', 
        fireRate: 400, 
        recoil: 15, 
        shake: 0.005,
        damage: 10,
        speed: 1500,
        type: 'pierce',
        spread: 0
      },
      { 
        name: 'MAXIM GUN', 
        fireRate: 80, 
        recoil: 5, 
        shake: 0.002,
        damage: 5,
        speed: 1200,
        type: 'rapid',
        spread: 5
      },
      { 
        name: 'MOUNTAIN ARTILLERY', 
        fireRate: 1200, 
        recoil: 40, 
        shake: 0.02,
        damage: 100,
        speed: 800,
        type: 'lob',
        spread: 0
      },
      { 
        name: 'GRENADE LAUNCHER', 
        fireRate: 400, 
        recoil: 20, 
        shake: 0.015,
        damage: 60,
        speed: 900,
        type: 'grenade',
        spread: 0
      }
    ];

    class MainScene extends Phaser.Scene {
      private player!: Phaser.Physics.Arcade.Sprite;
      private enemyGroup!: Phaser.Physics.Arcade.Group;
      private bulletGroup!: Phaser.Physics.Arcade.Group;
      private enemyBulletGroup!: Phaser.Physics.Arcade.Group;
      private powerupGroup!: Phaser.Physics.Arcade.Group;
      private coinGroup!: Phaser.Physics.Arcade.Group;
      private background!: Phaser.GameObjects.TileSprite;
      private goArrow!: Phaser.GameObjects.Text;
      private keys!: any;
      private score: number = 0;
      private health: number = 100;
      private wave: number = 1;
      private waveTimer: number = 0;
      private lastFired: number = 0;
      private currentWeaponIndex: number = 0;
      private weaponLevels: number[] = [...initialWeaponLevels, 1, 1, 1, 0].slice(0, 4);
      private isGameOver: boolean = false;
      private isInvulnerable: boolean = false;
      private bossActive: boolean = false;
      private lastBossWave: number = 0;
      private spawnTimer: number = 0;
      private shieldGraphic?: Phaser.GameObjects.Arc;
      private isFiring: boolean = false;
      private playerSpeedMult: number = 1.0;
      private fireRateMult: number = 1.0;
      private isFlying: boolean = false;
      private killCombo: number = 0;
      private comboResetTimer?: Phaser.Time.TimerEvent;
      private comboText!: Phaser.GameObjects.Text;
      private healthBarBgs: Map<Phaser.GameObjects.GameObject, Phaser.GameObjects.Rectangle> = new Map();
      private healthBars: Map<Phaser.GameObjects.GameObject, Phaser.GameObjects.Rectangle> = new Map();
      private powerupEndTimes: Map<string, number> = new Map();
      private powerupDurations: Map<string, number> = new Map();
      private dashCooldown: number = 0;
      private lastMeleeTime: number = 0;
      private isDashing: boolean = false;
      private energy: number = 100;
      private energyBg!: Phaser.GameObjects.Rectangle;
      private energyBar!: Phaser.GameObjects.Rectangle;
      private energyText!: Phaser.GameObjects.Text;
      private sparkEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
      private smokeEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
      private explosionEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
      private wasInAir: boolean = false;
      private hasSebastopol: boolean = false;
      public comboCount: number = 0;

      constructor() {
        super('MainScene');
      }

      private makeTexture(key: string, fn: (g: Phaser.GameObjects.Graphics) => void, w: number, h: number) {
        const g = this.make.graphics({ x: 0, y: 0 });
        fn(g);
        g.generateTexture(key, w, h);
        g.destroy();
      }

      private showWaveBanner(wave: number) {
        const isBoss = wave % 5 === 0;
        const txt = isBoss ? `WARNING: WAVE ${wave} — BOSS INCOMING` : `— WAVE ${wave} —`;
        const color = isBoss ? '#ff00ff' : '#ffff00';
        const size = isBoss ? '52px' : '44px';
        const banner = this.add.text(this.scale.width / 2, 200, txt, {
            fontSize: size, fontStyle: 'bold', color: color, stroke: '#000000', strokeThickness: 6
        }).setOrigin(0.5).setDepth(2001).setAlpha(0);

        this.tweens.add({ targets: banner, alpha: 1, duration: 300 });
        this.tweens.add({ targets: banner, alpha: 0, duration: 300, delay: 2300, onComplete: () => banner.destroy() });
      }

      private destroyEnemyHealthBar(enemy: Phaser.GameObjects.GameObject) {
        if (this.healthBarBgs.has(enemy)) {
          this.healthBarBgs.get(enemy)!.destroy();
          this.healthBarBgs.delete(enemy);
        }
        if (this.healthBars.has(enemy)) {
          this.healthBars.get(enemy)!.destroy();
          this.healthBars.delete(enemy);
        }
      }

      private switchWeapon(index: number) {
        if (this.currentWeaponIndex === index) return;
        this.currentWeaponIndex = index;
        const lvl = this.weaponLevels[index];
        const wName = lvl > 1 ? `${WEAPONS[index].name} LVL ${lvl}` : WEAPONS[index].name;
        onWeaponChange(wName);
        
        // Persist globally
        const evt = new CustomEvent('EQUIP_WEAPON', { detail: { id: WEAPONS[index].name.toUpperCase() } });
        window.dispatchEvent(evt);
        
        const flash = this.add.rectangle(this.scale.width/2, this.scale.height/2, this.scale.width, this.scale.height, 0xffffff, 0.1).setOrigin(0.5).setDepth(2500);
        this.tweens.add({ targets: flash, alpha: 0, duration: 150, onComplete: () => flash.destroy() });
      }

      preload() {
        this.load.on('loaderror', (fileObj: any) => {
          console.warn('Handling missing/corrupt image:', fileObj.key);
          
          // Generate a fallback texture based on the key
          let w = 225, h = 278, color = 0x888888;
          if (fileObj.key === 'bg_field') { w = 1280; h = 720; color = 0x334433; }
          else if (fileObj.key === 'enemy') { color = 0xff0000; }
          else if (fileObj.key === 'enemy_elite') { color = 0xff00ff; }
          else if (fileObj.key.startsWith('hero')) { color = 0x00ffff; }
          
          this.makeTexture(fileObj.key, g => {
            g.fillStyle(color, 1);
            g.fillRect(0, 0, w, h);
            g.lineStyle(4, 0xffffff, 1);
            g.strokeRect(0, 0, w, h);
          }, w, h);
        });

        // Character Poses
        this.load.image('hero_idle', '/hero.png');
        this.load.image('hero_walk_1', '/Hero_walk_1.png');
        this.load.image('hero_walk_2', '/Hero_walk_2.png');
        this.load.image('hero_walk_3', '/Hero_walk_3.png');
        this.load.image('hero_walk_4', '/Hero_walk_4.png');
        this.load.image('hero_aim', '/2.png');
        this.load.image('hero_fire', '/3.png');
        this.load.image('enemy', '/enemy.png');
        this.load.image('enemy_elite', '/enemy_elite.png');
        this.load.image('icon_sebastopol', '/sebastopol.png');

        // Backgrounds
        this.load.image('bg_field', '/bg_field.png');
      }

      create() {
        const { width, height } = this.scale;
        const GROUND_Y = 660;

        // --- Infinite Background Setup ---
        this.background = this.add.tileSprite(640, 360, 1280, 720, 'bg_field');
        this.background.setDepth(0).setScrollFactor(0);

        // --- Visual Assets Fallbacks ---
        this.makeTexture('bullet_unit', g => { g.fillStyle(0xffeb3b, 1); g.fillRect(0, 0, 15, 5); }, 15, 5);
        this.makeTexture('cannon_ball_unit', g => { g.fillStyle(0x424242, 1); g.fillCircle(15, 15, 15); }, 30, 30);
        this.makeTexture('emerald_crate', g => { g.fillStyle(0x10b981, 0.4); g.fillRect(0, 0, 40, 40); }, 40, 40);
        this.makeTexture('thalers', g => { g.fillStyle(0xffd700, 1); g.fillCircle(16, 16, 14); }, 32, 32);

        // Power-up Textures
        this.makeTexture('powerup_speed', g => { 
          g.fillStyle(0xff0000, 1); g.fillCircle(20, 20, 18);
          g.fillStyle(0xffffff, 1); g.fillTriangle(10, 25, 20, 10, 30, 25);
        }, 40, 40);

        this.makeTexture('powerup_attack', g => {
          g.fillStyle(0x0000ff, 1); g.fillCircle(20, 20, 18);
          g.fillStyle(0xffffff, 1); g.fillRect(15, 10, 10, 20);
        }, 40, 40);

        this.makeTexture('powerup_fly', g => {
          g.fillStyle(0x9c27b0, 1); g.fillCircle(20, 20, 18);
          g.fillStyle(0xffffff, 1); g.fillEllipse(20, 20, 15, 5);
        }, 40, 40);

        this.makeTexture('spark_tex', g => { g.fillStyle(0xffff00, 1); g.fillCircle(2, 2, 2); }, 4, 4);
        this.makeTexture('smoke_tex', g => { g.fillStyle(0xcccccc, 1); g.fillCircle(8, 8, 8); }, 16, 16);
        this.makeTexture('flare_tex', g => { g.fillStyle(0xff5500, 1); g.fillCircle(8, 8, 8); }, 16, 16);

        this.makeTexture('token_maxim', g => {
          g.fillStyle(0x424242, 1); g.fillCircle(20, 20, 18);
          g.fillStyle(0xffff00, 1); g.fillRect(10, 18, 20, 4);
        }, 40, 40);

        this.makeTexture('token_artillery', g => {
          g.fillStyle(0x37474f, 1); g.fillCircle(20, 20, 18);
          g.fillStyle(0xffffff, 1); g.fillCircle(20, 20, 8);
        }, 40, 40);

        this.makeTexture('token_grenade_launcher', g => {
          g.fillStyle(0x1a4314, 1); g.fillCircle(20, 20, 18);
          g.fillStyle(0x00ff00, 1); g.fillEllipse(20, 20, 10, 15);
        }, 40, 40);

        this.makeTexture('token_upgrade', g => {
          g.fillStyle(0xffaa00, 1); g.fillCircle(20, 20, 18);
          g.fillStyle(0xffffff, 1); 
          g.fillRect(16, 10, 8, 20);
          g.fillRect(10, 16, 20, 8);
        }, 40, 40);

        // 'GO!' Arrow UI
        this.goArrow = this.add.text(width - 100, height / 2, 'GO!', {
          fontSize: '64px',
          fontStyle: 'bold',
          color: '#ffff00',
          stroke: '#000000',
          strokeThickness: 8
        }).setOrigin(0.5).setDepth(2000).setVisible(false);
        this.tweens.add({
          targets: this.goArrow,
          x: width - 50,
          duration: 500,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut'
        });

        // Invisible Ground for physics
        this.makeTexture('ground', g => { g.fillStyle(0x000000, 0); g.fillRect(0, 0, 128, 64); }, 128, 64);

        // Ground Layer (Invisible)
        const ground = this.add.tileSprite(640, GROUND_Y + 32, 12800, 64, 'ground').setScrollFactor(0).setDepth(6);
        this.physics.add.existing(ground, true);

        // Hero: Emperor Menelik II
        this.player = this.physics.add.sprite(400, GROUND_Y, 'hero_idle');
        this.player.setDepth(100);
        this.player.setCollideWorldBounds(true).setGravityY(2000);
        this.updateHeroTexture('hero_idle');

        // Particle Emitters
        this.sparkEmitter = this.add.particles(0, 0, 'spark_tex', {
          speed: { min: 100, max: 400 },
          angle: { min: 0, max: 360 },
          scale: { start: 1.5, end: 0 },
          lifespan: 400,
          gravityY: 600,
          emitting: false
        });
        this.sparkEmitter.setDepth(200);

        this.smokeEmitter = this.add.particles(0, 0, 'smoke_tex', {
          speed: { min: 20, max: 80 },
          angle: { min: 200, max: 340 },
          scale: { start: 1, end: 3 },
          alpha: { start: 0.5, end: 0 },
          lifespan: 800,
          emitting: false
        });
        this.smokeEmitter.setDepth(190);

        this.explosionEmitter = this.add.particles(0, 0, 'flare_tex', {
          speed: { min: 100, max: 500 },
          angle: { min: 0, max: 360 },
          scale: { start: 2, end: 0 },
          blendMode: 'ADD',
          lifespan: 600,
          gravityY: 0,
          emitting: false
        });
        this.explosionEmitter.setDepth(210);

        // Camera stays static in this scrolling style (we move the world)
        this.cameras.main.setBounds(0, 0, width, height);

        // Groups
        this.enemyGroup = this.physics.add.group();
        this.bulletGroup = this.physics.add.group({
          classType: Phaser.Physics.Arcade.Sprite,
          maxSize: 100,
          runChildUpdate: false
        });
        this.enemyBulletGroup = this.physics.add.group({
          classType: Phaser.Physics.Arcade.Sprite,
          maxSize: 50,
          runChildUpdate: false
        });
        this.powerupGroup = this.physics.add.group();
        this.coinGroup = this.physics.add.group();

        this.physics.add.collider(this.player, ground);
        this.physics.add.collider(this.enemyGroup, ground);
        this.physics.add.collider(this.powerupGroup, ground, (powerupObj: any) => {
          if (powerupObj.getData && powerupObj.getData('type') === 'sebastopol') {
            if (powerupObj.body) {
              powerupObj.body.allowGravity = false;
            }
            if (typeof powerupObj.setVelocity === 'function') {
              powerupObj.setVelocity(0, 0);
            }
            if (typeof powerupObj.setBounce === 'function') {
              powerupObj.setBounce(0);
            }
            if (typeof powerupObj.setDragX === 'function') {
              powerupObj.setDragX(10000);
            }
          }
        });
        this.physics.add.collider(this.coinGroup, ground);
        this.physics.add.overlap(this.bulletGroup, this.enemyGroup, this.hitEnemy, undefined, this);
        this.physics.add.overlap(this.player, this.enemyGroup, this.hitPlayer, undefined, this);
        this.physics.add.overlap(this.player, this.enemyBulletGroup, this.hitPlayerByBullet, undefined, this);
        this.physics.add.overlap(this.player, this.powerupGroup, this.collectPowerup, undefined, this);
        this.physics.add.overlap(this.player, this.coinGroup, this.collectCoin, undefined, this);

        this.comboText = this.add.text(width / 2, 80, '', {
            fontSize: '48px', fontStyle: 'bold', color: '#ff5500', stroke: '#ffffff', strokeThickness: 4
        }).setOrigin(0.5).setDepth(2000).setAlpha(0);

        this.showWaveBanner(1);

        this.energyBg = this.add.rectangle(width / 2, height - 30, 400, 15, 0x000000, 0.8).setOrigin(0.5, 0.5).setDepth(2000).setScrollFactor(0);
        this.energyBar = this.add.rectangle(width / 2 - 200, height - 30, 400, 15, 0x00aaff, 1).setOrigin(0, 0.5).setDepth(2001).setScrollFactor(0);
        this.energyText = this.add.text(width / 2, height - 50, 'ENERGY', {
            fontSize: '14px', fontStyle: 'bold', color: '#00aaff', stroke: '#000000', strokeThickness: 4
        }).setOrigin(0.5, 0.5).setDepth(2002).setScrollFactor(0);

        this.keys = this.input.keyboard!.addKeys('W,A,S,D,SPACE,ONE,TWO,THREE,FOUR,SHIFT,Q,E,G,ESC');
        
        // Match initial equippedWeapon
        const initWeaponIdx = WEAPONS.findIndex(w => w.name.toUpperCase() === (equippedWeapon || 'IMPERIAL RIFLE'));
        if (initWeaponIdx !== -1) {
          this.currentWeaponIndex = initWeaponIdx;
        }

        const lvl = this.weaponLevels[this.currentWeaponIndex];
        const wName = lvl > 1 ? `${WEAPONS[this.currentWeaponIndex].name} LVL ${lvl}` : WEAPONS[this.currentWeaponIndex].name;
        onWeaponChange(wName);

        this.game.events.on('SYNC_DATA', (data: any) => {
          if (data.equippedWeapon) {
            const idx = WEAPONS.findIndex(w => w.name.toUpperCase() === data.equippedWeapon);
            if (idx !== -1) {
              this.switchWeapon(idx);
            }
          }
        });

        // Initialize state based on mode
        const checkMode = (newMode: string) => {
           if (newMode === 'store') {
             this.scene.pause();
             if (!this.scene.isActive('ArsenalScene')) {
               this.scene.launch('ArsenalScene');
             }
           } else if (newMode === 'playing') {
             this.scene.resume();
             if (this.scene.isActive('ArsenalScene')) {
               this.scene.stop('ArsenalScene');
             }
           }
        };

        this.game.events.on('SET_MODE', checkMode);
        
        // Initial setup for current mode
        if (modeRef.current === 'store') {
          checkMode('store');
        }
      }

      update(time: number, delta: number) {
        if (this.isGameOver) return;

        if (Phaser.Input.Keyboard.JustDown(this.keys.ESC)) {
            this.scene.pause();
            this.scene.launch('PauseScene', { onGameOver: onGameOver });
            return;
        }

        const width = this.scale.width;
        const speed = 450 * this.playerSpeedMult;
        let scrollAmount = 0;

        // Energy Regeneration
        if (this.energy < 100) {
            this.energy = Math.min(100, this.energy + 15 * (delta / 1000));
        }
        this.energyBar.scaleX = Math.max(0, this.energy / 100);

        // ABILITY: Dash Logic (Requires 30 Energy)
        if (Phaser.Input.Keyboard.JustDown(this.keys.SHIFT) && time > this.dashCooldown && !this.isDashing && this.energy >= 30) {
            this.energy -= 30;
            this.isDashing = true;
            this.isInvulnerable = true;
            this.dashCooldown = time + 1200; // 1.2s cooldown
            
            // Visual Dash Effect
            const ghost = this.add.sprite(this.player.x, this.player.y, this.player.texture.key).setOrigin(0.5, 1).setTint(0x00ffff).setAlpha(0.6);
            ghost.setDisplaySize(this.player.displayWidth, this.player.displayHeight);
            ghost.flipX = this.player.flipX;
            this.tweens.add({ targets: ghost, alpha: 0, duration: 300, onComplete: () => ghost.destroy() });

            // Apply burst
            this.player.setVelocityX(this.player.flipX ? -1500 : 1500);
            this.player.setVelocityY(0);
            
            this.time.delayedCall(200, () => {
                this.isDashing = false;
                if (!this.shieldGraphic && !this.powerupEndTimes.has('shield')) this.isInvulnerable = false;
            });
        }

        // ABILITY: Sebastopol or Deployable Energy Shield 
        if (Phaser.Input.Keyboard.JustDown(this.keys.Q)) {
            if (this.hasSebastopol) {
                this.fireSebastopol();
            } else if (this.energy >= 50 && !this.isInvulnerable) {
                this.energy -= 50;
                this.isInvulnerable = true;
                
                if (this.shieldGraphic) this.shieldGraphic.destroy();
                this.shieldGraphic = this.add.circle(this.player.x, this.player.y, 75, 0x00aaff, 0.3).setDepth(150);
                this.tweens.add({ targets: this.shieldGraphic, alpha: 0.1, duration: 150, yoyo: true, repeat: -1 });
                
                // Record as a short duration deployable shield (3 seconds)
                this.powerupEndTimes.set('shield_ability', time + 3000);
                this.powerupDurations.set('shield_ability', 3000);

                this.time.delayedCall(3000, () => {
                    if (!this.powerupEndTimes.has('shield')) { // Only remove if a real shield powerup isn't active
                        this.isInvulnerable = false;
                        this.shieldGraphic?.destroy();
                        this.shieldGraphic = undefined;
                    }
                });
            }
        }

        // ABILITY: Grenade Throw (Requires 20 Energy)
        if (Phaser.Input.Keyboard.JustDown(this.keys.G) && this.energy >= 20) {
            this.energy -= 20;
            this.updateHeroTexture('hero_fire');
            this.time.delayedCall(150, () => this.updateHeroTexture('hero_idle'));

            const dir = this.player.flipX ? -1 : 1;
            const muzzleX = this.player.x;
            const muzzleY = this.player.y - 120;
            
            const bullet = this.bulletGroup.get(muzzleX, muzzleY, 'cannon_ball_unit');
            if (bullet) {
              bullet.setActive(true).setVisible(true).setOrigin(0.5, 0.5).setScale(0.8).setTint(0x00ff00);
              bullet.setData('type', 'small_explosion');
              bullet.setData('radiusScale', 0.8);
              if (bullet.body) {
                bullet.body.enable = true;
                bullet.setVelocity(800 * dir, -500);
                bullet.setGravityY(1000);
                bullet.body.allowGravity = true;
              }
            }
        }

        if (!this.isDashing) {
          // Gravity/Flight logic
          if (this.isFlying) {
            this.player.setGravityY(0);
            if (this.keys.W.isDown) this.player.setVelocityY(-speed);
            else if (this.keys.S.isDown) this.player.setVelocityY(speed);
            else this.player.setVelocityY(0);
          } else {
            this.player.setGravityY(2000);
            // Jump mechanic
            if (this.keys.W.isDown && this.player.body!.blocked.down) {
              this.player.setVelocityY(-950);
            }
          }

          // Run-and-Gun Movement
          if (this.keys.A.isDown) { 
            this.player.setVelocityX(-speed); 
            this.player.setFlipX(true); 
          }
          else if (this.keys.D.isDown) { 
            // Scroll logic: if past middle, scroll world instead of moving further right
            if (this.player.x >= width / 2) {
              this.player.setVelocityX(0);
              this.player.x = width / 2; // Lock to middle
              scrollAmount = 5; // Pixels to scroll
              this.background.tilePositionX += scrollAmount;
              this.player.setFlipX(false);
            } else {
              this.player.setVelocityX(speed);
              this.player.setFlipX(false);
            }
          }
          else { this.player.setVelocityX(0); }
        }

        // Check landing for dust
        const isBlockedDown = this.player.body!.blocked.down;
        if (!this.wasInAir && !isBlockedDown) {
           this.wasInAir = true;
        } else if (this.wasInAir && isBlockedDown) {
           this.wasInAir = false;
           this.smokeEmitter.explode(10, this.player.x, this.player.y);
        }

        // Progressive Scrolling for other objects
        if (scrollAmount > 0) {
          this.enemyGroup.getChildren().forEach((enemy: any) => enemy.x -= scrollAmount);
          this.enemyBulletGroup.getChildren().forEach((b: any) => b.x -= scrollAmount);
          this.powerupGroup.getChildren().forEach((p: any) => p.x -= scrollAmount);
          this.coinGroup.getChildren().forEach((c: any) => c.x -= scrollAmount);
          this.bulletGroup.getChildren().forEach((b: any) => b.x -= scrollAmount);
        }

        // GO! Feedback
        const enemyCount = this.enemyGroup.countActive();
        if (enemyCount === 0 && this.player.x >= width / 2 - 10) {
          this.goArrow.setVisible(true);
        } else {
          this.goArrow.setVisible(false);
        }

        // PRO MECHANIC: Manual Melee / Parry (E)
        if (Phaser.Input.Keyboard.JustDown(this.keys.E) && time > this.lastMeleeTime) {
            this.lastMeleeTime = time + 800;
            const nearbyEnemy = this.enemyGroup.getChildren().find((e: any) => {
                return Phaser.Math.Distance.Between(this.player.x, this.player.y, e.x, e.y) < 120;
            });
            if (nearbyEnemy) {
                this.performMelee(nearbyEnemy as Phaser.Physics.Arcade.Sprite);
            } else {
                this.isFiring = true;
                const slash = this.add.circle(this.player.x + (this.player.flipX ? -60 : 60), this.player.y - 120, 60, 0xaaaaaa, 0.4).setDepth(200);
                this.tweens.add({ targets: slash, scale: 1.5, alpha: 0, duration: 150, onComplete: () => slash.destroy() });
                this.time.delayedCall(250, () => this.isFiring = false);
            }
        }

        // Combat
        if (this.keys.SPACE.isDown) {
          if (time > this.lastFired) {
            this.fireWeapon(time);
            const lvl = this.weaponLevels[this.currentWeaponIndex];
            const baseFireRate = WEAPONS[this.currentWeaponIndex].fireRate;
            let finalFireRate = baseFireRate;
            if (this.currentWeaponIndex !== 2) { 
              finalFireRate = baseFireRate / Math.pow(1.15, lvl - 1);
            }
            this.lastFired = time + (finalFireRate * this.fireRateMult);
          }
        } else if (!this.isFiring) {
           if (this.keys.A.isDown || this.keys.D.isDown) {
              const walkFrames = ['hero_walk_1', 'hero_walk_2', 'hero_walk_3', 'hero_walk_4'];
              const frameIndex = Math.floor(time / 100) % 4;
              this.updateHeroTexture(walkFrames[frameIndex]);
           } else if (time > this.lastFired + 800 && this.player.texture.key !== 'hero_idle') {
              this.updateHeroTexture('hero_idle');
           }
        }

        if (Phaser.Input.Keyboard.JustDown(this.keys.ONE)) {
           // Cycle through owned weapons
           let nextIdx = this.currentWeaponIndex;
           let iterations = 0;
           do {
             nextIdx = (nextIdx + 1) % WEAPONS.length;
             iterations++;
           } while (!ownedWeapons?.includes(WEAPONS[nextIdx].name.toUpperCase()) && iterations < WEAPONS.length);
           
           if (nextIdx !== this.currentWeaponIndex && ownedWeapons?.includes(WEAPONS[nextIdx].name.toUpperCase())) {
             this.switchWeapon(nextIdx);
           }
        }
        if (Phaser.Input.Keyboard.JustDown(this.keys.TWO) && ownedWeapons?.includes(WEAPONS[1].name.toUpperCase())) this.switchWeapon(1);
        if (Phaser.Input.Keyboard.JustDown(this.keys.THREE) && ownedWeapons?.includes(WEAPONS[2].name.toUpperCase())) this.switchWeapon(2);
        if (Phaser.Input.Keyboard.JustDown(this.keys.FOUR) && ownedWeapons?.includes(WEAPONS[3].name.toUpperCase())) this.switchWeapon(3);

        // Wave Tracking
        if (!this.bossActive) {
          this.waveTimer += delta;
          if (this.waveTimer > 30000) {
            this.wave++;
            this.waveTimer = 0;
            this.showWaveBanner(this.wave);

            if (this.wave % 5 === 0 && this.lastBossWave !== this.wave) {
               this.spawnBoss();
            }
          }
        }
        onWaveUpdate(this.wave, this.bossActive ? 1 : Math.min(this.waveTimer / 30000, 1));

        // Spawn Swarm (less frequent if boss active)
        this.spawnTimer += delta;
        const spawnDelay = this.bossActive ? 2000 : Math.max(800, 2500 - (this.wave * 150));
        if (this.spawnTimer > spawnDelay && enemyCount < (this.bossActive ? 4 : 8)) {
          this.spawnSwarm();
          this.spawnTimer = 0;
        }

        // Enemy AI
        this.enemyGroup.getChildren().forEach((enemy: any) => {
          const pattern = enemy.getData('pattern');
          const moveDir = this.player.x > enemy.x ? 1 : -1;
          const distance = Phaser.Math.Distance.Between(this.player.x, this.player.y, enemy.x, enemy.y);

          if (pattern === 'BOSS') {
            if (enemy.x > Number(this.game.config.width) - 200) {
              enemy.setVelocityX(-(50 + this.wave * 2));
            } else {
              enemy.setVelocityX(Math.sin(time / 500) * 80);
              enemy.y = (enemy.getData('startY') || enemy.y) + Math.sin(time / 400) * 30;
            }

            if (distance < 1200) {
              if (!enemy.getData('lastFired') || time > enemy.getData('lastFired')) {
                 this.bossFire(enemy, time);
                 enemy.setData('lastFired', time + Math.max(1000, 2500 - this.wave * 80));
              }
            }
          } else if (pattern === 'CHARGER') {
            // High speed, low drag
            enemy.setVelocityX((250 + this.wave * 15) * moveDir);
          } else if (pattern === 'SKIRMISHER') {
            // Evasive sine-wave movement
            enemy.setVelocityX((100 + this.wave * 10) * moveDir);
            enemy.y = (enemy.getData('startY') || enemy.y) + Math.sin(time / 200) * 50;
            if (!enemy.getData('startY')) enemy.setData('startY', enemy.y);
          } else {
            // STALKER / DEFAULT: Suppressing fire behavior
            // Move slowly, but fire more accurately/frequently
            if (distance > 400) {
              enemy.setVelocityX((80 + this.wave * 8) * moveDir);
            } else if (distance < 250) {
              enemy.setVelocityX(-(80 + this.wave * 8) * moveDir); // Back away
            } else {
              enemy.setVelocityX(0); // Hold position
            }
          }
          
          if (distance < 700 && pattern !== 'BOSS') {
            let fireInterval = 1500;
            if (pattern === 'STALKER') fireInterval = 1000; // Fires faster
            if (pattern === 'CHARGER') fireInterval = 3000; // Barely fires

            if (!enemy.getData('lastFired') || time > enemy.getData('lastFired')) {
              this.enemyFire(enemy, time);
              enemy.setData('lastFired', time + (fireInterval + Math.random() * 1000) / (1 + this.wave * 0.05));
            }
          }

          if (enemy.x < -400) {
            this.destroyEnemyHealthBar(enemy);
            enemy.destroy();
          } else {
            const isBoss = enemy.getData('isBoss');
            const barWidth = isBoss ? 300 : 60;
            const barHeight = isBoss ? 12 : 6;
            const hp = enemy.getData('health');
            const maxHp = enemy.getData('maxHealth');
            if (hp !== undefined && maxHp !== undefined) {
              const pct = Phaser.Math.Clamp(hp / maxHp, 0, 1);
              let color = 0x00ff66;
              if (pct < 0.25) color = 0xff3300;
              else if (pct < 0.5) color = 0xffcc00;

              if (!this.healthBarBgs.has(enemy)) {
                const bg = this.add.rectangle(0, 0, barWidth, barHeight, 0x000000, 0.8).setOrigin(0, 0.5).setDepth(200);
                const fg = this.add.rectangle(0, 0, barWidth * pct, barHeight, color, 1).setOrigin(0, 0.5).setDepth(201);
                this.healthBarBgs.set(enemy, bg);
                this.healthBars.set(enemy, fg);
              }

              const bg = this.healthBarBgs.get(enemy)!;
              const fg = this.healthBars.get(enemy)!;
              
              const eHeight = enemy.displayHeight || enemy.height;
              bg.setPosition(enemy.x - barWidth / 2, enemy.y - eHeight - 20);
              fg.setPosition(bg.x, bg.y);
              fg.setScale(pct, 1);
              fg.fillColor = color;
            }
          }
        });

        // Bullet Pool Cleanup
        const GROUND_Y = 660; // using local ref
        this.bulletGroup.getChildren().forEach((bullet: any) => {
          if (bullet.active && (bullet.x < -100 || bullet.x > width + 100 || bullet.y < -100 || bullet.y > GROUND_Y + 100)) {
            this.deactivateBullet(bullet);
          }
        });
        this.enemyBulletGroup.getChildren().forEach((bullet: any) => {
          if (bullet.active && (bullet.x < -100 || bullet.x > width + 100 || bullet.y < -100 || bullet.y > GROUND_Y + 100)) {
            this.deactivateBullet(bullet);
          }
        });

        // Shield HUD
        if (this.shieldGraphic) {
          this.shieldGraphic.x = this.player.x;
          this.shieldGraphic.y = this.player.y;
        }

        // --- Active Powerup HUD ---
        let drawY = this.scale.height - 30;
        const now = time;
        ['speed', 'attack', 'fly', 'shield'].forEach(key => {
            if (this.powerupEndTimes.has(key)) {
                const endTime = this.powerupEndTimes.get(key)!;
                const dur = this.powerupDurations.get(key)!;
                if (now < endTime) {
                    const pct = Math.max((endTime - now) / dur, 0);
                    let color = 0xffffff;
                    let name = key.toUpperCase();
                    if (key === 'speed') color = 0xff0000;
                    if (key === 'attack') { color = 0x0000ff; name = 'RAPID FIRE'; }
                    if (key === 'fly') color = 0x9c27b0;
                    if (key === 'shield') color = 0x10b981;

                    const bg = this.add.rectangle(20, drawY, 150, 10, 0x000000, 0.5).setOrigin(0, 0.5).setDepth(2000);
                    const fg = this.add.rectangle(20, drawY, 150 * pct, 10, color, 1).setOrigin(0, 0.5).setDepth(2001);
                    const txt = this.add.text(20, drawY - 15, name, { fontSize: '14px', fontStyle: 'bold', stroke: '#000', strokeThickness: 3 }).setOrigin(0, 0.5).setDepth(2002);
                    
                    this.time.delayedCall(16, () => {
                        bg.destroy(); fg.destroy(); txt.destroy();
                    });
                    drawY -= 40;
                } else {
                    this.powerupEndTimes.delete(key);
                    this.powerupDurations.delete(key);
                }
            }
        });
      }

      private updateHeroTexture(key: string) {
        let texKey = key;
        
        const isTextureValid = (k: string) => {
           if (!this.textures.exists(k)) return false;
           const tex = this.textures.get(k);
           // Prevent using 1x1 empty placeholder images
           if (tex && tex.get() && tex.get().width <= 1) return false;
           return true;
        };

        if (!isTextureValid(texKey)) {
           // Fallback logic
           if (isTextureValid('hero_idle')) {
               texKey = 'hero_idle';
           } else if (isTextureValid('hero_aim')) {
               texKey = 'hero_aim';
           } else {
               return;
           }
        }

        if (this.player.texture.key !== texKey) {
          this.player.setTexture(texKey);
        }
        
        let targetWidth = 225;
        let targetHeight = 278;

        this.player.setDisplaySize(targetWidth, targetHeight);
        this.player.setOrigin(0.5, 1);

        if (this.player.body) {
           const body = this.player.body as Phaser.Physics.Arcade.Body;
           body.setSize(this.player.width * 0.4, this.player.height);
           body.setOffset(this.player.width * 0.3, 0);
        }
      }

      private fireSebastopol() {
         console.log("BOOM! Sebastopol deployed!");
         this.hasSebastopol = false;

         // Screen shake
         this.cameras.main.shake(500, 0.02);

         // Circular AOE visual
         const flash = this.add.circle(this.player.x, this.player.y, 400, 0xff00ff, 0.6).setDepth(2500);
         this.tweens.add({ targets: flash, scale: 2, alpha: 0, duration: 800, onComplete: () => flash.destroy() });
         
         // Damage enemies
         const damage = 500;
         this.enemyGroup.getChildren().forEach((enemy: any) => {
             const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, enemy.x, enemy.y);
             if (dist < 800) { // Large range
                 enemy.setData('health', enemy.getData('health') - damage);
                 if (enemy.getData('health') <= 0) {
                     // Trigger death effects
                     this.explosionEmitter.explode(30, enemy.x, enemy.y);
                     this.smokeEmitter.explode(20, enemy.x, enemy.y);
                     
                     this.score += enemy.getData('isBoss') ? 5000 : 100;
                     // We don't drop items for Sebastopol kills to avoid screen clutter on huge clears
                     
                     this.destroyEnemyHealthBar(enemy);
                     enemy.destroy();
                 } else {
                     enemy.setTint(0xffffff);
                     this.time.delayedCall(100, () => enemy.clearTint());
                 }
             }
         });
         
         // Update score after clearing swarm
         onScoreUpdate(this.score);
      }

      private deactivateBullet(bullet: Phaser.Physics.Arcade.Sprite) {
        bullet.setActive(false);
        bullet.setVisible(false);
        if (bullet.body) {
          bullet.body.enable = false;
        }
      }

      private enemyFire(enemy: Phaser.Physics.Arcade.Sprite, time: number) {
        this.tweens.add({
            targets: enemy,
            angle: enemy.flipX ? -5 : 5,
            duration: 100,
            yoyo: true
        });

        // Actual Projectile
        const bullet = this.enemyBulletGroup.get(enemy.x - (enemy.flipX ? 40 : -40), enemy.y - 120, 'bullet_unit');
        if (bullet) {
          bullet.setActive(true);
          bullet.setVisible(true);
          bullet.setTint(0xff0000);
          bullet.setOrigin(0.5, 0.5);
          if (bullet.body) {
            bullet.body.enable = true;
            const dir = this.player.x < enemy.x ? -1 : 1;
            bullet.setVelocity(dir * 500, (this.player.y - enemy.y + 100) * 0.5);
            (bullet.body as Phaser.Physics.Arcade.Body).allowGravity = false;
          }
          
          // Enemy Muzzle Flash
          const flash = this.add.circle(bullet.x, bullet.y, 10, 0xff0000, 1).setDepth(150);
          this.tweens.add({ targets: flash, scale: 2, alpha: 0, duration: 60, onComplete: () => flash.destroy() });
        }
      }

      private calculateMuzzlePos() {
        const dir = this.player.flipX ? -1 : 1;
        return {
          x: this.player.x + (dir * 90),
          y: this.player.y - 165
        };
      }

      private fireWeapon(time: number) {
        // --- Auto-Melee check ---
        const nearbyEnemy = this.enemyGroup.getChildren().find((e: any) => {
          return Phaser.Math.Distance.Between(this.player.x, this.player.y, e.x, e.y) < 80;
        });

        if (nearbyEnemy) {
          this.performMelee(nearbyEnemy as Phaser.Physics.Arcade.Sprite);
          return;
        }

        if (this.isFiring) return;
        this.isFiring = true;

        this.updateHeroTexture('hero_aim');

        this.time.delayedCall(50, () => {
          this.updateHeroTexture('hero_fire');
          this.shootBullet();

          this.time.delayedCall(100, () => {
            this.updateHeroTexture('hero_aim');
            this.isFiring = false;
          });
        });
      }

      private performMelee(enemy: Phaser.Physics.Arcade.Sprite) {
        this.isFiring = true;
        // Visual Slash Effect
        const slash = this.add.circle(this.player.x + (this.player.flipX ? -50 : 50), this.player.y - 120, 60, 0xffffff, 0.6).setDepth(200);
        this.tweens.add({
          targets: slash,
          scale: 1.5,
          alpha: 0,
          duration: 100,
          onComplete: () => slash.destroy()
        });

        // Knockback and Damage
        const knockDir = enemy.x > this.player.x ? 1 : -1;
        enemy.setVelocity(knockDir * 600, -200);
        this.hitEnemy({ getData: () => 'slash', x: enemy.x, y: enemy.y }, enemy);
        
        this.time.delayedCall(200, () => {
          this.isFiring = false;
        });
      }

      shootBullet() {
        const weapon = WEAPONS[this.currentWeaponIndex];
        const lvl = this.weaponLevels[this.currentWeaponIndex];
        const dir = this.player.flipX ? -1 : 1;
        const muzzle = this.calculateMuzzlePos();

        const texture = (weapon.type === 'lob' || weapon.type === 'grenade') ? 'cannon_ball_unit' : 'bullet_unit';
        
        let shots = 1;
        if (weapon.type === 'rapid') {
          shots = lvl >= 4 ? 3 : (lvl >= 2 ? 2 : 1);
        } else if (weapon.type === 'pierce') {
          shots = lvl >= 3 ? 3 : (lvl >= 2 ? 2 : 1);
        }

        for (let i = 0; i < shots; i++) {
          const bullet = this.bulletGroup.get(muzzle.x, muzzle.y, texture);

          if (bullet) {
            bullet.setActive(true);
            bullet.setVisible(true);
            bullet.setOrigin(0.5, 0.5);
            bullet.setData('type', weapon.type === 'lob' ? 'explosion' : (weapon.type === 'grenade' ? 'small_explosion' : weapon.type));
            
            if (weapon.type === 'lob' || weapon.type === 'grenade') {
              const extraScale = 1 + (lvl - 1) * 0.3;
              if (weapon.type === 'grenade') bullet.setTint(0x00ff00);
              bullet.setScale(weapon.type === 'grenade' ? 0.7 * extraScale : extraScale);
              bullet.setData('radiusScale', weapon.type === 'grenade' ? 0.8 * extraScale : extraScale);
            } else {
               bullet.setScale(1);
               bullet.clearTint();
            }
            
            if (bullet.body) {
              bullet.body.enable = true;
              if (weapon.type === 'lob' || weapon.type === 'grenade') {
                const throwSpeed = weapon.type === 'grenade' ? 800 : 600;
                const upSpeed = weapon.type === 'grenade' ? -400 : -600;
                bullet.setVelocity(throwSpeed * dir, upSpeed);
                bullet.setGravityY(1200);
                bullet.body.allowGravity = true;
              } else {
                let spreadAngle = Phaser.Math.DegToRad((Math.random() - 0.5) * weapon.spread);
                if (shots > 1) {
                  const angleOffset = (i - (shots - 1) / 2) * 10;
                  spreadAngle += Phaser.Math.DegToRad(angleOffset);
                }
                const baseSpeed = weapon.type === 'rapid' ? weapon.speed : weapon.speed * 1.5;
                const shootSpeed = baseSpeed * Math.pow(1.05, lvl - 1);
                bullet.setVelocity(Math.cos(spreadAngle) * shootSpeed * dir, Math.sin(spreadAngle) * shootSpeed);
                bullet.body.allowGravity = false;
                bullet.setGravityY(0);
              }
            }
          }
        }

        // Muzzle Flash
        const flash = this.add.circle(muzzle.x, muzzle.y, 16, 0xffff00, 1).setDepth(150);
        this.tweens.add({ targets: flash, scale: 2.5, alpha: 0, duration: 60, onComplete: () => flash.destroy() });
        
        this.cameras.main.shake(100, weapon.shake);
      }

      spawnBoss() {
        this.bossActive = true;
        this.lastBossWave = this.wave;
        
        const width = Number(this.game.config.width);
        const y = 660; // GROUND_Y
        
        // Spawn far right
        const boss = this.enemyGroup.create(width + 200, y, 'enemy_elite');
        if (!boss) return;
        boss.setDisplaySize(400, 500); // Massive size
        boss.setOrigin(0.5, 1);
        boss.flipX = true;
        boss.setTint(0xff00ff); // Purple boss
        boss.setDepth(110);
        
        // Physics
        if (boss.body) {
           const body = boss.body as Phaser.Physics.Arcade.Body;
           body.setSize(boss.width * 0.5, boss.height * 0.8);
           body.setOffset(boss.width * 0.25, boss.height * 0.2);
           body.setAllowGravity(false);
        }
        
        // Boss Stats
        const hp = 5000 + (this.wave * 1200);
        boss.setData('health', hp);
        boss.setData('maxHealth', hp);
        boss.setData('isBoss', true);
        boss.setData('pattern', 'BOSS');
        boss.setData('startY', y);
        
        // Initial entry
        boss.setVelocityX(-(80 + this.wave * 5));
        
        // Boss title text
        const bossText = this.add.text(width / 2, 150, 'WARNING: BOSS APPROACHING', {
            fontSize: '48px',
            fontFamily: 'sans-serif',
            fontStyle: 'bold',
            color: '#ff00ff',
            stroke: '#ffffff',
            strokeThickness: 6
        }).setOrigin(0.5).setAlpha(0).setDepth(200);
        
        this.tweens.add({
            targets: bossText,
            alpha: 1,
            yoyo: true,
            hold: 3000,
            duration: 500,
            onComplete: () => bossText.destroy()
        });
      }

      bossFire(enemy: any, time: number) {
         const muzzleX = enemy.x - 100;
         const muzzleY = enemy.y - 200;
         
         const flash = this.add.circle(muzzleX, muzzleY, 40, 0xff00ff, 1).setDepth(150);
         this.tweens.add({ targets: flash, scale: 3, alpha: 0, duration: 200, onComplete: () => flash.destroy() });
         
         const numShots = 5 + Math.floor(Math.min(5, this.wave / 5));
         for (let i = 0; i < numShots; i++) {
           const bullet = this.enemyBulletGroup.get(muzzleX, muzzleY, 'token_artillery');
           if (bullet && bullet.body) {
             bullet.setActive(true);
             bullet.setVisible(true);
             bullet.setScale(1.5);
             bullet.body.enable = true;
             
             bullet.body.allowGravity = true;
             bullet.setGravityY(600); // Lobs
             
             const angleRange = 60;
             const startAngle = 180 + (90 - angleRange/2);
             const angle = Phaser.Math.DegToRad(startAngle + (i * (angleRange / Math.max(1, (numShots - 1))))); 
             
             const speed = 700 + (Math.random() * 200) + (this.wave * 10);
             bullet.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
           }
         }
      }

      spawnSwarm() {
        const waveSize = Math.max(1, Math.floor((2 + Math.floor(this.wave / 2)) * 0.3));
        this.spawnNormalSwarm(waveSize);
      }

      private spawnNormalSwarm(size: number) {
        const GROUND_Y = 660;
        const width = this.scale.width;
        for (let i = 0; i < size; i++) {
          this.time.delayedCall(i * 300, () => {
            const isElite = Math.random() > 0.85;
            const x = width + 100 + (i * 50);
            this.createEnemy(x, GROUND_Y, isElite);
          });
        }
      }

      private createEnemy(x: number, y: number, isElite: boolean) {
        const type = isElite ? 'enemy_elite' : 'enemy';
        const enemy = this.enemyGroup.create(x, y, type);
        if (!enemy) return null;

        enemy.setOrigin(0.5, 1);
        enemy.flipX = true;
        enemy.setDisplaySize(225, 278);
        
        if (enemy.body) {
          const body = enemy.body as Phaser.Physics.Arcade.Body;
          body.setSize(enemy.width * 0.6, enemy.height);
          body.setOffset(0, 0);
          body.setAllowGravity(false);
        }
        enemy.setDepth(100);
        
        const health = isElite ? 100 : 40;
        enemy.setData('health', health);
        enemy.setData('maxHealth', health);

        const speed = -(130 + Math.random() * 30 + (this.wave * 5));
        enemy.setVelocityX(speed);

        // Pattern Assignment
        const patterns = ['STALKER', 'CHARGER', 'SKIRMISHER'];
        const pattern = isElite ? 'STALKER' : patterns[Math.floor(Math.random() * patterns.length)];
        enemy.setData('pattern', pattern);
        enemy.setData('startY', y);

        // Visual tells
        if (pattern === 'CHARGER') {
          enemy.setTint(0xff6666); // Reddish for aggressive
        } else if (pattern === 'STALKER') {
          enemy.setTint(0x6666ff); // Bluish for calculated
        } else if (pattern === 'SKIRMISHER') {
          enemy.setTint(0x66ff66); // Greenish for evasive
        }

        return enemy;
      }

      hitEnemy(bullet: any, enemy: any) {
        const type = typeof bullet.getData === 'function' ? bullet.getData('type') : 'melee';
        
        if (type === 'explosion') {
            const rScale = bullet.getData('radiusScale') || 1;
            this.triggerArtilleryBurst(bullet.x, bullet.y, rScale, false);
            this.deactivateBullet(bullet);
            return;
        }
        if (type === 'small_explosion') {
            const rScale = bullet.getData('radiusScale') || 0.8;
            this.triggerArtilleryBurst(bullet.x, bullet.y, rScale, true);
            this.deactivateBullet(bullet);
            return;
        }
        
        // 1. Impact Visuals (White Flash)
        enemy.setTint(0xffffff);
        this.sparkEmitter.explode(10, enemy.x, enemy.y);
        this.time.delayedCall(60, () => { 
          if(enemy.active) {
            const pattern = enemy.getData('pattern');
            if (pattern === 'CHARGER') enemy.setTint(0xff6666);
            else if (pattern === 'STALKER') enemy.setTint(0x6666ff);
            else if (pattern === 'SKIRMISHER') enemy.setTint(0x66ff66);
            else enemy.clearTint();
          }
        });

        // 2. High-Impact Knockback
        const knockDir = bullet.x < enemy.x ? 1 : -1;
        enemy.x += knockDir * 15;
        if (enemy.body) {
          enemy.setVelocityX(knockDir * 300);
        }

        // Damage
        const lvl = this.weaponLevels[this.currentWeaponIndex];
        const finalDamage = WEAPONS[this.currentWeaponIndex].damage * (1 + (lvl - 1) * 0.5);
        const damage = type === 'slash' ? 100 : finalDamage;
        enemy.setData('health', enemy.getData('health') - damage);
        
        if (bullet.active && type !== 'pierce' && type !== 'slash') this.deactivateBullet(bullet);
        
        if (enemy.getData('health') <= 0) {
           this.score += enemy.getData('isBoss') ? 5000 : 100;
           
           this.killCombo++;
           if (this.comboResetTimer) this.comboResetTimer.remove();
           this.comboResetTimer = this.time.delayedCall(3000, () => {
               this.tweens.add({ targets: this.comboText, alpha: 0, duration: 300 });
               this.killCombo = 0;
           });

           let comboLabel = '';
           if (this.killCombo >= 10) comboLabel = `${this.killCombo}X MASSACRE!`;
           else if (this.killCombo >= 6) comboLabel = `${this.killCombo}X RAMPAGE!`;
           else if (this.killCombo >= 3) comboLabel = `${this.killCombo}X COMBO!`;

           if (comboLabel !== '') {
               this.comboText.setText(comboLabel);
               this.comboText.setAlpha(1);
               this.comboText.setScale(1.4);
               this.tweens.add({ targets: this.comboText, scale: 1, duration: 150 });
           }

           if (this.killCombo > 2) {
               this.score += (this.killCombo - 2) * 25;
           }
           
           onScoreUpdate(this.score);
           
           this.comboCount++;
           if (this.comboCount >= 3) {
               const drop = this.powerupGroup.create(enemy.x, enemy.y - 100, 'icon_sebastopol');
               if (drop) {
                   drop.setData('type', 'sebastopol');
                   drop.setScale(0.5);
                   if (drop.body) {
                       drop.setVelocity(Phaser.Math.Between(-100, 100), -400);
                       (drop.body as Phaser.Physics.Arcade.Body).setBounce(0);
                       (drop.body as Phaser.Physics.Arcade.Body).setDragX(10000);
                       drop.setGravityY(1000);
                   }
                   this.comboCount = 0;
               }
           }
           
           if (enemy.getData('isBoss')) {
              this.bossActive = false;
              
              // Spawn multiple drops for boss
              for (let i = 0; i < 5; i++) {
                 const coin = this.coinGroup.create(enemy.x, enemy.y - 100, 'thalers');
                 if (coin && coin.body) {
                   coin.setVelocity(Phaser.Math.Between(-300, 300), -500);
                   (coin.body as Phaser.Physics.Arcade.Body).setBounce(0.5).setDragX(50);
                   coin.setGravityY(1000);
                 }
              }
              const upgrade = this.powerupGroup.create(enemy.x, enemy.y - 100, 'token_upgrade');
              upgrade.setData('type', 'upgrade_token');
              if (upgrade && upgrade.body) {
                 upgrade.setVelocity(Phaser.Math.Between(-100, 100), -400);
                 (upgrade.body as Phaser.Physics.Arcade.Body).setBounce(0.5).setDragX(50);
                 upgrade.setGravityY(1000);
              }
           }
           
           // Loot Drops
           const dropRoll = Math.random();
           if (dropRoll < (enemy.getData('isBoss') ? 1.0 : 0.8)) {
             const lootType = Math.random();
             let item;
             if (lootType < 0.1) {
               item = this.powerupGroup.create(enemy.x, enemy.y - 100, 'powerup_fly');
               item.setData('type', 'fly');
             } else if (lootType < 0.25) {
               item = this.powerupGroup.create(enemy.x, enemy.y - 100, 'token_upgrade');
               item.setData('type', 'upgrade_token');
             } else if (lootType < 0.35) {
               item = this.powerupGroup.create(enemy.x, enemy.y - 100, 'powerup_speed');
               item.setData('type', 'speed');
             } else if (lootType < 0.45) {
               item = this.powerupGroup.create(enemy.x, enemy.y - 100, 'token_maxim');
               item.setData('type', 'weapon_1');
             } else if (lootType < 0.55) {
               item = this.powerupGroup.create(enemy.x, enemy.y - 100, 'token_artillery');
               item.setData('type', 'weapon_2');
             } else if (lootType < 0.65) {
               item = this.powerupGroup.create(enemy.x, enemy.y - 100, 'token_grenade_launcher');
               item.setData('type', 'weapon_3');
             } else if (lootType < 0.75) {
               item = this.powerupGroup.create(enemy.x, enemy.y - 100, 'powerup_attack');
               item.setData('type', 'attack');
             } else if (lootType < 0.85) {
               item = this.powerupGroup.create(enemy.x, enemy.y - 100, 'emerald_crate');
               item.setData('type', 'shield');
             } else {
               item = this.coinGroup.create(enemy.x, enemy.y - 100, 'thalers');
             }
             
             if (item && item.body) {
               item.setVelocity(Phaser.Math.Between(-100, 100), -400);
               (item.body as Phaser.Physics.Arcade.Body).setBounce(0.5);
               (item.body as Phaser.Physics.Arcade.Body).setDragX(50);
               item.setGravityY(1000);
             }
           }
           
           // Screen Shake on Kill
           this.cameras.main.shake(150, 0.015);
           
           this.explosionEmitter.explode(30, enemy.x, enemy.y);
           this.smokeEmitter.explode(20, enemy.x, enemy.y);
           
           this.destroyEnemyHealthBar(enemy);
           enemy.destroy();
        }
      }

      triggerArtilleryBurst(x: number, y: number, radiusScale: number = 1, isGrenade: boolean = false) {
        const baseRadius = isGrenade ? 70 : 120;
        const rad = baseRadius * radiusScale;
        const color = isGrenade ? 0x00ff00 : 0xff5722;
        const area = this.add.circle(x, y, rad, color, 0.4).setDepth(150);
        this.tweens.add({ targets: area, scale: 2.5, alpha: 0, duration: 500, onComplete: () => area.destroy() });
        this.cameras.main.shake(300, (isGrenade ? 0.02 : 0.04) * radiusScale);
        
        let dmg = 0;
        if (!isGrenade) {
          const wLvl = this.weaponLevels[2];
          dmg = WEAPONS[2].damage * (1 + (wLvl - 1) * 0.4);
        } else {
          const wLvl = this.weaponLevels.length > 3 ? this.weaponLevels[3] : 1;
          dmg = WEAPONS[3].damage * (1 + (wLvl - 1) * 0.4);
        }

        this.enemyGroup.getChildren().forEach((e: any) => {
          if (Phaser.Math.Distance.Between(x, y, e.x, e.y) < rad * 1.5) {
             e.setData('health', e.getData('health') - dmg);
             if (e.getData('health') <= 0) this.hitEnemy({ getData: () => 'explosion_kill' }, e);
          }
        });
      }

      hitPlayer(p: any, enemy: any) {
        if (this.isInvulnerable) { 
           if (this.isDashing) {
              if (!enemy.getData('isBoss')) enemy.setData('health', 0);
              this.hitEnemy({ getData: () => 'slash', x: enemy.x, y: enemy.y, active: true }, enemy);
           } else {
              // Just bounce them off if regular shield
              enemy.x += (enemy.x > this.player.x ? 50 : -50);
           }
           return; 
        }
        this.destroyEnemyHealthBar(enemy);
        enemy.destroy();
        this.health -= 20;
        this.playerHitEffects();
      }

      hitPlayerByBullet(p: any, bullet: any) {
        if (this.isInvulnerable) { this.deactivateBullet(bullet); return; }
        this.deactivateBullet(bullet);
        this.health -= 10;
        this.playerHitEffects();
      }

      private playerHitEffects() {
        onHealthUpdate(this.health);
        this.cameras.main.flash(300, 255, 0, 0);
        this.cameras.main.shake(200, 0.01);
        
        // Brief white tint
        this.player.setTint(0xff0000);
        this.time.delayedCall(100, () => this.player.clearTint());

        if (this.health <= 0 && !this.isGameOver) { 
          this.isGameOver = true; 
          onGameOver(this.score); 
        }
      }

      collectCoin(p: any, coin: any) {
        coin.destroy();
        this.score += 50;
        onScoreUpdate(this.score);
        onCoinCollected();
        
        // Floating Text FX
        const text = this.add.text(this.player.x, this.player.y - 40, '+50', { 
           fontSize: '20px', 
           fontStyle: 'bold',
           color: '#ffd700' 
        }).setOrigin(0.5);
        this.tweens.add({ targets: text, y: text.y - 60, alpha: 0, duration: 800, onComplete: () => text.destroy() });
      }

      collectPowerup(p: any, item: any) {
        const type = item.getData('type');
        item.destroy();

        const textStyle = { fontSize: '24px', fontStyle: 'bold', stroke: '#000', strokeThickness: 4 };
        let popupText = '';
        let color = '#fff';

        if (type === 'fly') {
          popupText = 'FLIGHT!'; color = '#9c27b0';
          this.isFlying = true;
          this.powerupEndTimes.set('fly', this.time.now + 10000);
          this.powerupDurations.set('fly', 10000);
          this.time.delayedCall(10000, () => this.isFlying = false);
        } else if (type === 'speed') {
          popupText = 'SPEED UP!'; color = '#ff0000';
          this.playerSpeedMult = 1.8;
          this.powerupEndTimes.set('speed', this.time.now + 10000);
          this.powerupDurations.set('speed', 10000);
          this.time.delayedCall(10000, () => this.playerSpeedMult = 1.0);
        } else if (type === 'attack') {
          popupText = 'RAPID FIRE!'; color = '#0000ff';
          this.fireRateMult = 0.4;
          this.powerupEndTimes.set('attack', this.time.now + 10000);
          this.powerupDurations.set('attack', 10000);
          this.time.delayedCall(10000, () => this.fireRateMult = 1.0);
        } else if (type === 'upgrade_token') {
          this.weaponLevels[this.currentWeaponIndex]++;
          const lvl = this.weaponLevels[this.currentWeaponIndex];
          popupText = `WEAPON UPGRADE LVL ${lvl}!`; color = '#ffaa00';
          onWeaponChange(`${WEAPONS[this.currentWeaponIndex].name} LVL ${lvl}`);
        } else if (type === 'weapon_1') {
          popupText = 'MAXIM GUN!'; color = '#ffff00';
          this.switchWeapon(1);
        } else if (type === 'weapon_2') {
          popupText = 'ARTILLERY!'; color = '#cfd8dc';
          this.switchWeapon(2);
        } else if (type === 'weapon_3') {
          popupText = 'GRENADE LAUNCHER!'; color = '#32cd32';
          this.switchWeapon(3);
        } else if (type === 'shield') {
          popupText = 'SHIELD!'; color = '#10b981';
          this.isInvulnerable = true;
          this.powerupEndTimes.set('shield', this.time.now + 8000);
          this.powerupDurations.set('shield', 8000);
          if (this.shieldGraphic) this.shieldGraphic.destroy();
          this.shieldGraphic = this.add.circle(this.player.x, this.player.y, 75, 0x10b981, 0.3).setDepth(150);
          this.tweens.add({ targets: this.shieldGraphic, alpha: 0.1, duration: 150, yoyo: true, repeat: -1 });
          this.time.delayedCall(8000, () => {
            this.isInvulnerable = false;
            this.shieldGraphic?.destroy();
            this.shieldGraphic = undefined;
          });
        } else if (type === 'sebastopol') {
          popupText = 'SEBASTOPOL!'; 
          color = '#ff00ff';
          this.hasSebastopol = true;
        }

        const text = this.add.text(this.player.x, this.player.y - 60, popupText, { ...textStyle, color }).setOrigin(0.5);
        this.tweens.add({ targets: text, y: text.y - 100, alpha: 0, duration: 1000, onComplete: () => text.destroy() });
      }
    }

    class PauseScene extends Phaser.Scene {
      constructor() {
        super('PauseScene');
      }

      create(data: { onGameOver: (score: number) => void }) {
        const width = this.scale.width;
        const height = this.scale.height;

        this.add.rectangle(0, 0, width, height, 0x000000, 0.7).setOrigin(0, 0);

        this.add.text(width / 2, height / 2 - 150, 'PAUSED', {
            fontSize: '48px',
            fontFamily: 'sans-serif',
            fontStyle: 'bold',
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 6
        }).setOrigin(0.5);

        this.createButton(width / 2, height / 2 - 20, 'BACK TO GAME', () => {
            this.scene.resume('MainScene');
            this.scene.stop();
        });

        this.createButton(width / 2, height / 2 + 60, 'SETTINGS', () => {
            console.log('Settings clicked (placeholder)');
        });

        this.createButton(width / 2, height / 2 + 140, 'QUIT TO MAIN MENU', () => {
             const mainScene = this.scene.get('MainScene') as any;
             if (data.onGameOver && mainScene) {
                 data.onGameOver(mainScene.score);
             }
             this.scene.stop('MainScene');
             this.scene.stop();
        });

        if (this.input.keyboard) {
            this.input.keyboard.on('keydown-ESC', () => {
                this.scene.resume('MainScene');
                this.scene.stop();
            });
        }
      }

      private createButton(x: number, y: number, text: string, callback: () => void) {
        const btn = this.add.container(x, y);
        const bg = this.add.rectangle(0, 0, 300, 60, 0x222222, 1).setStrokeStyle(2, 0xaaaaaa);
        const txt = this.add.text(0, 0, text, {
            fontSize: '24px',
            fontFamily: 'sans-serif',
            fontStyle: 'bold',
            color: '#ffffff'
        }).setOrigin(0.5);

        btn.add([bg, txt]);
        btn.setSize(300, 60);
        btn.setInteractive({ useHandCursor: true });

        btn.on('pointerover', () => {
            bg.setFillStyle(0x444444);
            bg.setStrokeStyle(2, 0xffffff);
            this.tweens.add({ targets: btn, scaleX: 1.05, scaleY: 1.05, duration: 100 });
        });

        btn.on('pointerout', () => {
            bg.setFillStyle(0x222222);
            bg.setStrokeStyle(2, 0xaaaaaa);
            this.tweens.add({ targets: btn, scaleX: 1, scaleY: 1, duration: 100 });
        });

        btn.on('pointerdown', () => {
            bg.setFillStyle(0x666666);
            this.tweens.add({ targets: btn, scaleX: 0.95, scaleY: 0.95, duration: 50, yoyo: true });
        });
        
        btn.on('pointerup', callback);
      }
    }

    const WEAPON_DATA = [
      { id: 'IMPERIAL RIFLE', name: 'Imperial Rifle', price: 100, iconKey: 'icon_rifle' },
      { id: 'MAXIM GUN', name: 'Maxim Gun', price: 250, iconKey: 'icon_maxim' },
      { id: 'MOUNTAIN ARTILLERY', name: 'Mountain Artillery', price: 500, iconKey: 'icon_artillery' },
      { id: 'GRENADE LAUNCHER', name: 'Grenade Launcher', price: 750, iconKey: 'icon_shotgun' }
    ];

    class ArsenalMenuScene extends Phaser.Scene {
      private overlay!: Phaser.GameObjects.Rectangle;
      private panelContainer!: Phaser.GameObjects.Container;
      private thalersText!: Phaser.GameObjects.Text;
      private isTransitioning: boolean = false;
      private slotContainers: Phaser.GameObjects.Container[] = [];
      
      private currentCoins: number = 0;
      private currentOwned: string[] = [];
      private currentEquip: string = '';

      constructor() {
        super({ key: 'ArsenalScene' });
      }

      init(data: any) {
        // We read initial from props
        this.currentCoins = coins || 0;
        this.currentOwned = ownedWeapons || [];
        this.currentEquip = equippedWeapon || '';
      }

      create() {
        this.isTransitioning = true;
        this.slotContainers = [];

        // Dark semi-transparent background overlay
        this.overlay = this.add.rectangle(0, 0, this.scale.width, this.scale.height, 0x000000, 0.75).setOrigin(0);
        this.overlay.alpha = 0;

        this.panelContainer = this.add.container(this.scale.width/2, this.scale.height/2);
        this.panelContainer.setScale(0.8);
        this.panelContainer.alpha = 0;

        // Background panel (Charcoal) with Deep Red accent and Gold borders
        const panelW = 640;
        const panelH = 460;
        
        const panelBg = this.add.graphics();
        panelBg.fillStyle(0x1c1c1c, 1);
        panelBg.fillRoundedRect(-panelW/2, -panelH/2, panelW, panelH, 16);
        panelBg.lineStyle(4, 0xd4af37, 1);
        panelBg.strokeRoundedRect(-panelW/2, -panelH/2, panelW, panelH, 16);

        // Deep red header bar
        panelBg.fillStyle(0x8b0000, 1);
        panelBg.fillRoundedRect(-panelW/2, -panelH/2, panelW, 70, { tl: 16, tr: 16, bl: 0, br: 0 } as any);
        panelBg.lineStyle(2, 0xd4af37, 1);
        panelBg.beginPath();
        panelBg.moveTo(-panelW/2, -panelH/2 + 70);
        panelBg.lineTo(panelW/2, -panelH/2 + 70);
        panelBg.strokePath();

        this.panelContainer.add(panelBg);

        // Title
        const title = this.add.text(-290, -195, 'IMPERIAL ARSENAL', {
          fontSize: '28px',
          color: '#d4af37',
          fontStyle: 'bold',
          fontFamily: 'serif'
        }).setOrigin(0, 0.5);
        this.panelContainer.add(title);

        // Thalers Counter
        this.thalersText = this.add.text(250, -195, `${this.currentCoins} THALERS`, {
          fontSize: '20px',
          color: '#ffffff',
          fontStyle: 'bold',
          fontFamily: 'sans-serif'
        }).setOrigin(1, 0.5);
        this.panelContainer.add(this.thalersText);

        // Close Button (X)
        const closeBtn = this.add.text(285, -195, '✕', {
          fontSize: '28px',
          color: '#ffffff',
          fontStyle: 'bold',
          fontFamily: 'sans-serif'
        }).setOrigin(0.5).setInteractive({ useHandCursor: true });
        
        closeBtn.on('pointerover', () => closeBtn.setColor('#d4af37').setScale(1.1));
        closeBtn.on('pointerout', () => closeBtn.setColor('#ffffff').setScale(1));
        closeBtn.on('pointerdown', () => this.closeArsenal());
        this.panelContainer.add(closeBtn);

        // Create slots
        this.createGrid(-panelW/2 + 25, -panelH/2 + 90);

        // Keyboard 'B' to close
        this.input.keyboard!.on('keydown-B', () => {
          this.closeArsenal();
        });

        // Intro Animations
        this.tweens.add({
          targets: this.overlay,
          alpha: 1,
          duration: 300,
          ease: 'Power2'
        });

        this.tweens.add({
          targets: this.panelContainer,
          scaleX: 1,
          scaleY: 1,
          alpha: 1,
          duration: 400,
          ease: 'Back.easeOut',
          onComplete: () => {
            this.isTransitioning = false;
          }
        });

        // Staggered fade in for slots
        this.tweens.add({
          targets: this.slotContainers,
          alpha: 1,
          y: '+=15', // Slide down slightly
          duration: 300,
          ease: 'Power2',
          delay: this.tweens.stagger(60)
        });

        this.game.events.on('SYNC_DATA', this.handleSyncData, this);
      }

      handleSyncData(data: any) {
        if (data.coins !== undefined) this.currentCoins = data.coins;
        if (data.ownedWeapons !== undefined) this.currentOwned = data.ownedWeapons;
        if (data.equippedWeapon !== undefined) this.currentEquip = data.equippedWeapon;
        
        this.updateThalersDisplay();
        this.refreshButtons();
      }

      createGrid(startX: number, startY: number) {
        const cols = 2; // Because we only have 4 weapons
        const paddingX = 295;
        const paddingY = 180;

        WEAPON_DATA.forEach((weapon, index) => {
          const row = Math.floor(index / cols);
          const col = index % cols;
          const x = startX + col * paddingX + 145;
          const y = startY + row * paddingY + 80;

          const slot = this.createWeaponSlot(x, y, weapon);
          slot.alpha = 0; 
          slot.y -= 15; // Setup for the slide-down animation
          this.slotContainers.push(slot);
          this.panelContainer.add(slot);
        });
      }

      createWeaponSlot(x: number, y: number, data: typeof WEAPON_DATA[0]) {
        const slotContainer = this.add.container(x, y);

        // Slot Background Frame
        const bg = this.add.graphics();
        bg.fillStyle(0x2a2a2a, 1);
        bg.fillRoundedRect(-125, -75, 250, 160, 8);
        bg.lineStyle(2, 0x4a4a4a, 1);
        bg.strokeRoundedRect(-125, -75, 250, 160, 8);
        slotContainer.add(bg);

        // Mock Icon Placeholder
        const iconBase = this.add.graphics();
        iconBase.fillStyle(0x111111, 1);
        iconBase.fillCircle(0, -30, 30);
        iconBase.lineStyle(2, 0xd4af37, 1);
        iconBase.strokeCircle(0, -30, 30);
        slotContainer.add(iconBase);

        // Simple geometric shape for the icon
        const iconShape = this.add.graphics();
        iconShape.fillStyle(0x888888, 1);
        if (data.id === 'IMPERIAL RIFLE') iconShape.fillRect(-15, -35, 30, 10);
        else if (data.id === 'MAXIM GUN') iconShape.fillTriangle(0, -50, -10, -20, 10, -20);
        else iconShape.fillCircle(0, -30, 12);
        slotContainer.add(iconShape);

        // Weapon Name Text
        const nameText = this.add.text(0, 15, data.name.toUpperCase(), {
          fontSize: '14px',
          color: '#aaaaaa',
          fontStyle: 'bold',
          align: 'center',
          wordWrap: { width: 160 }
        }).setOrigin(0.5);
        slotContainer.add(nameText);

        // Buy/Equip Button State Logic
        const isOwned = this.currentOwned.includes(data.id);
        const isEquipped = this.currentEquip === data.id;

        let btnTextString = '';
        let btnBgColor = 0;
        
        if (isEquipped) {
          btnTextString = 'EQUIPPED';
          btnBgColor = 0x444444; // Grayed out
        } else if (isOwned) {
          btnTextString = 'EQUIP';
          btnBgColor = 0xd4af37; // Gold
        } else {
          btnTextString = `${data.price} T`;
          btnBgColor = 0x8b0000; // Deep Red
        }

        const btnContainer = this.add.container(0, 55);
        const btnBg = this.add.graphics();
        btnBg.fillStyle(btnBgColor, 1);
        btnBg.fillRoundedRect(-60, -15, 120, 30, 6);
        
        const btnText = this.add.text(0, 0, btnTextString, {
          fontSize: '14px',
          color: '#ffffff',
          fontStyle: 'bold'
        }).setOrigin(0.5);
        
        btnContainer.add([btnBg, btnText]);

        // Hit Area for button
        const hitArea = this.add.rectangle(0, 55, 120, 30, 0, 0).setInteractive({ useHandCursor: !isEquipped });
        
        // Hover Effects
        hitArea.on('pointerover', () => {
           if (isEquipped || this.isTransitioning) return;
           // Add a light overlay to simulate glow/hover
           btnBg.fillStyle(btnBgColor, 1);
           btnBg.lineStyle(2, 0xffffff, 1);
           btnBg.fillRoundedRect(-60, -15, 120, 30, 6);
           btnBg.strokeRoundedRect(-60, -15, 120, 30, 6);
        });
        
        hitArea.on('pointerout', () => {
           if (isEquipped || this.isTransitioning) return;
           btnBg.clear();
           btnBg.fillStyle(btnBgColor, 1);
           btnBg.fillRoundedRect(-60, -15, 120, 30, 6);
        });

        // Click Effects
        hitArea.on('pointerdown', () => {
          if (isEquipped || this.isTransitioning) return;

          // Click scale animation
          this.tweens.add({
            targets: btnContainer,
            scaleX: 0.9,
            scaleY: 0.9,
            duration: 50,
            yoyo: true,
            onComplete: () => {
              this.handleAction(data, btnBg, btnBgColor);
            }
          });
        });

        slotContainer.add([btnContainer, hitArea]);
        return slotContainer;
      }

      handleAction(data: typeof WEAPON_DATA[0], btnBg: Phaser.GameObjects.Graphics, btnColor: number) {
        const isOwned = this.currentOwned.includes(data.id);
        
        if (!isOwned) {
          // Buy attempt
          if (this.currentCoins >= data.price) {
            // Success
            const evt = new CustomEvent('BUY_WEAPON', { detail: { id: data.id, price: data.price } });
            window.dispatchEvent(evt);

            // Optimistic update
            this.currentCoins -= data.price;
            this.currentOwned.push(data.id);
            this.currentEquip = data.id;
            
            this.updateThalersDisplay();
            this.refreshButtons();
          } else {
            // Cannot afford feedback (shake sideways)
            this.tweens.add({
              targets: btnBg,
              x: 4,
              duration: 40,
              yoyo: true,
              repeat: 3
            });
          }
        } else {
          // Equip attempt
          const evt = new CustomEvent('EQUIP_WEAPON', { detail: { id: data.id } });
          window.dispatchEvent(evt);

          this.currentEquip = data.id;
          this.refreshButtons();
        }
      }

      updateThalersDisplay() {
        this.thalersText.setText(`${this.currentCoins} THALERS`);
      }

      refreshButtons() {
        // Clear and rebuild grid without the initial starting animations
        this.slotContainers.forEach(c => c.destroy());
        this.slotContainers = [];
        this.createGrid(-150, -230 + 90);
        
        // Set immediate opacity to 1 and position directly to final
        this.slotContainers.forEach(s => { 
           s.alpha = 1; 
           s.y += 15; 
        });
      }

      closeArsenal() {
        if (this.isTransitioning) return;
        this.isTransitioning = true;

        // Fetch MainScene
        const mainScene = this.scene.get('MainScene');

        // Fade out overlay
        this.tweens.add({
          targets: this.overlay,
          alpha: 0,
          duration: 200,
          ease: 'Power2'
        });

        window.dispatchEvent(new CustomEvent('STORE_CLOSE'));

        // Scale out panel
        this.tweens.add({
          targets: this.panelContainer,
          scaleX: 0.9,
          scaleY: 0.9,
          alpha: 0,
          duration: 250,
          ease: 'Back.easeIn',
          onComplete: () => {
            if (mainScene) mainScene.scene.resume();
            this.game.events.off('SYNC_DATA', this.handleSyncData, this);
            this.scene.stop();
          }
        });
      }
    }

    const config: Phaser.Types.Core.GameConfig = {
      type: Phaser.AUTO,
      width: 1280,
      height: 720,
      parent: gameContainerRef.current,
      physics: {
        default: 'arcade',
        arcade: { gravity: { x: 0, y: 0 }, debug: false }
      },
      scene: [MainScene, ArsenalMenuScene, PauseScene],
      transparent: true,
      audio: {
        noAudio: true
      }
    };

    gameRef.current = new Phaser.Game(config);

    const handleResize = () => {
      if (gameRef.current && gameContainerRef.current) {
        gameRef.current.scale.resize(
          gameContainerRef.current.clientWidth,
          gameContainerRef.current.clientHeight
        );
      }
    };

    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      gameRef.current?.destroy(true);
    };
  }, []);

  return <div ref={gameContainerRef} className="w-full h-full" />;
};

export default PhaserGame;
