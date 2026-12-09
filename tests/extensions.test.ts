import Player from '@civ-clone/core-player/Player';
import { DataObject } from '@civ-clone/core-data-object/DataObject';
import { PendingEffect } from '@civ-clone/core-pending-effect';
import { ConstructorRegistry } from '@civ-clone/core-registry/ConstructorRegistry';
import { EntityRegistry } from '@civ-clone/core-registry/EntityRegistry';
import { Game } from '@civ-clone/core-game/Game';
import { SaveError } from '../SaveGame';
import { defineExtension } from '@civ-clone/core-game/Extension';
import { expect } from 'chai';
import { gameForLoad } from '../gameForLoad';
import { hydrate } from '../hydrate';
import { registerClasses } from '../registerClasses';
import { save } from '../save';

/** What a plugin would keep: how much of something a player has, held with the registry it is found through. */
class Faith extends DataObject {
  static readonly transient = ['_id', '_keys', '_faithRegistry'];

  private _amount: number;
  private _faithRegistry: FaithRegistry;
  private _player: Player;

  constructor(player: Player, amount: number, registry: FaithRegistry) {
    super();

    this._amount = amount;
    this._faithRegistry = registry;
    this._player = player;

    this.addKey('amount', 'player');
  }

  amount(): number {
    return this._amount;
  }

  player(): Player {
    return this._player;
  }

  registry(): FaithRegistry {
    return this._faithRegistry;
  }
}

class FaithRegistry extends EntityRegistry<Faith> {
  constructor() {
    super(Faith);
  }
}

/** The kinds a plugin registers as it is imported: classes, as `advances` holds them. */
class Kind extends DataObject {}
class Sun extends Kind {}
class Moon extends Kind {}

class KindRegistry extends ConstructorRegistry<Kind> {
  constructor() {
    super(Kind);
  }
}

const faith = defineExtension('test:faith', {
    create: () => new FaithRegistry(),
    disposition: 'state',
    collaborator: '_faithRegistry',
  }),
  kinds = defineExtension('test:kinds', {
    create: () => new KindRegistry(),
    disposition: 'classes',
  }),
  // Defined, and never asked of any game here that is saved.
  unused = defineExtension('test:unused', {
    create: () => new FaithRegistry(),
    disposition: 'state',
  }),
  // Named to sort before `test:faith`, and with no field any entity gets it back in.
  early = defineExtension('test:early', {
    create: () => new FaithRegistry(),
    disposition: 'state',
  }),
  broken = defineExtension('test:broken', {
    create: () =>
      ({
        entries: () => [Sun],
        register: () => {},
      } as unknown as FaithRegistry),
    disposition: 'state',
  }),
  // Has both methods, so a game makes it, but lists nothing a save could read.
  notAList = defineExtension('test:not-a-list', {
    create: () =>
      ({
        entries: () => new Map().entries(),
        register: () => {},
      } as unknown as FaithRegistry),
    disposition: 'state',
  });

const PLUGINS = { '@civ-clone/core-save-game': 'test' };

/** A game as a plugin's import leaves it, with a player holding some faith. */
const gameWithFaith = (): { game: Game; player: Player; held: Faith } => {
  const game = new Game();

  game.engine.registerPlugins(PLUGINS);
  game.extension(kinds).register(Sun, Moon);
  registerClasses(game);
  game.classes.register(Faith);

  const player = new Player(game.rules),
    held = new Faith(player, 7, game.extension(faith));

  // The player is in no registry here: it is saved because the faith refers to it.
  game.extension(faith).register(held);

  return { game, player, held };
};

/** A bare game with the same definitions: nothing played, and the extensions not yet asked for. */
const emptyGame = (): Game => {
  const game = new Game();

  game.engine.registerPlugins(PLUGINS);
  registerClasses(game);
  game.classes.register(Faith);

  return game;
};

describe('extensions', (): void => {
  it('should save an extension`s state under its name, with its entities', (): void => {
    const { game, held } = gameWithFaith(),
      file = save(game, { name: 'test', createdAt: 0 });

    expect(file.registries['test:faith']).to.eql([held.id()]);
    expect(file.entities.map(({ id }) => id)).to.include(held.id());
    expect(file.registries).to.not.have.property('test:kinds');
  });

  it('should restore it into a game made from the one saved, references and its own registry included', (): void => {
    const { game, player, held } = gameWithFaith(),
      file = save(game, { name: 'test', createdAt: 0 }),
      loaded = gameForLoad(game);

    hydrate(file, loaded);

    const [restored] = loaded.extension(faith).entries();

    expect(loaded.extension(faith)).to.not.equal(game.extension(faith));
    expect(loaded.extension(faith).entries()).to.have.lengthOf(1);
    expect(restored).to.be.instanceOf(Faith);
    expect(restored).to.not.equal(held);
    expect(restored.id()).to.equal(held.id());
    expect(restored.amount()).to.equal(7);
    expect(restored.player()).to.be.instanceOf(Player);
    expect(restored.player()).to.not.equal(player);
    expect(restored.player().id()).to.equal(player.id());
    expect(restored.registry()).to.equal(loaded.extension(faith));
  });

  it('should restore it into a game made from slots alone', (): void => {
    const { game, held } = gameWithFaith(),
      file = save(game, { name: 'test', createdAt: 0 }),
      loaded = gameForLoad({
        classes: game.classes,
        engine: game.engine,
        rules: game.rules,
      });

    hydrate(file, loaded);

    expect(
      loaded
        .extension(faith)
        .entries()
        .map((entry) => entry.id())
    ).to.eql([held.id()]);
  });

  it('should write the same file again after a load', (): void => {
    const { game } = gameWithFaith(),
      loaded = gameForLoad(game),
      first = save(game, { name: 'test', createdAt: 0 });

    hydrate(first, loaded);

    expect(
      JSON.stringify(save(loaded, { name: 'test', createdAt: 0 }))
    ).to.equal(JSON.stringify(first));
  });

  it('should write nothing for an extension that is only defined, or made and empty', (): void => {
    const game = emptyGame(),
      before = save(game, { name: 'test', createdAt: 0 });

    expect(
      game.madeExtensions().map(([extension]) => extension)
    ).to.not.include(unused);
    expect(Object.keys(before.registries).filter((name) => name.includes(':')))
      .to.be.empty;

    game.extension(faith);
    game.extension(unused);

    expect(JSON.stringify(save(game, { name: 'test', createdAt: 0 }))).to.equal(
      JSON.stringify(before)
    );
  });

  it('should load a file without an extension`s state with none, and its registry there to use', (): void => {
    const game = emptyGame(),
      file = save(game, { name: 'test', createdAt: 0 }),
      loaded = gameForLoad(game);

    hydrate(file, loaded);

    expect(loaded.extension(faith).entries()).to.be.empty;
  });

  it('should refuse state for an extension nothing here defines, before anything is changed', (): void => {
    const { game } = gameWithFaith(),
      file = save(game, { name: 'test', createdAt: 0 }),
      loaded = gameForLoad(game);

    file.meta.turn = 40;
    file.registries['gone:state'] = file.registries['test:faith'];

    expect(() => hydrate(file, loaded))
      .to.throw(SaveError, "'gone:state', an extension nothing loaded here")
      .and.not.to.be.instanceOf(TypeError);
    expect(loaded.turn.value()).to.equal(0);
    expect(loaded.madeExtensions().map(([extension]) => extension)).to.eql([
      kinds,
    ]);
  });

  it('should refuse membership for an extension that holds classes', (): void => {
    const { game } = gameWithFaith(),
      file = save(game, { name: 'test', createdAt: 0 });

    file.registries['test:kinds'] = file.registries['test:faith'];

    expect(() => hydrate(file, gameForLoad(game))).to.throw(
      SaveError,
      "'test:kinds', which holds classes in this engine"
    );
  });

  it('should refuse to save a state extension that holds a class, or is no registry', (): void => {
    const withClass = emptyGame(),
      withMap = emptyGame();

    withClass.extension(broken);
    withMap.extension(notAList);

    expect(() => save(withClass)).to.throw(
      SaveError,
      "'test:broken' holds state but has a class in it"
    );
    expect(() => save(withMap)).to.throw(
      SaveError,
      "'test:not-a-list' holds state but is not a registry"
    );
  });

  it('should write extensions by name, however the game came to make them, and restore one no entity holds', (): void => {
    const { game, player, held } = gameWithFaith(),
      other = new Faith(player, 3, game.extension(faith));

    // Made after `test:faith`, and written before it.
    game.extension(early).register(other);

    const file = save(game, { name: 'test', createdAt: 0 }),
      names = Object.keys(file.registries).filter((name) => name.includes(':')),
      loaded = gameForLoad(game);

    expect(names).to.eql(['test:early', 'test:faith']);

    hydrate(file, loaded);

    expect(
      loaded
        .extension(early)
        .entries()
        .map((entry) => entry.id())
    ).to.eql([other.id()]);
    expect(
      loaded
        .extension(faith)
        .entries()
        .map((entry) => entry.id())
    ).to.eql([held.id()]);
    expect(
      JSON.stringify(save(loaded, { name: 'test', createdAt: 0 }))
    ).to.equal(JSON.stringify(file));
  });

  it('should give an entity its extension`s registry though the file has no state for it', (): void => {
    const { game, held } = gameWithFaith();

    // Held by a pending effect alone: saved through the reference, with the extension's own registry empty.
    game.extension(faith).unregister(held);
    game.pendingEffects.register(
      new PendingEffect('test:owed', held, { endTurn: '41' })
    );

    const file = save(game, { name: 'test', createdAt: 0 }),
      loaded = gameForLoad(game);

    expect(file.registries).to.not.have.property('test:faith');

    hydrate(file, loaded);

    const restored = loaded.pendingEffects.entries()[0].target() as Faith;

    expect(restored.registry()).to.equal(loaded.extension(faith));
    expect(loaded.extension(faith).entries()).to.be.empty;
  });

  it('should take what is not `instanceof Game` for a game, by what it can do', (): void => {
    const { game } = gameWithFaith(),
      // The same game, with no `Game` behind it. (One from another copy of core-game would be read as a game too, and
      //  its extensions then refused by `new Game`, as that copy defined them.)
      foreign = Object.create(null, {
        ...Object.getOwnPropertyDescriptors(game),
        madeExtensions: { value: () => game.madeExtensions() },
      }) as Game;

    expect(gameForLoad(foreign).extension(kinds)).to.equal(
      game.extension(kinds)
    );
  });

  it('should load into a game that has made its extensions already, as a plugin`s set-up does', (): void => {
    const { game, held } = gameWithFaith(),
      file = save(game, { name: 'test', createdAt: 0 }),
      loaded = gameForLoad(game),
      // Made, and empty, before the file is read.
      registry = loaded.extension(faith);

    hydrate(file, loaded);

    expect(loaded.extension(faith)).to.equal(registry);
    expect(registry.entries().map((entry) => entry.id())).to.eql([held.id()]);
    expect(registry.entries()[0].registry()).to.equal(registry);
    expect(loaded.extension(kinds).entries()).to.eql([Sun, Moon]);
  });

  it('should refuse a `classes` extension that holds something that is not a class', (): void => {
    const wrong = defineExtension('test:instances', {
        create: () => ({ entries: (): unknown[] => [new Sun()] }),
        disposition: 'classes',
      }),
      game = new Game();

    game.extension(wrong);

    expect(() => registerClasses(game)).to.throw(
      TypeError,
      "'test:instances' holds classes, and its `entries()` lists something that is not one"
    );
  });

  it('should register the classes a `classes` extension holds', (): void => {
    const { game } = gameWithFaith();

    expect(game.classes.get('Sun')).to.equal(Sun);
    expect(game.classes.get('Moon')).to.equal(Moon);
  });

  it('should carry `classes` extensions into a game made to load into, and no state', (): void => {
    const { game } = gameWithFaith(),
      loaded = gameForLoad(game);

    expect(loaded.extension(kinds)).to.equal(game.extension(kinds));
    expect(loaded.madeExtensions().map(([extension]) => extension)).to.eql([
      kinds,
    ]);
    expect(loaded.rules).to.equal(game.rules);
    expect(loaded.classes).to.equal(game.classes);
    expect(loaded.players).to.not.equal(game.players);
  });
});
