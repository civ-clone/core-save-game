"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerClasses = void 0;
const registries_1 = require("./registries");
const ClassRegistry_1 = require("@civ-clone/core-data-object/ClassRegistry");
const DataObject_1 = require("@civ-clone/core-data-object/DataObject");
// The `core-` entity classes, which live in no `ConstructorRegistry` and so
// have to be named. Abstract bases (`Unit`, `Terrain`, `TileImprovement`) are
// deliberately absent: a save never names one, only its concrete subclasses,
// and those come from their own packages.
const City_1 = require("@civ-clone/core-city/City");
const Attack_1 = require("@civ-clone/core-unit/Yields/Attack");
const BuildCost_1 = require("@civ-clone/core-city-build/BuildCost");
const BuildItem_1 = require("@civ-clone/core-city-build/BuildItem");
const BuildProgress_1 = require("@civ-clone/core-city-build/Yields/BuildProgress");
const CityBuild_1 = require("@civ-clone/core-city-build/CityBuild");
const Capacity_1 = require("@civ-clone/core-unit-transport/Yields/Capacity");
const CargoWeight_1 = require("@civ-clone/core-unit-transport/Yields/CargoWeight");
const TransportManifest_1 = require("@civ-clone/core-unit-transport/TransportManifest");
const CityGrowth_1 = require("@civ-clone/core-city-growth/CityGrowth");
const Civilization_1 = require("@civ-clone/core-civilization/Civilization");
const Abstain_1 = require("@civ-clone/core-diplomacy/Proposal/Abstain");
const AttitudeRecord_1 = require("@civ-clone/core-diplomacy/Records/AttitudeRecord");
const Accept_1 = require("@civ-clone/core-diplomacy/Proposal/Accept");
const Acknowledge_1 = require("@civ-clone/core-diplomacy/Proposal/Acknowledge");
const Declaration_1 = require("@civ-clone/core-diplomacy/Declaration");
const Decline_1 = require("@civ-clone/core-diplomacy/Proposal/Decline");
const Defence_1 = require("@civ-clone/core-unit/Yields/Defence");
const Deal_1 = require("@civ-clone/core-deal/Deal");
const Dialogue_1 = require("@civ-clone/core-diplomacy/Negotiation/Dialogue");
const Expiry_1 = require("@civ-clone/core-diplomacy/Expiry");
const Firepower_1 = require("@civ-clone/core-unit/Yields/Firepower");
const FoodStorage_1 = require("@civ-clone/core-city-growth/Yields/FoodStorage");
const GameDifficulty_1 = require("@civ-clone/core-difficulty/GameDifficulty");
const GameResult_1 = require("@civ-clone/core-turn-based-game/GameResult");
const GoodyHut_1 = require("@civ-clone/core-goody-hut/GoodyHut");
const HitPoints_1 = require("@civ-clone/core-unit/Yields/HitPoints");
const Initiate_1 = require("@civ-clone/core-diplomacy/Negotiation/Initiate");
const Interaction_1 = require("@civ-clone/core-diplomacy/Interaction");
const Lapsed_1 = require("@civ-clone/core-diplomacy/Proposal/Lapsed");
const LandMass_1 = require("@civ-clone/core-world/LandMass");
const Research_1 = require("@civ-clone/core-science/Yields/Research");
const Movement_1 = require("@civ-clone/core-unit/Yields/Movement");
const Moves_1 = require("@civ-clone/core-unit/Yields/Moves");
const Negotiation_1 = require("@civ-clone/core-diplomacy/Negotiation");
const Never_1 = require("@civ-clone/core-diplomacy/Expiries/Never");
const OpenTerm_1 = require("@civ-clone/core-deal/OpenTerm");
const Player_1 = require("@civ-clone/core-player/Player");
const PlayerGovernment_1 = require("@civ-clone/core-government/PlayerGovernment");
const PlayerResearch_1 = require("@civ-clone/core-science/PlayerResearch");
const PlayerTile_1 = require("@civ-clone/core-player-world/PlayerTile");
const PlayerTradeRates_1 = require("@civ-clone/core-trade-rate/PlayerTradeRates");
const PlayerTreasury_1 = require("@civ-clone/core-treasury/PlayerTreasury");
const PendingEffect_1 = require("@civ-clone/core-pending-effect/PendingEffect");
const PlayerWorld_1 = require("@civ-clone/core-player-world/PlayerWorld");
const ProposeDeal_1 = require("@civ-clone/core-diplomacy/Negotiation/ProposeDeal");
const ReputationCreditRecord_1 = require("@civ-clone/core-diplomacy/Records/ReputationCreditRecord");
const ReputationRecord_1 = require("@civ-clone/core-diplomacy/Records/ReputationRecord");
const Spaceship_1 = require("@civ-clone/core-spaceship/Spaceship");
const Layout_1 = require("@civ-clone/core-spaceship/Layout");
const Part_1 = require("@civ-clone/core-spaceship/Part");
const Slot_1 = require("@civ-clone/core-spaceship/Slot");
const StrategyNote_1 = require("@civ-clone/core-strategy/StrategyNote");
const Terminate_1 = require("@civ-clone/core-diplomacy/Negotiation/Terminate");
const Tile_1 = require("@civ-clone/core-world/Tile");
const UnitLoss_1 = require("@civ-clone/core-unit/UnitLoss");
const Visibility_1 = require("@civ-clone/core-unit/Yields/Visibility");
const WorkedTile_1 = require("@civ-clone/core-city/WorkedTile");
const Specialist_1 = require("@civ-clone/core-city/Specialist");
const TradeRoute_1 = require("@civ-clone/core-city/TradeRoute");
const World_1 = require("@civ-clone/core-world/World");
const WorldPeace_1 = require("@civ-clone/core-score/WorldPeace");
const CORE_ENTITIES = [
    // `Yield` subclasses are constructed directly and appear in no registry, so
    // every `core-` one has to be named. `Moves` and `FoodStorage` were found
    // missing by the acceptance test rather than by reading the tree, which is
    // why the whole set is here rather than the two that happened to show up in
    // a twelve-turn game.
    //
    // `Research` is here now that the ambiguity is gone. There were three
    // claimants: this one, `base-city-yield-research`'s byte-identical copy —
    // which now re-exports this one, because the city's research yield *is* this
    // quantity — and `base-trade-rate-research`'s, which `extends TradeRate`
    // rather than `Yield`, is genuinely a different thing, and is tagged
    // `ResearchTradeRate`. Before that, a save naming `Research` resolved to the
    // trade rate, because it was the only claimant in a registry.
    Attack_1.default,
    Capacity_1.default,
    CargoWeight_1.default,
    Defence_1.default,
    Firepower_1.default,
    FoodStorage_1.default,
    GameDifficulty_1.default,
    GameResult_1.default,
    HitPoints_1.default,
    Movement_1.default,
    Moves_1.default,
    Research_1.default,
    UnitLoss_1.default,
    Visibility_1.default,
    WorldPeace_1.default,
    // `core-diplomacy`'s concrete classes. A save names them as soon as two
    // players meet, and before these were here every such save failed to load.
    // `Contact`, `Peace`, `War` and the proposals live in `civ1-diplomacy`.
    Abstain_1.default,
    Accept_1.default,
    Acknowledge_1.default,
    Declaration_1.default,
    Decline_1.default,
    Dialogue_1.default,
    Initiate_1.default,
    Negotiation_1.default,
    Never_1.default,
    Terminate_1.default,
    // Attitude and reputation (`Attitude`, `Reputation`): records a rule set makes the first time it sets one, so a
    // game that never does has none, and a save names them once one does.
    AttitudeRecord_1.default,
    ReputationCreditRecord_1.default,
    ReputationRecord_1.default,
    // A deal put to another player, and how it fell through. Each kind of term is named by its own package, as `OpenTerm`
    // is not one of those: it stands for any of them.
    Deal_1.default,
    Lapsed_1.default,
    OpenTerm_1.default,
    ProposeDeal_1.default,
    BuildCost_1.default,
    BuildItem_1.default,
    BuildProgress_1.default,
    City_1.default,
    CityBuild_1.default,
    CityGrowth_1.default,
    Civilization_1.default,
    Expiry_1.default,
    GoodyHut_1.default,
    Interaction_1.default,
    LandMass_1.default,
    Player_1.default,
    PlayerGovernment_1.default,
    PlayerResearch_1.default,
    PlayerTile_1.default,
    PlayerTradeRates_1.default,
    PlayerTreasury_1.default,
    PendingEffect_1.default,
    PlayerWorld_1.default,
    Spaceship_1.default,
    Layout_1.default,
    Part_1.default,
    Slot_1.default,
    Specialist_1.default,
    TradeRoute_1.default,
    StrategyNote_1.default,
    Tile_1.default,
    TransportManifest_1.default,
    WorkedTile_1.default,
    World_1.default,
];
const registerClasses = (game, options = {}) => {
    var _a, _b;
    const { collisions } = options;
    const add = (...classes) => classes.forEach((Class) => {
        try {
            game.classes.register(Class);
        }
        catch (error) {
            if (collisions && error instanceof ClassRegistry_1.DuplicateTypeError) {
                collisions.push((0, DataObject_1.typeNameOf)(Class));
                return;
            }
            throw error;
        }
    });
    const entriesIn = (registry) => typeof registry === 'object' &&
        registry !== null &&
        typeof registry.entries === 'function'
        ? registry.entries()
        : [];
    const entriesOf = (slot) => entriesIn(game[slot]);
    const slots = Object.keys(registries_1.DISPOSITIONS);
    // The `ConstructorRegistry` instances hold the classes directly.
    slots
        .filter((slot) => registries_1.DISPOSITIONS[slot] === 'classes')
        .forEach((slot) => add(...entriesOf(slot).filter((entry) => typeof entry === 'function')));
    // So do the `classes` extensions this game has made (`defineExtension`): the classes a package outside the core
    //  registered with this game's own of its registry. Only those made: a plugin fills its registry before this runs.
    //  They hold constructors and nothing else, so anything else is refused, and not passed over as if it weren't there.
    // `?.`: a game from a core-game without extensions has none.
    ((_b = (_a = game.madeExtensions) === null || _a === void 0 ? void 0 : _a.call(game)) !== null && _b !== void 0 ? _b : [])
        .filter(([extension]) => extension.disposition === 'classes')
        .forEach(([extension, value]) => {
        const entries = value.entries();
        if (!Array.isArray(entries) ||
            entries.some((entry) => typeof entry !== 'function')) {
            throw new TypeError(`The extension '${extension.name}' holds classes, and its ` +
                '`entries()` lists something that is not one. An instance is ' +
                "held by a 'state' extension.");
        }
        add(...entries);
    });
    // Two definition registries hold *instances* whose classes a save can name —
    // `traits` holds 42 `Trait`s and `attributes` 42 `Attribute`s — and taking
    // the constructor of each is the only way to reach them without depending on
    // the 40-odd `base-leader-trait-*` packages they live in.
    //
    // Named rather than derived from the disposition, because harvesting *every*
    // definition registry reaches `rules`: 1,055 `Rule` instances whose class
    // names collide 271 times over (`Action`, `Built`, `Cost`, `Created`,
    // `Yield`…) and not one of which is ever a saved entity. The collisions were
    // real but the entries were noise, and a registry full of refused names is
    // worse than one without them.
    ['attributes', 'traits'].forEach((slot) => add(...entriesOf(slot)
        .filter((entry) => typeof entry === 'object' && entry !== null)
        .map((entry) => entry.constructor)));
    add(...CORE_ENTITIES);
};
exports.registerClasses = registerClasses;
exports.default = exports.registerClasses;
//# sourceMappingURL=registerClasses.js.map