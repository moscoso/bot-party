import { expect, it } from 'vitest';
import { selectLocalStory, verifyLocalStory } from './studio-local-selection';

const repeat = {team:'blue' as const, word:'K', clues:['a','b','c'], references:[2,4,6]};
const short = {...repeat, clues:['a','b'], references:[2,4]};
const delayed = {...short,hit:8,actualClue:'d',newTargets:['L']};
it('preserves abstentions and favors a delayed payoff over a longer retry', () => {
    expect(selectLocalStory({ranked:[short]})).toBeUndefined();
    expect(selectLocalStory({ranked:[repeat]})).toEqual({...repeat,hit:-1});
    expect(selectLocalStory({ranked:[repeat,short],delayed:[delayed]})).toEqual(delayed);
});
it('rejects a missing payoff or a stale performance', () => {
    const film = {source:'game',story:delayed,scenes:[2,4,8].map(seq => ({seq}))};
    verifyLocalStory(delayed,film,'game');
    expect(() => verifyLocalStory(delayed,film,'other')).toThrow();
    expect(() => verifyLocalStory(delayed,{...film,scenes:film.scenes.slice(0,2)},'game')).toThrow();
    expect(() => verifyLocalStory(delayed,{...film,story:{...delayed,team:'red'}},'game')).toThrow();
});
