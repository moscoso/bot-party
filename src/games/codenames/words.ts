import { ConfigError } from "../../engine";

/**
 * Bot Party's own Codenames word pool (not the official card list): concrete,
 * many-meaning words that make for good clues and good traps.
 */
export const STANDARD_WORDS: readonly string[] = `
anchor angel apple arrow atlas axe badge balloon bamboo band bank bark bat battery beach beam bean bear bed bee bell belt
bench berry bill bishop blade blanket block bloom board boat bolt bomb bond boot bottle bow bowl box brain branch brick
bridge brush bubble bucket bug bull button cabin cake camel camera camp candle cannon canyon cap capital card carpet castle
cat cave cell chain chair chalk channel charge check cheese chest chick chip circle circus claw clay cliff clock cloud club
coach coat code coin comet compass concert cone copper coral cord corn cotton court crab crane crown crystal cup current
curtain cycle dance dart deck desert diamond dice dinosaur disk doctor dog doll dolphin door dragon drill drum duck dust
eagle earth echo egg engine envelope eye fair falcon fan feather fence field file film fire fish flag flame flute fly fog
foot forest fork fountain fox frame frog frost galaxy game garden gas ghost giant glass glove goat gold grain grape grass
guard guitar hammer hand harbor harp hat hawk heart helmet hero hive hole honey hook horn horse hose hotel ice iron island
ivory jacket jam jar jet jewel joker judge jungle key kick king kite knife knight knot lab ladder lake lamp laser lead leaf
lemon letter lever library light lily line lion lock log magnet mail map marble mask match maze medal mercury milk mine
mint mirror mole money moon moss motor mount mouse mud nail needle nest net night note novel nurse oak ocean octopus oil
olive opera orange orbit organ owl paint palm pan paper parachute park party pass pearl pen pepper piano pig pilot pin
pipe pirate pit pitch plane planet plate plot pocket point poison pole pool port post pound press prince prism pump
pupil puzzle queen rabbit race radio rail rain ram ranch ray record reef ring river robot rock rocket roll root rope rose
round ruler saddle sail salt sand satellite saw scale school scroll seal season shadow shark shell ship shoe shot sink
skate skull sled slip snake snow soap sock soldier spark spell spider spine spirit spoon spot spring spy square stable
staff stage stamp star station steam stick stock storm straw stream string sub sugar suit sun swan sword table tablet tail
tank tap tape target tea teeth temple tent thread throne thunder ticket tide tiger timber tooth torch tower track train
trap tree triangle trip trophy truck trumpet trunk tube tunnel turtle umbrella unicorn vacuum valley van vault violin
volcano wagon wake wall watch water wave web whale whip whistle wind window wing wire witch wolf wool worm yard yarn zebra
`.trim().split(/\s+/).map(w => w.toUpperCase());

/** Parse a custom list ("word, word" or one per line) into unique single words */
export function parseCustomWords(text: string): string[] {
    const words = [...new Set(text.split(/[,\n]/).map(w => w.trim().toUpperCase()).filter(Boolean))];
    const bad = words.find(w => !/^[A-Z][A-Z'-]*$/.test(w));
    if (bad) throw new ConfigError(`"${bad}" isn't a single word`);
    if (words.length < 25) throw new ConfigError(`Custom word list needs at least 25 different words (has ${words.length})`);
    return words;
}
