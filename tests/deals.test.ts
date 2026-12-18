import Accept from '@civ-clone/core-diplomacy/Proposal/Accept';
import Civilization from '@civ-clone/core-civilization/Civilization';
import Deal from '@civ-clone/core-deal/Deal';
import Game from '@civ-clone/core-game/Game';
import Lapsed from '@civ-clone/core-diplomacy/Proposal/Lapsed';
import Negotiation from '@civ-clone/core-diplomacy/Negotiation';
import OpenTerm from '@civ-clone/core-deal/OpenTerm';
import Player from '@civ-clone/core-player/Player';
import ProposeDeal from '@civ-clone/core-diplomacy/Negotiation/ProposeDeal';
import { SaveGame } from '../SaveGame';
import Term from '@civ-clone/core-deal/Term';
import { expect } from 'chai';
import { hydrate } from '../hydrate';
import { registerClasses } from '../registerClasses';
import { save } from '../save';

class Greek extends Civilization {}
class English extends Civilization {}

// What the real kinds hold between them: an amount, a class and a third player.
class FavourTerm extends Term {
  private _against: Player | null;
  private _amount: number;
  private _kind: typeof Civilization;

  constructor(from: Player, to: Player, against: Player | null = null) {
    super(from, to);

    this._against = against;
    this._amount = 50;
    this._kind = Greek;
  }

  holds(): [Player | null, number, typeof Civilization] {
    return [this._against, this._amount, this._kind];
  }
}

const newGame = (): Game => {
  const game = new Game();

  registerClasses(game);
  game.classes.register(FavourTerm, Greek, English);
  game.engine.registerPlugins({ '@civ-clone/core-save-game': 'test' });

  return game;
};

// A meeting between two players, in which `say` says something, saved and loaded through JSON.
const meeting = (
  say: (
    by: Player,
    other: Player,
    negotiation: Negotiation,
    game: Game
  ) => void,
  change: (file: SaveGame) => void = () => {}
): Negotiation => {
  const game = newGame(),
    [by, other] = [new Player(game.rules), new Player(game.rules)],
    negotiation = new Negotiation(by, other, game.rules, game.turn);

  // Loading claims each player's civilization.
  by.setCivilization(new Greek());
  other.setCivilization(new English());
  game.players.register(by, other);
  say(by, other, negotiation, game);
  game.interactions.register(negotiation);

  const file = JSON.parse(JSON.stringify(save(game))) as SaveGame,
    loaded = newGame();

  change(file);
  hydrate(file, loaded);

  return loaded.interactions.entries()[0] as Negotiation;
};

describe('deals', (): void => {
  it('come back as they were put and as they were settled', (): void => {
    const loaded = meeting((by, other, negotiation, game) => {
        const proposal = new ProposeDeal(
          new Deal(
            by,
            other,
            new FavourTerm(by, other, other),
            new OpenTerm(other, by, [FavourTerm], by, true)
          ),
          by,
          negotiation,
          { manner: 'demand' },
          game.rules
        );

        (proposal as any)._settled = new Deal(
          by,
          other,
          new FavourTerm(by, other)
        );

        negotiation.proceed(proposal);
        negotiation.proceed(
          new ProposeDeal(
            null,
            by,
            negotiation,
            { about: proposal },
            game.rules
          )
        );
        negotiation.proceed(
          new Accept(
            other,
            proposal,
            game.rules,
            new Deal(by, other, new FavourTerm(other, by))
          )
        );
        negotiation.proceed(new Lapsed(other, proposal, game.rules));
      }),
      [proposal, price, accept, lapsed] = loaded.interactions() as [
        ProposeDeal,
        ProposeDeal,
        Accept,
        Lapsed
      ],
      [by, other] = loaded.players(),
      [favour, open] = proposal.deal()!.terms() as [FavourTerm, OpenTerm];

    expect(proposal).instanceof(ProposeDeal);
    expect(proposal.manner()).equal('demand');
    expect(proposal.deal()!.by() === by).true;
    expect(proposal.deal()!.other() === other).true;

    expect(favour).instanceof(FavourTerm);
    expect(favour.from() === by && favour.to() === other).true;

    const [against, amount, kind] = favour.holds();

    expect(against === other).true;
    expect(amount).equal(50);
    expect(kind).equal(Greek);

    expect(open).instanceof(OpenTerm);
    expect(open.from() === other && open.filledBy() === by).true;
    expect(open.kinds()).eql([FavourTerm]);
    expect(open.optional()).true;

    expect(proposal.settled()!.terms()).length(1);
    expect(price.about() === proposal).true;
    expect(price.deal()).null;
    expect(accept.proposal() === proposal).true;
    expect(accept.deal()!.terms()[0].from() === other).true;
    expect(lapsed).instanceof(Lapsed);
  });

  it('are missing from a proposal saved before there were any, which still loads', (): void => {
    const [proposal] = meeting(
      (by, other, negotiation, game) =>
        negotiation.proceed(
          new ProposeDeal(null, by, negotiation, {}, game.rules)
        ),
      // As an `OfferPeace` was saved, before it was a deal.
      (file) =>
        file.entities
          .filter((entity) => entity.type === 'ProposeDeal')
          .forEach((entity) =>
            ['_about', '_deal', '_manner', '_settled'].forEach(
              (field) => delete entity.state[field]
            )
          )
    ).interactions() as [ProposeDeal];

    expect(proposal).instanceof(ProposeDeal);
    expect(proposal.deal()).null;
    expect(proposal.settled()).null;
    expect(proposal.about()).null;
    expect(proposal.manner()).equal('offer');
  });
});
