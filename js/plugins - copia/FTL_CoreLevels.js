/*:
 * @target MZ
 * @plugindesc FTL_CoreLevels: Sistema unificado de Niveles Generales, Clases y Menú Avanzado
 * @author FTL
 *
 * @help
 * Características consolidadas:
 * - Nivel General independiente con curva exponencial (cap 100).
 * - Niveles y EXP independiente por clase (cap 99).
 * - Ganancia automática de EXP de clase tras batalla.
 * - Menú avanzado "Clases" en el Menú Principal.
 * - Información ampliada del estado del personaje en el menú.
 */

(() => {

    // =====================================================
    // [1] INICIALIZACIÓN DE ACTORES (Combinado)
    // =====================================================
    const _Game_Actor_initMembers = Game_Actor.prototype.initMembers;
    Game_Actor.prototype.initMembers = function () {
        _Game_Actor_initMembers.call(this);
        // Variables para el Nivel General
        this._generalLevel = 1;
        this._generalExp = 0;
        // Variables para los Niveles de Clase
        this._classLevels = {};
        this._classExp = {};
    };

    // =====================================================
    // [2] SISTEMA DE NIVEL GENERAL
    // =====================================================
    Game_Actor.prototype.generalLevel = function () {
        return this._generalLevel || 1;
    };

    Game_Actor.prototype.generalExp = function () {
        return this._generalExp || 0;
    };

    Game_Actor.prototype.expToNextGeneralLevel = function () {
        if (this.generalLevel() >= 100) {
            return Infinity; // Ya no se puede subir más
        } else if (this.generalLevel() === 99) {
            return 1000000; // de 99 a 100 pide 1 millón (o 10 millones)
        } else {
            // Fórmula exponencial ajustada: base 100, factor 1.08
            return Math.floor(100 * Math.pow(1.08, this.generalLevel()));
        }
    };

    Game_Actor.prototype.gainGeneralExp = function (amount) {
        this._generalExp += amount;
        while (this._generalExp >= this.expToNextGeneralLevel() && this._generalLevel < 100) {
            this._generalExp -= this.expToNextGeneralLevel();
            this._generalLevel++;
            $gameMessage.add(`${this.name()} subió su Nivel de Batalla a ${this._generalLevel}!`);
        }
    };

    const _Game_Actor_paramBase = Game_Actor.prototype.paramBase;
    Game_Actor.prototype.paramBase = function (paramId) {
        let base = _Game_Actor_paramBase.call(this, paramId);
        const n = this.generalLevel();
        const r = Math.pow(5, 1 / 99) - 1; // ~1.6% por nivel

        switch (paramId) {
            case 0: base = base * Math.pow(1 + r, n - 1); break; // MHP
            case 1: base = base * Math.pow(1 + r, n - 1); break; // MMP
            case 2: base = base * Math.pow(1 + r, n - 1); break; // ATK
            case 3: base = base * Math.pow(1 + r, n - 1); break; // DEF
            case 4: base = base * Math.pow(1 + r, n - 1); break; // MAT
            case 5: base = base * Math.pow(1 + r, n - 1); break; // MDF
            case 6: base = base * Math.pow(1 + r, n - 1); break; // AGI
            case 7: base = base * Math.pow(1 + r, n - 1); break; // LUK
        }
        return Math.floor(base);
    };

    // =====================================================
    // [3] SISTEMA DE CLASES Y EXP
    // =====================================================
    Game_Actor.prototype.classLevel = function (classId) {
        return this._classLevels[classId] || 1;
    };

    Game_Actor.prototype.expForClassLevel = function (classId, level) {
        const c = $dataClasses[classId];
        if (!c) return 0;
        return this.expForLevel(level, c);
    };

    Game_Actor.prototype.expToNextClassLevel = function (classId) {
        const lvl = this.classLevel(classId);
        if (lvl >= 99) return Infinity;
        const curr = this.expForClassLevel(classId, lvl);
        const next = this.expForClassLevel(classId, lvl + 1);
        return next - curr;
    };

    Game_Actor.prototype.gainClassExp = function (classId, amount) {
        if (!this._classExp[classId]) this._classExp[classId] = 0;
        if (this.classLevel(classId) >= 99) return;

        this._classExp[classId] += amount;
        while (this._classExp[classId] >= this.expToNextClassLevel(classId) && this.classLevel(classId) < 99) {
            this._classExp[classId] -= this.expToNextClassLevel(classId);
            this._classLevels[classId] = this.classLevel(classId) + 1;
            this._pendingClassLevelUps = this._pendingClassLevelUps || [];
            this._pendingClassLevelUps.push({ classId: classId, level: this.classLevel(classId) });
            this.learnClassSkills(classId, this.classLevel(classId));
        }
    };

    Game_Actor.prototype.learnClassSkills = function (classId, level) {
        const c = $dataClasses[classId];
        if (!c) return;
        for (const learning of c.learnings) {
            if (learning.level === level) {
                this.learnSkill(learning.skillId);
            }
        }
    };

    const _Game_Actor_changeClass = Game_Actor.prototype.changeClass;
    Game_Actor.prototype.changeClass = function (classId, keepExp) {
        const old = this._classId;
        this._classLevels[old] = this._level;
        _Game_Actor_changeClass.call(this, classId, keepExp);
        this._level = this._classLevels[classId] || 1;
        this.refresh();
    };

    Game_Actor.prototype.displayLevelUp = function (newSkills) {
        // Desactivamos mensaje de nivel base del personaje
    };

    // =====================================================
    // [4] GANANCIA TRAS BATALLA (Combinado)
    // =====================================================
    const _BattleManager_makeRewards = BattleManager.makeRewards;
    BattleManager.makeRewards = function () {
        _BattleManager_makeRewards.call(this);
        this._classExpReward = this._rewards.exp;
    };

    const _BattleManager_gainRewards = BattleManager.gainRewards;
    BattleManager.gainRewards = function () {
        _BattleManager_gainRewards.call(this);
        const members = $gameParty.battleMembers();

        members.forEach(actor => {
            // EXP de Batalla
            actor.gainGeneralExp(this._rewards.exp / 4);

            // EXP de Clase
            const classId = actor.currentClass().id;
            actor.gainClassExp(classId, this._classExpReward);

            // Mensajes de subida de clase
            if (actor._pendingClassLevelUps) {
                for (const u of actor._pendingClassLevelUps) {
                    const className = $dataClasses[u.classId].name;
                    $gameMessage.add(`${actor.name()} ha subido su nivel de ${className}!`);
                }
                actor._pendingClassLevelUps = [];
            }
        });
    };

    // =====================================================
    // [5] UTILS DE UI (Íconos e Identidad visual)
    // =====================================================
    function getClassIcon(cls) {
        return cls?.meta?.ClassIcon ? Number(cls.meta.ClassIcon) : 0;
    }

    function getClassColor(cls) {
        return cls?.meta?.ClassColor ? String(cls.meta.ClassColor).trim() : null;
    }

    // =====================================================
    // [6] ESTADO EXTENSIVO EN EL MENÚ PRINCIPAL
    // =====================================================
    Window_MenuStatus.prototype.drawItem = function (index) {
        const actor = $gameParty.members()[index];
        const rect = this.itemRect(index);

        this.drawItemBackground(index);
        this.drawActorFace(actor, rect.x + 10, rect.y + 6, 96, 96);

        const leftX = rect.x + 130;
        const rightX = rect.x + rect.width - 260;
        let y = rect.y + 4;

        const classId = actor.currentClass().id;
        const cls = $dataClasses[classId];
        const icon = getClassIcon(cls);
        const color = getClassColor(cls);
        const className = cls.name;

        const classLv = actor.classLevel(classId);
        const classExp = actor._classExp?.[classId] || 0;
        const expToClass = actor.expToNextClassLevel(classId);
        const classRate = expToClass > 0 ? classExp / expToClass : 0;

        const generalLv = actor.generalLevel();
        const generalExp = actor.generalExp();
        const generalExpMax = actor.expToNextGeneralLevel();
        const generalRate = generalExpMax > 0 ? generalExp / generalExpMax : 0;

        // --- Título y Color de la Profesión
        let nameX = leftX;
        if (icon > 0) {
            this.drawIcon(icon, nameX, y + 2);
            nameX += 42;
        }
        if (color) this.changeTextColor(color);
        this.drawText(className, nameX, y, 360);
        this.resetTextColor();

        // --- Nivel y EXP de la Clase
        y += this.lineHeight() + 6;
        this.changeTextColor(ColorManager.systemColor());
        this.drawText("Nv. Clase:", leftX, y, 200);
        this.resetTextColor();

        if (classLv >= 99) {
            this.changeTextColor(ColorManager.crisisColor());
            this.drawText(String(classLv), leftX + 250, y, 100);
            this.resetTextColor();
        } else {
            this.drawText(String(classLv), leftX + 250, y, 100);
            y += this.lineHeight() - 2;
            const barW = 300;
            this.contents.fillRect(leftX, y, barW, 10, "#222");
            this.contents.fillRect(leftX, y, barW * classRate, 10, "#55ccff");
            this.drawText(`${classExp}/${expToClass}`, leftX + barW + 30, y - 6, 200);
        }

        // --- Nivel y EXP General de Batalla
        y += this.lineHeight() + 8;
        this.changeTextColor(ColorManager.systemColor());
        this.drawText("Nv. Batalla:", leftX, y, 200);
        this.resetTextColor();

        if (generalLv >= 100) {
            this.changeTextColor(ColorManager.crisisColor()); // amarillo
            this.drawText(String(generalLv), leftX + 250, y, 100);
            this.resetTextColor();
        } else {
            this.drawText(String(generalLv), leftX + 250, y, 100);
            y += this.lineHeight() - 2;
            const barW = 300;
            this.contents.fillRect(leftX, y, barW, 10, "#222");
            this.contents.fillRect(leftX, y, barW * generalRate, 10, "#ffaa44");
            this.drawText(`${generalExp}/${generalExpMax}`, leftX + barW + 30, y - 6, 200);
        }

        // --- Lado Derecho (Gauges Básicos)
        let ry = rect.y + 6;
        this.drawText(actor.name(), rightX, ry, 240, "center");
        ry += this.lineHeight() + 4;
        this.placeBasicGauges(actor, rightX + 10, ry);
    };

    // =====================================================
    // [7] ESCENA INTERACTIVA (MENÚ PROFESIONES)
    // =====================================================
    class Scene_Profesiones extends Scene_MenuBase {
        create() {
            super.create();
            this._actorIndex = 0;
            this._actor = $gameParty.members()[0];
            this.createWindows();
        }

        createWindows() {
            const headerRect = new Rectangle(0, 0, Graphics.boxWidth, 180);
            this._headerWindow = new Window_ProfesionesHeader(headerRect, this._actor);
            this.addWindow(this._headerWindow);
            this._headerWindow.setActor(this._actor);

            const listRect = new Rectangle(0, 180, Graphics.boxWidth / 2, Graphics.boxHeight - 180);
            this._listWindow = new Window_ProfesionesList(listRect, this._actor);
            this.addWindow(this._listWindow);
            this._listWindow.setActor(this._actor);

            const infoRect = new Rectangle(Graphics.boxWidth / 2, 180, Graphics.boxWidth / 2, Graphics.boxHeight - 180);
            this._infoWindow = new Window_ProfesionesInfo(infoRect, this._actor);
            this.addWindow(this._infoWindow);
            this._infoWindow.setActor(this._actor);

            this._listWindow.activate();
            this._listWindow.select(0);
        }

        update() {
            super.update();
            if (Input.isTriggered("cancel")) SceneManager.pop();
            if (Input.isTriggered("right")) this.nextActor();
            if (Input.isTriggered("left")) this.prevActor();
            this._infoWindow.refresh();
        }

        nextActor() {
            const m = $gameParty.members();
            this._actorIndex = (this._actorIndex + 1) % m.length;
            this._actor = m[this._actorIndex];
            this.refreshActor();
        }

        prevActor() {
            const m = $gameParty.members();
            this._actorIndex = (this._actorIndex - 1 + m.length) % m.length;
            this._actor = m[this._actorIndex];
            this.refreshActor();
        }

        refreshActor() {
            this._headerWindow.setActor(this._actor);
            this._listWindow.setActor(this._actor);
            this._listWindow.select(0);
            this._infoWindow.setActor(this._actor);
        }
    }

    function Window_ProfesionesHeader(rect, actor) {
        this._actor = actor;
        this.initialize(rect);
    }
    Window_ProfesionesHeader.prototype = Object.create(Window_Base.prototype);
    Window_ProfesionesHeader.prototype.constructor = Window_ProfesionesHeader;

    Window_ProfesionesHeader.prototype.setActor = function (actor) {
        this._actor = actor;
        this.refresh();
    };

    Window_ProfesionesHeader.prototype.refresh = function () {
        this.contents.clear();
        if (!this._actor) return;
        const actor = this._actor;
        this.drawFace(actor.faceName(), actor.faceIndex(), 20, 10);
        this.drawText(actor.name(), 200, 20, 300);
        const cls = actor.currentClass();
        const lvl = actor.classLevel(cls.id);
        this.drawText(cls.name + " Nv " + lvl, 200, 70, 300);
        this.drawText("◀", Graphics.boxWidth - 220, 20, 50, "center");
        this.drawText("▶", Graphics.boxWidth - 120, 20, 50, "center");
    };

    function Window_ProfesionesList(rect, actor) {
        this._actor = actor;
        this._classList = [];
        Window_Selectable.prototype.initialize.call(this, rect);
        this.refresh();
    }
    Window_ProfesionesList.prototype = Object.create(Window_Selectable.prototype);
    Window_ProfesionesList.prototype.constructor = Window_ProfesionesList;

    Window_ProfesionesList.prototype.setActor = function (actor) {
        this._actor = actor;
        this.refresh();
    };

    Window_ProfesionesList.prototype.makeClassList = function () {
        this._classList = [];
        for (let id = 1; id < $dataClasses.length; id++) {
            const c = $dataClasses[id];
            if (!c) continue;
            const exp = this._actor._classExp?.[id] || 0;
            if (exp > 0) this._classList.push(id);
        }
    };

    Window_ProfesionesList.prototype.maxItems = function () { return this._classList.length; };
    Window_ProfesionesList.prototype.itemHeight = function () { return 70; };
    Window_ProfesionesList.prototype.isCurrentItemEnabled = function () { return true; };

    Window_ProfesionesList.prototype.refresh = function () {
        this.makeClassList();
        this.createContents();
        this.drawAllItems();
    };

    Window_ProfesionesList.prototype.drawItem = function (index) {
        const id = this._classList[index];
        const c = $dataClasses[id];
        if (!c) return;
        const exp = this._actor._classExp?.[id] || 0;
        const lvl = this._actor.classLevel(id);
        const max = this._actor.expToNextClassLevel(id);
        const rate = max > 0 ? exp / max : 0;
        const rect = this.itemRect(index);
        let x = rect.x + 20;
        let y = rect.y + 10;
        const icon = getClassIcon(c);
        const color = getClassColor(c);

        if (icon > 0) {
            this.drawIcon(icon, x, y);
            x += 40;
        }
        if (color) this.changeTextColor(color);
        this.drawText(c.name, x, y, 200);
        this.resetTextColor();
        this.drawText("Nv " + lvl, x + 220, y, 100);

        if (lvl >= 99) {
            this.drawIcon(89, x + 320, y);
        } else {
            const barW = 200;
            const barX = x;
            const barY = y + 30;
            this.contents.fillRect(barX, barY, barW, 12, "#222");
            this.contents.fillRect(barX, barY, barW * rate, 12, "#55ccff");
            this.drawText(`${exp} / ${max}`, barX + barW + 20, barY - 6, 200);
        }
    };

    function Window_ProfesionesInfo(rect, actor) {
        this._actor = actor;
        this.initialize(rect);
    }
    Window_ProfesionesInfo.prototype = Object.create(Window_Base.prototype);
    Window_ProfesionesInfo.prototype.constructor = Window_ProfesionesInfo;

    Window_ProfesionesInfo.prototype.setActor = function (actor) {
        this._actor = actor;
        this.refresh();
    };

    Window_ProfesionesInfo.prototype.refresh = function () {
        this.contents.clear();
        if (!this._actor) return;
        const listWindow = SceneManager._scene._listWindow;
        if (!listWindow || listWindow.index() === -1) return;
        const index = listWindow.index();
        const id = listWindow._classList[index];
        const cls = $dataClasses[id];
        if (!cls) return;

        const exp = this._actor._classExp?.[id] || 0;
        if (exp <= 0) return;

        const definicion = cls.meta.Definicion || "Sin descripción.";
        this.drawWrappedText(definicion, 20, 20, this.innerWidth - 40);

        const imageName = cls.meta.ImagenClase;
        if (imageName) {
            const cleanName = imageName.trim();
            const bitmap = ImageManager.loadPicture(cleanName);
            bitmap.addLoadListener(() => {
                if (!bitmap.isReady()) return;
                const x = (this.innerWidth - bitmap.width) / 2;
                const y = this.contents.height - bitmap.height - 20;
                this.contents.blt(bitmap, 0, 0, bitmap.width, bitmap.height, x, y);
            });
        }
    };

    Window_ProfesionesInfo.prototype.drawWrappedText = function (text, x, y, maxWidth) {
        if (!text) return y;
        const words = text.split(" ");
        let finalString = "";
        let currentLine = "";
        const measureWidth = (str) => {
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
        this.drawTextEx(finalString, x, y, maxWidth);
        const lineCount = finalString.split("\n").length;
        return y + (lineCount * this.lineHeight());
    };

    // =====================================================
    // [8] GANCHOS DEL MENÚ
    // =====================================================
    const _addCmd = Window_MenuCommand.prototype.addOriginalCommands;
    Window_MenuCommand.prototype.addOriginalCommands = function () {
        _addCmd.call(this);
        this.addCommand("Clases", "profesiones", true);
    };

    const _menuHandler = Scene_Menu.prototype.createCommandWindow;
    Scene_Menu.prototype.createCommandWindow = function () {
        _menuHandler.call(this);
        this._commandWindow.setHandler("profesiones", () => {
            SceneManager.push(Scene_Profesiones);
        });
    };

})();
