// Mapa událostí hry -> zvuk (jen dokumentace + kontrola testem; řadič v hra.js volá zvuky přímo).
// Hodnoty: 'ticho' = záměrně beze zvuku (jen vizuál nebo ho vydá jiná událost); jinak seznam zvuků:
//   j:<id> = jingle z hudba.js (kryje hudbu), s:<metoda> = syntetický zvuk v zvuk.js, f:<soubor> = mp3 v public/zvuk.
export const MAPA = {
  start: ['j:uroven'], lobby: ['ticho'], uroven: ['s:stranka'], znovu: ['f:darek'],
  pal: ['f:prak_vystrel', 'f:svist', 's:snehWhoosh', 's:vlockaStopa', 's:uhliPal'],
  vybuch: ['f:dopad_snih', 'f:vybuch_snih', 's:snehPouf', 's:uhliDopad', 's:cinkot', 'f:bomba_vybuch'],
  jiskraSkrz: ['s:vlockaSkrz'],
  prasatkoJe: ['j:kouzlo', 's:prasatkoOink'], prasatkoSkok: ['s:prasatkoBoing'], prasatkoPryc: ['s:prasatkoPryc'], prasatko: ['j:prasatko'],
  eskalace: ['j:eskalace', 'j:smrt'], bourka: ['f:vitr', 's:vanice'],
  hit: ['f:cepice', 's:dvojPop', 's:zasyp', 'j:prohra'], zasypan: ['ticho'],
  jezisek: ['f:rolnicka', 'j:jezisek'], trefa: ['f:darek', 'f:zvonek', 'j:darek', 's:cinkot'],
  konec: ['f:jasot', 'j:vitezstvi', 'j:finale', 'j:rozhodnuti'],
  dar: ['f:darek', 'j:darek'], darpryc: ['ticho'], dopadDaru: ['ticho'], sber: ['s:join'], smajl: ['s:smajl'],
  tah: ['s:natahu'], kolo: ['f:vitr'], vitr: ['f:vitr'], sanky: ['s:sanky'], jede: ['ticho'], rimsa: ['ticho'], shoz: ['ticho'],
  uhli: ['f:cepice'], kradez: ['f:cepice'], ledOchrana: ['f:led_prask'], ledPlocha: ['ticho'], koulePad: ['ticho'],
  rozmrz: ['f:led_tristi'], zmrazen: ['f:zmrznuti'], rozpad: ['s:klobouk'], blokdmg: ['f:led_prask'], blokrozbit: ['f:led_tristi', 's:prask'],
  blokzasah: ['ticho'], blokzasyp: ['ticho'], blokpad: ['s:buch'], preskoceno: ['ticho'], boti: ['ticho'], odesel: ['ticho']
};
export const BANNER_POP = 's:pop'; // každý banner v hra.js (banner()) tiše cvakne
