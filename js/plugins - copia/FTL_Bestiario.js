/*:
 * @target MZ
 * @plugindesc FTL_Bestiario: Bestiario avanzado con guardado nativo, contador de derrotas, escalado de ventanas a 1/3 y auto-envoltura de texto.
 * @author FTL
 */

(() => {

// ============================
// CONFIG
// ============================
const ELEMENT_ICONS = {
    1: 64,  // Ajusta según los íconos de elementos en tu base de datos
    2: 65,
    3: 66,
    4: 67,
    5: 68
};

// ============================
// DATA & SINGLETON SAVES
// ============================
// Usamos inicialización perezosa en $gameSystem para evitar
// perder datos después de cargar una partida.
const Bestiary = {
    markSeen(id) { 
        if (!$gameSystem._bestiarySeen) $gameSystem._bestiarySeen = {};
        $gameSystem._bestiarySeen[id] = true; 
    },
    markDefeated(id) {
        if (!$gameSystem._bestiarySeen) $gameSystem._bestiarySeen = {};
        if (!$gameSystem._bestiaryKills) $gameSystem._bestiaryKills = {};
        
        $gameSystem._bestiarySeen[id] = true;
        $gameSystem._bestiaryKills[id] = ($gameSystem._bestiaryKills[id] || 0) + 1;
    },

    isSeen(id) { 
        return $gameSystem._bestiarySeen && $gameSystem._bestiarySeen[id]; 
    },
    isDefeated(id) { 
        return $gameSystem._bestiaryKills && $gameSystem._bestiaryKills[id] > 0; 
    },
    killCount(id) {
        return ($gameSystem._bestiaryKills && $gameSystem._bestiaryKills[id]) || 0;
    },

    completion() {
        if (!$gameSystem._bestiaryKills) return 0;
        let kills = 0;
        let total = 0;
        for (let i = 1; i < $dataEnemies.length; i++) {
            const e = $dataEnemies[i];
            if (e && e.name) {
                total++;
                if (this.isDefeated(i)) kills++;
            }
        }
        return total > 0 ? Math.floor((kills / total) * 100) : 0;
    }
};

// ============================
// HOOKS (Batalla)
// ============================
const _startBattle = BattleManager.startBattle;
BattleManager.startBattle = function() {
    _startBattle.call(this);
    $gameTroop.members().forEach(e => Bestiary.markSeen(e.enemyId()));
};

const _die = Game_Enemy.prototype.die;
Game_Enemy.prototype.die = function() {
    _die.call(this);
    Bestiary.markDefeated(this.enemyId());
};

// ============================
// MENÚ PRINCIPAL
// ============================
const _menuAdd = Window_MenuCommand.prototype.addOriginalCommands;
Window_MenuCommand.prototype.addOriginalCommands = function() {
    _menuAdd.call(this);
    this.addCommand("Bestiario", "bestiary", true);
};

const _menuCreate = Scene_Menu.prototype.createCommandWindow;
Scene_Menu.prototype.createCommandWindow = function() {
    _menuCreate.call(this);
    this._commandWindow.setHandler("bestiary", () => {
        SceneManager.push(Scene_Bestiary);
    });
};

// ============================
// UTILIDADES (Salto de Línea Automático)
// ============================
Window_Base.prototype.drawWrappedText = function(text, x, y, maxWidth) {
    if (!text) return y;
    const words = text.split(" ");
    let finalString = "";
    let currentLine = "";

    const measureWidth = (str) => {
        // Limpiamos códigos como \C[2], \I[34] para una medición de píxeles exacta
        const cleanStr = str.replace(/(\\\\|\\|\x1b)[A-Za-z](\[.*?\])?/gi, '');
        return this.textWidth(cleanStr);
    };

    for (let i = 0; i < words.length; i++) {
        const word = words[i];
        const testLine = currentLine + (currentLine ? " " : "") + word;
        const testWidth = measureWidth(testLine);

        if (testWidth > maxWidth && currentLine !== "") {
            finalString += currentLine + "\n";
            currentLine = word;
        } else {
            currentLine = testLine;
        }
    }
    finalString += currentLine;

    // Al dibujar con \n preservamos todos los colores durante los saltos de línea
    this.drawTextEx(finalString, x, y, maxWidth);
    
    const lineCount = finalString.split("\n").length;
    return y + (lineCount * this.lineHeight());
};

// ============================
// SCENE BESTIARY
// ============================
class Scene_Bestiary extends Scene_MenuBase {
    create() {
        super.create();
        this.createProgressWindow();
        this.createDetailWindow();
        this.createListWindow();
    }

    createProgressWindow() {
        this._progress = new Window_Progress(new Rectangle(0, 0, Graphics.boxWidth, 60));
        this._progress.refresh();
        this.addWindow(this._progress);
    }

    createListWindow() {
        const listWidth = Math.floor(Graphics.boxWidth / 3);
        const rect = new Rectangle(0, 60, listWidth, Graphics.boxHeight - 60);
        this._list = new Window_List(rect);
        this._list.setDetailWindow(this._detail);

        this._list.setHandler("cancel", () => SceneManager.pop());
        this.addWindow(this._list);

        if (this._list.maxItems() > 0) {
            this._list.select(0);
        }
        this._list.activate(); // Siempre activar para procesar ESC
    }

    createDetailWindow() {
        const listWidth = Math.floor(Graphics.boxWidth / 3);
        const detailWidth = Graphics.boxWidth - listWidth;
        const rect = new Rectangle(listWidth, 60, detailWidth, Graphics.boxHeight - 60);
        
        this._detail = new Window_Detail(rect);
        this.addWindow(this._detail);
    }
}

// ============================
// WINDOW PROGRESS
// ============================
function Window_Progress(rect) {
    this.initialize(rect);
}
Window_Progress.prototype = Object.create(Window_Base.prototype);
Window_Progress.prototype.constructor = Window_Progress;

Window_Progress.prototype.refresh = function() {
    this.contents.clear();
    this.drawText(`Completado: ${Bestiary.completion()}%`, 0, 0, this.contents.width, "center");
};

// ============================
// WINDOW LIST (1/3 Ancho)
// ============================
function Window_List(rect) {
    this.initialize(rect);
    this.refresh();
}
Window_List.prototype = Object.create(Window_Selectable.prototype);
Window_List.prototype.constructor = Window_List;

Window_List.prototype.makeList = function() {
    this._data = [];
    for (let i = 1; i < $dataEnemies.length; i++) {
        const e = $dataEnemies[i];
        if (e && e.name && Bestiary.isSeen(e.id)) {
            this._data.push(e);
        }
    }
};

Window_List.prototype.maxItems = function() {
    return this._data ? this._data.length : 0;
};

Window_List.prototype.refresh = function() {
    this.makeList();
    this.createContents();
    this.contents.clear();

    if (!this._data.length) {
        this.drawText("No has registrado enemigos", 0, this.contents.height / 2, this.contents.width, "center");
        return;
    }

    Window_Selectable.prototype.refresh.call(this);
};

Window_List.prototype.setDetailWindow = function(detailWindow) {
    this._detailWindow = detailWindow;
    this.updateDetail();
};

Window_List.prototype.updateDetail = function() {
    if (this._detailWindow && this._data && this._data.length > 0) {
        const item = this._data[this.index()];
        if (item) this._detailWindow.setEnemy(item);
    }
};

Window_List.prototype.select = function(index) {
    Window_Selectable.prototype.select.call(this, index);
    this.updateDetail();
};

Window_List.prototype.drawItem = function(i) {
    const e = this._data[i];
    if (!e) return;
    const rect = this.itemRect(i);

    // Color distinto si está derrotado
    if (Bestiary.isDefeated(e.id)) {
        this.changeTextColor(ColorManager.normalColor());
    } else {
        this.changeTextColor(ColorManager.textColor(8)); // Gris
    }

    this.drawText(e.name, rect.x + 10, rect.y, rect.width - 20);
    this.resetTextColor();
};

// ============================
// WINDOW DETAIL (2/3 Ancho)
// ============================
function Window_Detail(rect) {
    this.initialize(rect);
    this._scrollY = 0;
    this._maxScroll = 0;
}
Window_Detail.prototype = Object.create(Window_Base.prototype);
Window_Detail.prototype.constructor = Window_Detail;

Window_Detail.prototype.setEnemy = function(e) {
    if (this._enemy !== e) {
        this._enemy = e;
        this.refresh();
    }
};

Window_Detail.prototype.update = function() {
    Window_Base.prototype.update.call(this);

    // Permitir scroll con la rueda del ratón SIEMPRE
    if (TouchInput.wheelY !== 0) {
        this._scrollY += TouchInput.wheelY;
    }
    
    // Permitir scroll de texto usando PageUp/PageDown (Q y W en RPG Maker)
    if (Input.isPressed("pageup")) this._scrollY -= 15;
    if (Input.isPressed("pagedown")) this._scrollY += 15;

    this._scrollY = Math.max(0, Math.min(this._scrollY, this._maxScroll));
    this.origin.y = this._scrollY;
};

Window_Detail.prototype.refresh = function() {
    if (this.contents) {
        this.contents.destroy();
    }
    // Recreamos un bitmap grandísimo para permitir scroll infinito
    this.contents = new Bitmap(this.innerWidth, 2000);
    this.resetFontSettings(); // FUNDAMENTAL para que textWidth calcule bien con tamaño de letra RPG Maker

    this._scrollY = 0;
    this.origin.y = 0;

    if (!this._enemy) return;

    const e = this._enemy;
    const defeated = Bestiary.isDefeated(e.id);
    const kills = Bestiary.killCount(e.id);

    let y = 0;

    // Nombre y Stats Básicos
    this.changeTextColor(ColorManager.systemColor());
    this.drawText(e.name, 0, y, 300);
    this.resetTextColor();
    
    // Contador de Daños a la derecha de la misma línea
    this.drawText(`Derrotados: ${kills}`, this.innerWidth - 250, y, 250, "right");
    y += 40;

    if (defeated) {
        this.drawText("HP: " + e.params[0], 0, y); y += 30;
        this.drawText("MP: " + e.params[1], 0, y); y += 30;
        this.drawText("ATK: " + e.params[2], 0, y); y += 30;
        this.drawText("DEF: " + e.params[3], 0, y); y += 30;
    } else {
        this.drawText("HP: ???", 0, y); y += 30;
        this.drawText("MP: ???", 0, y); y += 30;
        this.drawText("ATK: ???", 0, y); y += 30;
        this.drawText("DEF: ???", 0, y); y += 30;
    }

    // Dibujar Imagen del Enemigo (derecha, debajo de Derrotados)
    let bitmap = $gameSystem.isSideView()
        ? ImageManager.loadSvEnemy(e.battlerName)
        : ImageManager.loadEnemy(e.battlerName);

    bitmap.addLoadListener(() => {
        if (!bitmap.isReady()) return;
        const widthTarget = 250;
        const heightTarget = 250;
        const xTarget = this.innerWidth - widthTarget - 20;
        this.contents.blt(bitmap, 0, 0, bitmap.width, bitmap.height, xTarget, 50, widthTarget, heightTarget);
    });

    y = 300; // Pasamos por debajo de la imagen aprox.

    if (defeated) {
        // ============================
        // DEBILIDADES / RESISTENCIAS
        // ============================
        let weak = [];
        let resist = [];

        e.traits.forEach(t => {
            if (t.code === 11) {
                if (t.value > 1) weak.push(t.dataId);
                else if (t.value < 1) resist.push(t.dataId);
            }
        });

        this.changeTextColor(ColorManager.systemColor());
        this.drawText("Debilidades:", 0, y); 
        this.resetTextColor();
        y += 30;
        
        if (weak.length === 0) {
            this.drawText("Ninguna", 36, y);
            y += 32;
        } else {
            weak.forEach(id => {
                const icon = ELEMENT_ICONS[id] || 0;
                if (icon > 0) this.drawIcon(icon, 0, y);
                this.drawText($dataSystem.elements[id] || "?", 36, y);
                y += 32;
            });
        }
        y += 10;

        this.changeTextColor(ColorManager.systemColor());
        this.drawText("Resistencias:", 0, y); 
        this.resetTextColor();
        y += 30;
        
        if (resist.length === 0) {
            this.drawText("Ninguna", 36, y);
            y += 32;
        } else {
            resist.forEach(id => {
                const icon = ELEMENT_ICONS[id] || 0;
                if (icon > 0) this.drawIcon(icon, 0, y);
                this.drawText($dataSystem.elements[id] || "?", 36, y);
                y += 32;
            });
        }

        y += 30;

        // ============================
        // DESCRIPCIÓN CON AUTO-WRAP
        // ============================
        this.changeTextColor(ColorManager.systemColor());
        this.drawText("Descripción:", 0, y);
        this.resetTextColor();
        y += 30;

        const note = e.note || "";
        const match = note.match(/<desc:([\s\S]*?)>/i);
        const desc = match ? match[1].trim() : "Misterio insondable.";

        // Usar la nueva función que envuelve los textos automáticamente
        y = this.drawWrappedText(desc, 0, y, this.innerWidth - 20);

    } else {
        y += 20;
        const msg = "Derrota a este enemigo en batalla para analizar sus estadísticas y descubrir más información...";
        y = this.drawWrappedText(msg, 0, y, this.innerWidth - 20);
    }

    y += 20; // Margen final
    this._maxScroll = Math.max(0, y - this.innerHeight);

    // === Scroll visual bar (si es necesario) ===
    if (this._maxScroll > 0) {
        const barHeight = this.innerHeight * (this.innerHeight / y);
        const barY = (this._scrollY / this._maxScroll) * (this.innerHeight - barHeight);
        const xBar = this.innerWidth - 10;

        this.contents.fillRect(xBar, 0, 6, this.innerHeight, "#111111");
        this.contents.fillRect(xBar, barY, 6, barHeight, "#aaaaaa");
    }
};

})();
