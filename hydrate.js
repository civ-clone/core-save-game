"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hydrate = exports.assertCompatible = void 0;
const DataObject_1 = require("@civ-clone/core-data-object/DataObject");
const SaveGame_1 = require("./SaveGame");
const CityName_1 = require("@civ-clone/core-civilization/CityName");
const Extension_1 = require("@civ-clone/core-game/Extension");
const registries_1 = require("./registries");
const encode_1 = require("./encode");
const BusyRegistry_1 = require("@civ-clone/core-unit/BusyRegistry");
/**
 * Three tiers, from `03-save-format.md`, and the middle one is the reason they
 * are not one check:
 *
 * - **missing plugin — refuse.** The save names entity types this engine cannot
 *   construct, and loading would fail part-way through with a worse message.
 * - **extra plugin — allow.** New rules apply to the restored game. That is how
 *   a player adds a mod to a running game, and it is a feature.
 * - **version drift — warn.** Blocking on it would make saves worthless after
 *   any dependency update, which across 328 packages is constantly.
 */
const assertCompatible = (save, game) => {
    if (save.format !== SaveGame_1.FORMAT) {
        throw new SaveGame_1.SaveError(`Unsupported save format ${save.format}; this engine reads ${SaveGame_1.FORMAT}.` +
            (save.format === 1
                ? ' Format 1 saves record an ambiguous class reference for a ' +
                    "player's treasury — they load without error and then apply no " +
                    'production, food or trade — so they are refused rather than ' +
                    'played. See SaveGame.ts.'
                : ''));
    }
    const loaded = game.engine.plugins();
    if (Object.keys(loaded).length === 0) {
        throw new SaveGame_1.SaveError('The engine has no plugin manifest, so compatibility cannot be ' +
            'checked. Loading anyway would mean discovering a missing plugin as a ' +
            'failure part-way through hydration.');
    }
    const missing = Object.keys(save.engine.plugins).filter((name) => !(name in loaded));
    if (missing.length > 0) {
        throw new SaveGame_1.SaveError(`Save needs plugins that are not loaded: ${missing.sort().join(', ')}.`);
    }
    const drifted = Object.entries(save.engine.plugins)
        .filter(([name, version]) => loaded[name] !== version)
        .map(([name, version]) => `${name} ${version} → ${loaded[name]}`);
    if (drifted.length > 0) {
        game.engine.emit('save:version-drift', drifted);
    }
};
exports.assertCompatible = assertCompatible;
/** Whether a name in a file's `registries` is an extension's (`<owner>:<what>`): no slot's name has a `:`. */
const isExtension = (name) => name.includes(':');
/** The extension a file names, which must be one defined here that holds state. */
const stateExtension = (name) => {
    const extension = (0, Extension_1.extensionNamed)(name);
    if (extension === null) {
        throw new SaveGame_1.SaveError(`Save carries state for '${name}', an extension nothing loaded here ` +
            'defines. Either the plugin that owns it is missing, or it defined ' +
            'it with another installed copy of core-game.');
    }
    if (extension.disposition !== 'state') {
        throw new SaveGame_1.SaveError(`Save carries membership for '${name}', which holds ` +
            `${extension.disposition} in this engine, not runtime state.`);
    }
    return extension;
};
/**
 * Load a save into a game.
 *
 * Seven passes, and only the first two touch entity data. **Allocate-then-fill
 * removes the topological ordering requirement entirely**: references resolve
 * against a complete map, so cycles cost nothing and a plugin adding one field
 * cannot break loading with a confusing error. Entities are still *written* in
 * id order, for diffability rather than because the loader needs it.
 */
const hydrate = (save, game) => {
    (0, exports.assertCompatible)(save, game);
    // Before anything is changed: state the file carries for an extension nothing here defines can't be put back.
    Object.keys(save.registries).filter(isExtension).forEach(stateExtension);
    // Before anything is allocated, or the first entity created after the load
    // takes an id a loaded entity already holds.
    // The turn, before anything can read it. It is recorded in the file's
    // metadata rather than as an entity — nothing references a `Turn` — so
    // without this a loaded game resumes at turn 0 with a turn-40 world. In one
    // process that went unnoticed: the loaded game adopted the same `Turn`
    // object the saved one had been counting. The year follows from the turn.
    game.turn.set(save.meta.turn);
    (0, DataObject_1.restoreIdCounters)(save.idCounters);
    game.rng.restore(save.rng.seed, save.rng.calls);
    const instances = new Map();
    // Pass 1 — allocate. No constructors, so no `city:created`, no `unit:created`
    // and no ordering requirement. This is what the `#private` → `private`
    // migration bought.
    save.entities.forEach(({ id, type }) => {
        const Type = game.classes.get(type);
        if (!Type) {
            throw new SaveGame_1.SaveError(`Unknown entity type '${type}'. Either a plugin is missing, or the ` +
                'class was never registered with `game.classes`.');
        }
        instances.set(id, Object.create(Type.prototype));
    });
    // Pass 2 — fill. `$ref`s resolve against the complete map above.
    const context = { instances, classes: game.classes };
    save.entities.forEach(({ id, keys, state }) => {
        const entity = instances.get(id);
        Object.assign(entity, (0, encode_1.decode)(state, context), {
            _id: id,
            _keys: [...keys],
        });
    });
    // The rules the game was played with, before anything is rebuilt under them: the hooks of pass 3 are the first
    //  thing here that can ask a rule anything. After the first two passes, so that a file this engine cannot read
    //  (an unknown entity type) is refused before the rules of the game it was to be loaded into are switched.
    restoreRuleSets(save, game);
    // Pass 3 — re-attach the collaborators and caches a file cannot carry, and
    // run any `onHydrated` hook. `inject` throws if it leaves a transient field
    // undefined, so a class this does not know about fails the load rather than
    // returning `undefined` from an accessor.
    // All of them together: a hook may read any other entity — `City` recomputes
    // its fat cross from the world — so filling, hooks and the transient-field
    // assertion are three sweeps rather than one pass per entity.
    game.injectAll(instances.values());
    // Pass 4 — registry membership, in saved order. `EntityRegistry.register`
    // dedupes by identity, so a definition registry that plugin imports already
    // filled does not double up.
    Object.entries(save.registries).forEach(([slot, ids]) => {
        if (!isExtension(slot) &&
            registries_1.DISPOSITIONS[slot] !== 'state') {
            throw new SaveGame_1.SaveError(`Save carries membership for '${slot}', which is not runtime state ` +
                'in this engine. Loading it would register duplicates over the ' +
                'definitions plugin imports have already created.');
        }
        // An extension's own registry, made now if no entity's field already asked this game for it.
        const registry = (isExtension(slot)
            ? game.extension(stateExtension(slot))
            : game[slot]);
        if (typeof (registry === null || registry === void 0 ? void 0 : registry.register) !== 'function') {
            throw new SaveGame_1.SaveError(`Save carries membership for '${slot}', which has no \`register\` ` +
                'to put it back with.');
        }
        registry.register(...ids.map((id) => {
            const entity = instances.get(id);
            if (!entity) {
                throw new SaveGame_1.SaveError(`Registry '${slot}' names entity '${id}', which the save does ` +
                    'not contain.');
            }
            return entity;
        }));
    });
    // Pass 5 — rebuild the rules a unit was holding.
    //
    // Separate from the fill because rebuilding one needs the entity that holds
    // it: `decode` walks a field's value with no idea whose field it is, so it
    // leaves the marker alone and this resolves it with the owner in hand.
    //
    // The rule itself is not restored — it is *rebuilt*, by the package that
    // owns it, from the entity and whatever `PendingEffect` says about it. **And
    // that is why it runs here, after registry membership rather than before
    // it.** A delayed action's factory asks `pendingEffects.getByTarget(unit)`
    // for the effect carrying its completion turn, and a registry nothing has
    // been registered into yet answers with nothing: a unit saved part-way
    // through fortifying failed to load, naming an effect the file did in fact
    // contain. Filling the objects is not enough; they have to be *findable*.
    //
    // Findable *in this game*. The factories are registered at import, closing
    // over the singleton registries, so the game is passed along: loaded into
    // any `Game` but `defaultGame` — `gameForLoad`'s, say — a fortifying unit's
    // factory searched the singletons, found only the saved game's effect, owed
    // to the saved unit rather than this one, and refused the load
    // (civ-clone/web-renderer#245).
    instances.forEach((entity) => {
        const record = entity;
        Object.keys(record).forEach((field) => {
            const value = record[field];
            if ((0, encode_1.isBusyRef)(value)) {
                record[field] = BusyRegistry_1.instance.rebuild(value.$busy, entity, game);
            }
        });
    });
    // Pass 6 — re-apply the claims players hold on constructor registries.
    reclaim(save, game, instances);
    // Pass 7 — take the names already handed out back out of the name pool.
    reclaimCityNames(save, game, instances);
    game.engine.emit('save:loaded', save.meta);
};
exports.hydrate = hydrate;
/**
 * A game chooses its rule sets when it starts, and they are fixed from then
 * on, so a loaded game has to be put back under the same ones
 * (civ-clone/web-renderer#158).
 *
 * A choice that nothing registered answers to any more — a set from a plugin
 * version that had it, say — is reported and not refused, on the same
 * reasoning as version drift: the game still loads, and the host can tell the
 * player which rules could not be put back. A file from before rule sets has
 * none, and was played with every set as it starts.
 */
const restoreRuleSets = (save, game) => {
    var _a, _b;
    const choices = (_b = (_a = save.ruleSets) === null || _a === void 0 ? void 0 : _a.choices) !== null && _b !== void 0 ? _b : [];
    if (!Array.isArray(choices) ||
        choices.some((choice) => choice === null ||
            typeof choice !== 'object' ||
            typeof choice.id !== 'string')) {
        throw new SaveGame_1.SaveError("The save's `ruleSets.choices` is not a list of `{ id, value }`.");
    }
    // With what it was made with, by which a set that was all off is told from one with only some off (`recordStarts`,
    //  civ-clone/web-renderer#2432).
    const unknown = game.ruleSets.restore(choices, save.engine.plugins);
    if (unknown.length > 0) {
        game.engine.emit('save:rule-sets-unknown', unknown);
    }
};
/**
 * `civ1-player` unregisters a civilisation when a player takes it, so no two
 * players share one. A fresh boot re-registers all of them, so a loaded game
 * would let a later player claim one that is already in use.
 *
 * No extra save data: the restored players already carry their civilisations
 * and leaders, so the claims can be replayed from them.
 */
const reclaim = (save, game, instances) => {
    var _a, _b;
    // The players still in the game, and those who were, whose civilizations stay claimed: a defeated player is gone
    //  from `players` but keeps its `PlayerWorld`. Without them a load hands a destroyed civilization out again
    //  (civ-clone/web-renderer#178).
    const players = [
        ...new Set([
            ...((_a = save.registries.players) !== null && _a !== void 0 ? _a : []).map((id) => instances.get(id)),
            ...((_b = save.registries.playerWorlds) !== null && _b !== void 0 ? _b : []).map((id) => {
                var _a, _b;
                return (_b = (_a = instances.get(id)) === null || _a === void 0 ? void 0 : _a.player) === null || _b === void 0 ? void 0 : _b.call(_a);
            }),
        ].filter((entity) => entity !== undefined)),
    ];
    players.forEach((player) => {
        var _a, _b, _c, _d;
        const civilization = (_b = (_a = player).civilization) === null || _b === void 0 ? void 0 : _b.call(_a);
        if (!civilization) {
            return;
        }
        const CivilizationType = civilization.sourceClass();
        if (game.civilizations.includes(CivilizationType)) {
            game.civilizations.unregister(CivilizationType);
        }
        const leader = (_d = (_c = civilization).leader) === null || _d === void 0 ? void 0 : _d.call(_c);
        if (leader) {
            const LeaderType = leader.sourceClass();
            if (game.leaders.includes(LeaderType)) {
                game.leaders.unregister(LeaderType);
            }
        }
    });
};
/**
 * The city name pool is a definition registry, so a fresh boot fills it again
 * and a loaded game would hand out names the saved game already used — the
 * capital's first, because founding a city always asks for a capital name
 * (civ-clone/web-renderer#120).
 *
 * A file that records `cityNames` is replayed exactly, which also leaves the
 * pool as the saved game had it, so the names drawn after a load are the ones
 * an uninterrupted game would have drawn. An older file has only its cities to
 * go on: their names come out of the pool, each against the civilization of
 * the player who founded it, and the counter resumes after the highest `City #n`. The
 * names of cities destroyed before such a save can't be recovered.
 */
const reclaimCityNames = (save, game, instances) => {
    var _a;
    if (save.cityNames) {
        game.cityNames.restore(save.cityNames.taken.map(({ name, civilization }) => {
            if (civilization === null) {
                return new CityName_1.default(name, null);
            }
            const CivilizationType = game.classes.get(civilization);
            if (!CivilizationType) {
                throw new SaveGame_1.SaveError(`City name '${name}' belongs to civilization '${civilization}', ` +
                    'which is not registered with `game.classes`.');
            }
            return new CityName_1.default(name, CivilizationType);
        }), save.cityNames.counter);
        return;
    }
    const cities = ((_a = save.registries.cities) !== null && _a !== void 0 ? _a : [])
        .map((id) => instances.get(id))
        .filter((entity) => entity !== undefined)
        .map((city) => city);
    const counter = cities.reduce((highest, city) => {
        var _a;
        const [, number] = (_a = city.name().match(/^City #(\d+)$/)) !== null && _a !== void 0 ? _a : [];
        return number ? Math.max(highest, Number(number) + 1) : highest;
    }, 1);
    // Against the civilization that founded the city, not the one holding it:
    // a Greek Athens captured by England took its name from the Greek pool.
    game.cityNames.restore(cities.map((city) => {
        var _a, _b;
        return new CityName_1.default(city.name(), ((_b = (_a = city.originalPlayer) === null || _a === void 0 ? void 0 : _a.call(city)) !== null && _b !== void 0 ? _b : city.player())
            .civilization()
            .sourceClass());
    }), counter);
};
exports.default = exports.hydrate;
//# sourceMappingURL=hydrate.js.map