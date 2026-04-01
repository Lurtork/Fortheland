/*:
 * @target MZ
 * @plugindesc FTL_MenuVisuals: Control global del estilo visual de todos los menús.
 * @author FTL
 *
 * @help
 * Características:
 * - Reemplaza el fondo difuminado de todos los menús por "menubackground.png".
 * - Elimina por completo la opacidad y los marcos de las ventanas en los menús
 *   para revelar el fondo panorámico personalizado.
 */

(() => {

// =====================================================
// [1] FONDO GLOBAL DE LOS MENÚS
// =====================================================
Scene_MenuBase.prototype.createBackground = function() {
    this._backgroundSprite = new Sprite();
    this._backgroundSprite.bitmap = ImageManager.loadSystem("menubackground");
    this.addChild(this._backgroundSprite);
};

// =====================================================
// [2] VENTANAS TRANSPARENTES SIN BORDES
// =====================================================
const _Scene_MenuBase_addWindow = Scene_MenuBase.prototype.addWindow;
Scene_MenuBase.prototype.addWindow = function(window) {
    _Scene_MenuBase_addWindow.call(this, window);
    // opacity = 0 oculta el marco (border) y el fondo nativo, 
    // pero mantiene intacto el texto (contentsOpacity = 255)
    window.opacity = 0; 
};

})();
