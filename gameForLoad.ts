import { DISPOSITIONS } from './registries';
import { Game, GameSlots } from '@civ-clone/core-game/Game';

/**
 * A `Game` ready to be loaded into: the definitions a fresh boot already has,
 * and nothing else.
 *
 * This is the shape a host needs and it is easy to get wrong in both
 * directions. Adopting *every* slot — `new Game({ ...defaultSlots })` — shares
 * the running game's `cities` and `units`, so hydration registers the loaded
 * entities *alongside* whatever was already there. Adopting *none* gives a game
 * with no rules, no advances and no terrain classes, so nothing can be
 * constructed and `hydrate` fails on the first unknown type.
 *
 * The disposition table already draws the line, so this needs no registry
 * imports of its own: every slot that is not runtime state is carried over, and
 * `Game`'s constructor makes a fresh one of everything else.
 *
 * `rng` is carried over but its stream is not: `hydrate` calls
 * `restore(seed, calls)` from the save, which resumes rather than restarts —
 * the difference decides whether the next combat after a load matches an
 * uninterrupted run.
 *
 * Given a `Game` in place of its slots, the extensions it has made
 * (`defineExtension`) follow the same line: those that hold `classes` are
 * carried over, and the new game makes its own of those that hold `state` when
 * it is first asked. Given slots alone, there are no extensions to carry: the
 * new game's `classes` extensions start empty beside a full `game.classes`. So
 * pass the game wherever a plugin may have registered classes with one.
 */
export const gameForLoad = (from: Partial<GameSlots> | Game): Game => {
  // By what it can do, and not `instanceof`: a game from a second installed copy of core-game, read as slots, would
  //  lose its extensions without a word. Read as a game, any it has made are refused by `new Game`, which says why.
  const game =
      typeof (from as Game).madeExtensions === 'function'
        ? (from as Game)
        : null,
    adopted: Partial<GameSlots> =
      game !== null
        ? (Object.fromEntries(
            (Object.keys(DISPOSITIONS) as (keyof GameSlots)[]).map((slot) => [
              slot,
              game[slot],
            ])
          ) as Partial<GameSlots>)
        : from;

  return new Game(
    Object.fromEntries(
      Object.entries(adopted).filter(
        ([slot]) => DISPOSITIONS[slot as keyof GameSlots] !== 'state'
      )
    ) as Partial<GameSlots>,
    {
      extensions:
        game !== null
          ? game
              .madeExtensions()
              .filter(([extension]) => extension.disposition === 'classes')
          : [],
    }
  );
};

export default gameForLoad;
