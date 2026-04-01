/*:
 * @target MZ
 * @plugindesc FTL_BattleVisuals: Escala a 1080p, ataques parabólicos y números de daño.
 * @author FTL
 *
 * @help
 * Características consolidadas:
 * - Bootea el juego en Fullscreen de forma predeterminada.
 * - Corrige el escalado panorámico en batallas 1080p.
 * - Animación especial de ataque parabólico para los personajes.
 * - Personalización de números de daño (fuente, saltos, miss, críticos).
 */

(() => {

// ==========================================================
// [1] CONFIGURACIÓN GLOBAL
// ==========================================================
const BASE_W = 816;
const BASE_H = 624;

const JUMP_DURATION = 30;
const RETURN_DURATION = 30;
const JUMP_HEIGHT = 120;

const FONT_NAME = "MPLUS";
const FONT_FILE = "mplus-2p-bold-sub.woff";
const FONT_SIZE = 24;

const COLOR_HEAL   = "#00FF00";
const COLOR_NORMAL = "#FFFFFF";
const COLOR_CRIT   = "#FFD700";
const COLOR_MISS   = "#AAAAAA";

// ==========================================================
// [2] BOOT Y FULLSCREEN Y FONTS
// ==========================================================
const _loadGameFonts = Scene_Boot.prototype.loadGameFonts;
Scene_Boot.prototype.loadGameFonts = function() {
    _loadGameFonts.call(this);
    FontManager.load(FONT_NAME, FONT_FILE);
};

const _Scene_Boot_start = Scene_Boot.prototype.start;
Scene_Boot.prototype.start = function() {
    _Scene_Boot_start.call(this);
    if (!Graphics._isFullScreen()) Graphics._requestFullScreen();
};

// ==========================================================
// [3] CORRECCIÓN 1080p
// ==========================================================
const _createBattleField = Spriteset_Battle.prototype.createBattleField;
Spriteset_Battle.prototype.createBattleField = function() {
    _createBattleField.call(this);
    const scaleX = Graphics.width / BASE_W;
    const scaleY = Graphics.height / BASE_H;
    this._battleField.scale.set(scaleX, scaleY);
    this._battleField.x = (Graphics.width - BASE_W * scaleX) / 2;
    this._battleField.y = (Graphics.height - BASE_H * scaleY) / 2;
};

function fixScale(sprite) {
    const scaleX = Graphics.width / BASE_W;
    const scaleY = Graphics.height / BASE_H;
    sprite.scale.set(1/scaleX, 1/scaleY);
}

const _actorBmp = Sprite_Actor.prototype.updateBitmap;
Sprite_Actor.prototype.updateBitmap = function() {
    _actorBmp.call(this);
    fixScale(this);
};

const _enemyBmp = Sprite_Enemy.prototype.updateBitmap;
Sprite_Enemy.prototype.updateBitmap = function() {
    _enemyBmp.call(this);
    fixScale(this);
};

// ==========================================================
// [4] ATAQUE PARABÓLICO (ENLACE DE SPRITES Y POSICIÓN)
// ==========================================================
const _setActor = Sprite_Actor.prototype.setBattler;
Sprite_Actor.prototype.setBattler = function(b) {
    _setActor.call(this, b);
    if (b) b._sprite = this;
};

const _setEnemy = Sprite_Enemy.prototype.setBattler;
Sprite_Enemy.prototype.setBattler = function(b) {
    _setEnemy.call(this, b);
    if (b) b._sprite = this;
};

function spriteOf(b) {
    return b?._sprite;
}

const _stepForward = Sprite_Actor.prototype.stepForward;
Sprite_Actor.prototype.stepForward = function() {
    _stepForward.call(this);
    this._forwardX = this.x;
    this._forwardY = this.y;
};

const _updatePos = Sprite_Actor.prototype.updatePosition;
Sprite_Actor.prototype.updatePosition = function() {
    if (this._jumpActive) return;
    _updatePos.call(this);
};

const _stepBack = Sprite_Actor.prototype.stepBack;
Sprite_Actor.prototype.stepBack = function() {
    if (this._jumpActive) return;
    _stepBack.call(this);
};

const _updateTargetPosition = Sprite_Actor.prototype.updateTargetPosition;
Sprite_Actor.prototype.updateTargetPosition = function() {
    if (this._jumpActive) return;
    _updateTargetPosition.call(this);
};

// ==========================================================
// [5] LÓGICA DEL SALTO PARABÓLICO
// ==========================================================
const _performStart = Game_Actor.prototype.performActionStart;
Game_Actor.prototype.performActionStart = function(action) {
    _performStart.call(this, action);
    if (action.isPhysical()) {
        const sprite = spriteOf(this);
        if (sprite) sprite.startJumpAttack(action);
    }
};

Sprite_Battler.prototype.startJumpAttack = function(action) {
    const target = action.makeTargets()[0];
    if (!target) return;
    const targetSprite = spriteOf(target);
    if (!targetSprite) return;

    this._jumpTarget = targetSprite;
    this._jumpState = "jumpTo";
    this._jumpFrame = 0;
    this._startX = this.x;
    this._startY = this.y;
    this._savedForwardX = this._forwardX;
    this._savedForwardY = this._forwardY;
    this._jumpActive = true;
};

const _update = Sprite_Battler.prototype.update;
Sprite_Battler.prototype.update = function() {
    _update.call(this);
    if (this._jumpActive) this.updateJumpAttack();
};

Sprite_Battler.prototype.parabola = function(t, height) {
    return -4 * height * (t - 0.5) * (t - 0.5) + height;
};

Sprite_Battler.prototype.updateJumpAttack = function() {
    const target = this._jumpTarget;
    if (!target) return;

    if (this._jumpState === "jumpTo") {
        this._jumpFrame++;
        const t = this._jumpFrame / JUMP_DURATION;
        const tx = target.x;
        const ty = target.y;

        this.x = this._startX + (tx - this._startX) * t;
        this.y = this._startY + (ty - this._startY) * t - this.parabola(t, JUMP_HEIGHT);

        if (t >= 1) {
            this.x = tx;
            this.y = ty;
            this._jumpState = "attack";
            this._wait = 20;

            if (this._battler && this._battler.isActor()) {
                this._battler.performAttack();
            }
        }
    } else if (this._jumpState === "attack") {
        this._wait--;
        if (this._wait <= 0) {
            this._jumpState = "return";
            this._jumpFrame = 0;
            this._returnStartX = this.x;
            this._returnStartY = this.y;
        }
    } else if (this._jumpState === "return") {
        this._jumpFrame++;
        const t = this._jumpFrame / RETURN_DURATION;
        const tx = this._startX;
        const ty = this._startY;

        this.x = this._returnStartX + (tx - this._returnStartX) * t;
        this.y = this._returnStartY + (ty - this._returnStartY) * t - this.parabola(t, JUMP_HEIGHT);

        if (t >= 1) {
            this.x = tx;
            this.y = ty;
            this._jumpActive = false;
            this._jumpState = null;

            if (BattleManager._subject === this._battler) {
                BattleManager.endAction();
            }
        }
    }
};

// ==========================================================
// [6] DAÑO A TRAVÉS DE SPRITE DAMAGE PRO (NÚMEROS MÁS VISUALES)
// ==========================================================
const _createDamageSprite = Spriteset_Battle.prototype.createDamageSprite;
Spriteset_Battle.prototype.createDamageSprite = function(target) {
    _createDamageSprite.call(this, target);
    const sprite = this._damageSprites[this._damageSprites.length - 1];
    if (!sprite) return;
    const scaleX = this._battleField.scale.x;
    const scaleY = this._battleField.scale.y;

    // Aplicar escala inversa
    sprite.scale.x = 1 / scaleX;
    sprite.scale.y = 1 / scaleY;
};

const _updateDamage = Sprite_Damage.prototype.update;
Sprite_Damage.prototype.update = function() {
    _updateDamage.call(this);
    const bf = SceneManager._scene?._spriteset?._battleField;
    if (!bf) return;

    const scaleX = bf.scale.x;
    const scaleY = bf.scale.y;

    this.scale.x = 1 / scaleX;
    this.scale.y = 1 / scaleY;
};

Sprite_Damage.prototype.fontFace = function() {
    return FONT_NAME;
};

Sprite_Damage.prototype.fontSize = function() {
    return FONT_SIZE;
};

Sprite_Damage.prototype.damageColor = function() {
    const result = this._result;
    if (!result) return COLOR_NORMAL;
    if (result.missed || result.evaded) return COLOR_MISS;
    if (result.critical) return COLOR_CRIT;
    if (result.hpDamage < 0) return COLOR_HEAL;
    return COLOR_NORMAL;
};

Sprite_Damage.prototype.createDigits = function(value) {
    const string = Math.abs(value).toString();
    const w = this.fontSize();
    const h = this.fontSize();

    for (let i = 0; i < string.length; i++) {
        const sprite = this.createChildSprite(w, h);
        sprite.bitmap.fontFace = this.fontFace();
        sprite.bitmap.fontSize = this.fontSize();
        sprite.bitmap.textColor = this.damageColor();

        sprite.bitmap.drawText(string[i], 0, 0, w, h, "center");
        sprite.x = (i - (string.length - 1) / 2) * w;
        sprite.dy = 0;
    }
};

Sprite_Damage.prototype.createMiss = function() {
    const w = this.fontSize() * 2;
    const h = this.fontSize();
    const sprite = this.createChildSprite(w, h);

    sprite.bitmap.fontFace = this.fontFace();
    sprite.bitmap.fontSize = this.fontSize();
    sprite.bitmap.textColor = COLOR_MISS;

    sprite.bitmap.drawText("MISS", 0, 0, w, h, "center");
};

// ==========================================================
// [7] TERMINAR BATALLA
// ==========================================================
const _Scene_Battle_terminate = Scene_Battle.prototype.terminate;
Scene_Battle.prototype.terminate = function() {
    _Scene_Battle_terminate.call(this);

    $gameParty.members().forEach(actor => {
        if (actor._sprite) actor._sprite = null;
    });
    $gameTroop.members().forEach(enemy => {
        if (enemy._sprite) enemy._sprite = null;
    });
};

// ==========================================================
// [8] PUNTERO DE SELECCIÓN EN BATALLA
// ==========================================================
function Sprite_BattlePointer() {
    this.initialize.apply(this, arguments);
}

Sprite_BattlePointer.prototype = Object.create(Sprite.prototype);
Sprite_BattlePointer.prototype.constructor = Sprite_BattlePointer;

Sprite_BattlePointer.prototype.initialize = function() {
    Sprite.prototype.initialize.call(this);
    this.bitmap = ImageManager.loadSystem('pointer');
    this.anchor.x = 0.5;
    this.anchor.y = 0.5;
    this.z = 10;
    this.opacity = 0;
    this._pulsePhase = 0;
};

Sprite_BattlePointer.prototype.update = function() {
    Sprite.prototype.update.call(this);
    
    const scene = SceneManager._scene;
    if (!(scene instanceof Scene_Battle)) {
        this.opacity = 0;
        return;
    }
    
    let target = null;
    let isActor = false;
    
    if (scene._actorWindow && scene._actorWindow.active) {
        const idx = scene._actorWindow.index();
        target = idx >= 0 ? $gameParty.battleMembers()[idx] : null;
        isActor = true;
    } else if (scene._enemyWindow && scene._enemyWindow.active) {
        target = scene._enemyWindow.enemy();
        isActor = false;
    }
    
    if (target && target.isAlive()) {
        const sprite = target._sprite; 
        if (sprite) {
            this.opacity = 255;
            
            this._pulsePhase += 0.15;
            const bounce = Math.sin(this._pulsePhase) * 12;
            
            const sWidth = sprite.width || 64;
            const sHeight = sprite.height || 64;
            
            // Convertimos coordenadas al espacio global no escalado de la pantalla
            const p = sprite.getGlobalPosition();
            const bf = scene._spriteset._battleField;
            const bfScaleX = bf ? bf.scale.x : 1;
            const bfScaleY = bf ? bf.scale.y : 1;

            const sWidthScreen = (sWidth * bfScaleX);
            const sHeightScreen = (sHeight * bfScaleY);
            
            if (isActor) {
                // Seleccionando actor: a la izquierda, apuntando a la derecha
                // (~20% más cerca del centro)
                const offset = sWidthScreen * 0.40;
                this.rotation = -Math.PI / 2;
                this.x = p.x - offset + bounce;
                this.y = p.y - (sHeightScreen / 2);
            } else {
                // Seleccionando enemigo: a la derecha, apuntando a la izquierda
                // (~50% más cerca del centro debido a transparencias en sus imágenes)
                const offset = sWidthScreen * 0.25;
                this.rotation = Math.PI / 2;
                this.x = p.x + offset - bounce;
                this.y = p.y - (sHeightScreen / 2);
            }
        } else {
            this.opacity = 0;
        }
    } else {
        this.opacity = 0;
    }
};

const _Spriteset_Battle_createLowerLayer = Spriteset_Battle.prototype.createLowerLayer;
Spriteset_Battle.prototype.createLowerLayer = function() {
    _Spriteset_Battle_createLowerLayer.call(this);
    this.createSelectionPointer();
};

Spriteset_Battle.prototype.createSelectionPointer = function() {
    this._selectionPointer = new Sprite_BattlePointer();
    this.addChild(this._selectionPointer); // Añadido fuera del escalado del _battleField
};

})();
