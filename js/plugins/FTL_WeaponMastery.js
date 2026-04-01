/*:
 * @target MZ
 * @plugindesc FTL_WeaponMastery: Sistema unificado de Maestría de Armas, Estados al Atacar y Visor.
 * @author FTL
 *
 * @help
 * Características consolidadas:
 * - Otorga EXP de armas por uso (con etiquetas <weaponExp:N>).
 * - Aplica estados alterados según el arma equipada (etiquetas <state:ID,chance>).
 * - Otorga bonos de estadísticas según el nivel de maestría.
 * - Otorga habilidades según el nivel de maestría. (etiquetas <skill:ID,level>)
 * - Menú visual de maestría accesible vía window.openWeaponMasteryMenu(actorId).
 * 
 * Configuración:
 * Usa la Variable ID 10 para almacenar los progresos.
 */

(() => {

    const VAR_ID = 10;
    const MAX_CHANCE = 0.5; // probabilidad máxima de aplicar estado (50%)
    const DEFAULT_NOTE = "<state:6,0.005>"; // estado por defecto sin arma (State ID 6)

    // =====================================================
    // [1] INICIALIZACIÓN DE DATOS (Maestrías)
    // =====================================================
    function initActorData(actorId) {
        const data = $gameVariables.value(VAR_ID) || {};

        if (!data[actorId]) {
            data[actorId] = {
                desarmado: { lvl: 1, exp: 0 }
            };
        }

        // Auto-update dynamically from Database
        if ($dataSystem && $dataSystem.weaponTypes) {
            for (let i = 1; i < $dataSystem.weaponTypes.length; i++) {
                const wName = $dataSystem.weaponTypes[i];
                if (wName) {
                    const key = wName.toLowerCase().trim();
                    if (!data[actorId][key]) {
                        data[actorId][key] = { lvl: 1, exp: 0 };
                    }
                }
            }
        }

        $gameVariables.setValue(VAR_ID, data);
    }

    const _Game_Party_setupStartingMembers = Game_Party.prototype.setupStartingMembers;
    Game_Party.prototype.setupStartingMembers = function () {
        _Game_Party_setupStartingMembers.call(this);
        this.members().forEach(actor => {
            initActorData(actor.actorId());
        });
    };

    const _Game_Party_addActor = Game_Party.prototype.addActor;
    Game_Party.prototype.addActor = function (actorId) {
        _Game_Party_addActor.call(this, actorId);
        initActorData(actorId);
    };

    // =====================================================
    // [2] MÉTODOS DEL ACTOR (Info de Armas)
    // =====================================================
    Game_Actor.prototype.weaponData = function () {
        const data = $gameVariables.value(VAR_ID) || {};
        return data[this.actorId()];
    };

    Game_Actor.prototype.weaponCategory = function () {
        const weapon = this.weapons()[0];
        if (!weapon) return "desarmado";

        const note = weapon.note || "";
        if (note.includes("<desarmado>")) return "desarmado";

        const typeId = weapon.wtypeId;
        if (typeId && $dataSystem && $dataSystem.weaponTypes[typeId]) {
            return $dataSystem.weaponTypes[typeId].toLowerCase().trim();
        }

        return "desarmado";
    };

    function expToNextWeaponLevel(lvl) {
        return 50 + lvl * 25;
    }

    Game_Actor.prototype.gainWeaponExp = function (type, amount) {
        const data = $gameVariables.value(VAR_ID) || {};
        const actorData = data[this.actorId()];

        if (!actorData || !actorData[type] || actorData[type].lvl >= 100) return;

        actorData[type].exp += amount;
        let needed = expToNextWeaponLevel(actorData[type].lvl);
        let leveledUp = false;

        while (actorData[type].lvl < 100 && actorData[type].exp >= needed) {
            actorData[type].exp -= needed;
            actorData[type].lvl++;
            needed = expToNextWeaponLevel(actorData[type].lvl);
            leveledUp = true;
        }

        if (actorData[type].lvl >= 100) {
            actorData[type].exp = 0; // Cap visual en Nivel 100
        }
        
        $gameVariables.setValue(VAR_ID, data);

        if (leveledUp) {
            this.checkWeaponMasterySkills();
        }
    };

    Game_Actor.prototype.checkWeaponMasterySkills = function () {
        let validTypes = ["desarmado"];
        if ($dataSystem && $dataSystem.weaponTypes) {
            for (let i = 1; i < $dataSystem.weaponTypes.length; i++) {
                if ($dataSystem.weaponTypes[i]) {
                    validTypes.push($dataSystem.weaponTypes[i].toLowerCase().trim());
                }
            }
        }
        const patternStr = "<(" + validTypes.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + "):\\s*(\\d+)>";

        for (let i = 1; i < $dataSkills.length; i++) {
            const skill = $dataSkills[i];
            if (!skill || this.isLearnedSkill(skill.id)) continue;

            const lines = (skill.note || "").split('\n');
            for (const line of lines) {
                const regex = new RegExp(patternStr, "gi");
                let match;
                let tagsFound = 0;
                let tagsMet = 0;

                while ((match = regex.exec(line)) !== null) {
                    tagsFound++;
                    const wType = match[1].toLowerCase();
                    const reqLvl = Number(match[2]);
                    if (this.weaponLevel(wType) >= reqLvl) {
                        tagsMet++;
                    }
                }

                if (tagsFound > 0 && tagsFound === tagsMet) {
                    this.learnSkill(skill.id);
                    $gameMessage.add(`${this.name()} aprendió ${skill.name}!`);
                    break;
                }
            }
        }
    };

    Game_Actor.prototype.weaponLevel = function (type) {
        const data = this.weaponData();
        if (!data || !data[type]) return 0;
        return data[type].lvl;
    };

    Game_Actor.prototype.weaponExp = function (type) {
        const data = this.weaponData();
        if (!data || !data[type]) return 0;
        return data[type].exp;
    };

    // =====================================================
    // [3] ACCIÓN DE BATALLA (EXP y Estados)
    // =====================================================
    const _FTL_Game_Action_apply = Game_Action.prototype.apply;
    Game_Action.prototype.apply = function (target) {
        _FTL_Game_Action_apply.call(this, target);

        const subject = this.subject();
        const item = this.item();
        if (!subject || !subject.isActor() || !item) return;

        // A. Subida de Maestría (Exp)
    const expMatch = (item.note || "").match(/<weaponExp:(\d+)>/i);
    let expAmount = 0;
    
    if (expMatch) {
        expAmount = Number(expMatch[1]);
    } else if (item.id === subject.attackSkillId()) {
        // 150 automático para ataques por defecto sin etiqueta
        expAmount = 150;
    }

    if (expAmount > 0) {
        const type = subject.weaponCategory();
        subject.gainWeaponExp(type, expAmount);
    }

        // B. Aplicar Estados (basado en la maestría)
        if (item.damage && item.damage.type !== 0) { // Solo si causa daño
            const arma = subject.weapons()[0];
            const note = (arma && arma.note) ? arma.note : DEFAULT_NOTE;
            const tipo = subject.weaponCategory();
            const lvl = subject.weaponLevel(tipo);

            if (lvl) {
                const regex = /<state:(\w+),([\d.]+)>/gi;
                let match;
                while ((match = regex.exec(note)) !== null) {
                    let stateId = Number(match[1]);
                    if (isNaN(stateId)) {
                        stateId = $dataStates.findIndex(s => s && s.name.toUpperCase() === match[1].toUpperCase());
                    }
                    const factor = Number(match[2]);
                    const chance = Math.min(lvl * factor, MAX_CHANCE);

                    if ($dataStates[stateId] && Math.random() < chance) {
                        target.addState(stateId);
                    }
                }
            }
        }
    };

    // =====================================================
    // [4] UTILS DE UI DEL VISOR
    // =====================================================
    function getColor(rate) {
        if (rate > 0.66) return "#00ff88"; // Verde
        if (rate > 0.33) return "#ffaa00"; // Naranja
        return "#ff4444"; // Rojo
    }

    // =====================================================
    // [5] ESCENA DEL VISOR
    // =====================================================
    class Scene_WeaponMastery extends Scene_MenuBase {
        prepare(actorId) {
            this._actorId = actorId;
        }

        create() {
            super.create();
            this._actor = $gameActors.actor(this._actorId);
            this.createWindow();
        }

        createWindow() {
            const rect = new Rectangle(0, 0, Graphics.width, Graphics.height);
            this._window = new Window_Mastery(rect, this._actor);
            this.addWindow(this._window);
        }

        update() {
            super.update();
            if (Input.isTriggered("cancel")) SceneManager.pop();
            if (Input.isTriggered("right")) this.nextActor();
            if (Input.isTriggered("left")) this.prevActor();
        }

        nextActor() {
            const members = $gameParty.members();
            let index = members.indexOf(this._actor);
            index = (index + 1) % members.length;
            this._actor = members[index];
            this._window.setActor(this._actor);
        }

        prevActor() {
            const members = $gameParty.members();
            let index = members.indexOf(this._actor);
            index = (index - 1 + members.length) % members.length;
            this._actor = members[index];
            this._window.setActor(this._actor);
        }
    }

    // =====================================================
    // [6] VENTANA DEL VISOR (Sin cursor, con scroll)
    // =====================================================
    function Window_Mastery(rect, actor) {
        this._actor = actor;
        this._scrollY = 0;
        this._maxScroll = 0;
        this._rates = [];
        this.initialize(rect);
    }

    Window_Mastery.prototype = Object.create(Window_Base.prototype);
    Window_Mastery.prototype.constructor = Window_Mastery;

    Window_Mastery.prototype.setActor = function (actor) {
        this._actor = actor;
        this._scrollY = 0;
        this._rates = [];
        this.refresh();
    };

    Window_Mastery.prototype.update = function () {
        Window_Base.prototype.update.call(this);

        // Scroll teclado
        if (Input.isPressed("down")) this._scrollY += 10;
        if (Input.isPressed("up")) this._scrollY -= 10;

        // Scroll mouse
        this._scrollY += TouchInput.wheelY;

        this._scrollY = Math.max(0, Math.min(this._scrollY, this._maxScroll));
        this.origin.y = this._scrollY;

        this.refresh();
    };

    Window_Mastery.prototype.refresh = function () {
        this.contents.clear();
        if (!this._actor) return;

        const data = $gameVariables.value(VAR_ID);
        if (!data || !data[this._actor.actorId()]) return;

        const actorData = data[this._actor.actorId()];

        // 🎭 FACE
        this.drawFace(this._actor.faceName(), this._actor.faceIndex(), 20, 20);
        this.drawText(this._actor.name(), 200, 20, 300);

        // 🔥 DINÁMICO
        const entries = Object.entries(actorData);
        let y = 150;

        entries.forEach(([key, obj], i) => {

            if (!this._rates[i]) this._rates[i] = 0;

            const lvl = obj.lvl;
            const exp = obj.exp;
            const max = expToNextWeaponLevel(lvl);

            const rateTarget = exp / max;
            this._rates[i] += (rateTarget - this._rates[i]) * 0.1;

            const rate = this._rates[i];
            const x = 40;

            // Nombre bonito
            const name = key.charAt(0).toUpperCase() + key.slice(1);

            this.drawText(name, x, y, 200);
            this.drawText("Nivel " + lvl, x + 220, y, 200);

            const barWidth = 400;
            const fillW = barWidth * rate;
            const color = getColor(rate);

            this.contents.fillRect(x, y + 40, barWidth, 12, "#222222");
            this.contents.fillRect(x, y + 40, fillW, 12, color);

            this.drawText(exp + " / " + max, x, y + 60, 300);

            y += 100;
        });

        this._maxScroll = Math.max(0, y - this.innerHeight);

        // Barra de scroll visual
        if (this._maxScroll > 0) {
            const barHeight = this.innerHeight * (this.innerHeight / y);
            const barY = (this._scrollY / this._maxScroll) * (this.innerHeight - barHeight);
            const x = this.innerWidth - 10;

            this.contents.fillRect(x, 0, 6, this.innerHeight, "#111111");
            this.contents.fillRect(x, barY, 6, barHeight, "#aaaaaa");
        }
    };

    // =====================================================
    // [7] COMANDO PÚBLICO
    // =====================================================
    window.openWeaponMasteryMenu = function (actorId) {
        SceneManager.push(Scene_WeaponMastery);
        SceneManager.prepareNextScene(actorId);
    };

// =====================================================
// [8] INTEGRACIÓN MENÚ DE ESTADO (HEADER DERECHO)
// =====================================================
const UI_Mastery_Icons = {
    desarmado: 77,
    espada: 1104,
    daga: 1088,
    mazo: 1344,
    lanza: 1264,
    hacha: 1136,
    arco: 1184,
    ballesta: 1200,
    balista: 1216
};

function getMasteryTitleInfo(lvl) {
    if (lvl >= 100) return { title: "Supremo", icon: 87 };
    if (lvl >= 91) return { title: "Legendario", icon: 88 };
    if (lvl >= 81) return { title: "Élite", icon: 88 };
    if (lvl >= 71) return { title: "Maestro", icon: 88 };
    if (lvl >= 61) return { title: "Veterano", icon: 88 };
    if (lvl >= 51) return { title: "Experto", icon: 88 };
    if (lvl >= 41) return { title: "Adepto", icon: 89 };
    if (lvl >= 31) return { title: "Discípulo", icon: 89 };
    if (lvl >= 21) return { title: "Iniciado", icon: 89 };
    if (lvl >= 11) return { title: "Aprendiz", icon: 89 };
    return { title: "Novato", icon: 89 };
}

const _Window_Status_refresh = Window_Status.prototype.refresh;
if (_Window_Status_refresh) {
    Window_Status.prototype.refresh = function() {
        _Window_Status_refresh.call(this);
        if (this._actor) {
            this.drawWeaponMasteries(this._actor);
        }
    };
    
    Window_Status.prototype.drawWeaponMasteries = function(actor) {
        const data = $gameVariables.value(VAR_ID);
        if (!data || !data[actor.actorId()]) return;
        const actorData = data[actor.actorId()];
        
        const rightX = Math.floor(this.innerWidth / 2) + 20; 
        let y = 10;
        
        this.changeTextColor(ColorManager.systemColor());
        this.drawText("Maestría de Armas", rightX, y, 300);
        this.resetTextColor();
        
        y += this.lineHeight();
        
        for (const [wType, info] of Object.entries(actorData)) {
            // Ignorar los que estén Nivel 1 y sin usar
            if (info.exp === 0 && info.lvl === 1) continue;
            
            let ry = y;
            const icon1 = UI_Mastery_Icons[wType] || 16;
            const nameW = wType.charAt(0).toUpperCase() + wType.slice(1);
            const rank = getMasteryTitleInfo(info.lvl);
            
            this.drawIcon(icon1, rightX, ry);
            this.drawText(nameW, rightX + 36, ry, 140);
            
            this.drawText(rank.title, rightX + 180, ry, 140);
            this.drawIcon(rank.icon, rightX + 320, ry);
            
            y += this.lineHeight();
            if (y + this.lineHeight() > this.innerHeight) break; // Límite por alto de ventana
        }
    };
}

})();
