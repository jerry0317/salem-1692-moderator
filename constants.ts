import { GameState, GamePhase } from './types';

export const INITIAL_GAME_STATE: GameState = {
  roomId: '',
  phase: GamePhase.LOBBY,
  players: [],
  logs: [],
  nightKillTargetId: null,
  constableGuardId: null,
  turnCounter: 0,
  witchVotes: [],
  pendingAccusation: null,
  conspiracySelections: [],
  nightConfirmations: [],
  fakeVotes: {},
  nightDamageSelection: null,
};

// Historical notes shown as "From the record" during the night steps. Every phone shows the same
// one for a given step (App picks it from public state). Keep them accurate; hedge legends.
export const SALEM_FACTS = [
  // The trials themselves
  "Twenty people were executed in the Salem witch trials, all in 1692: nineteen hanged and one pressed to death.",
  "Tituba, an enslaved woman in the minister’s household, was among the first three accused, with Sarah Good and Sarah Osborne.",
  "Giles Corey was pressed to death with heavy stones for refusing to enter a plea. His last words were reportedly “More weight.”",
  "The youngest accused in Salem was Dorothy Good, only four years old.",
  "Spectral evidence – testimony that the accused’s spirit appeared to the witness – was used in the trials.",
  "Governor William Phips dissolved the special court in October 1692 amid growing criticism. Tradition says his own wife had been named.",
  "Over 200 people were accused of witchcraft during the Salem panic.",
  "Many of the accused confessed to save their lives. Those who held to their innocence were the ones hanged.",
  "The accusers were mostly young women and girls who said the witches’ spectres tormented them.",
  "In 1711, the colony passed a bill restoring the good names of many of the accused and paying compensation.",
  "Bridget Bishop was the first person executed in the Salem witch trials, on June 10, 1692.",
  "Two dogs were reportedly killed during the panic, suspected of witchcraft or of being bewitched.",
  "The term “witch hunt” now refers to any persecution built on false accusations.",
  "Cotton Mather, a prominent minister, warned against relying on spectral evidence, yet defended the trials in print.",
  "Salem Village (now Danvers) and Salem Town were rival communities with long-standing disputes.",

  // Key figures
  "Samuel Parris, the village minister, had two of the first afflicted girls living in his household.",
  "Ann Putnam Jr., one of the main accusers, later publicly apologized for her role in the trials.",
  "Rebecca Nurse was a 71-year-old grandmother known for her piety – her execution shocked many.",
  "John Proctor’s story inspired Arthur Miller’s play The Crucible.",
  "Sarah Good gave birth in jail before her hanging. From the gallows she is said to have cursed the minister Nicholas Noyes.",
  "Tituba’s confession described the Devil, spectral animals and riding through the air on a pole.",
  "Judge Samuel Sewall later publicly confessed his guilt and kept a yearly day of fasting in repentance.",
  "Martha Corey’s scepticism about the trials led to her own accusation and execution.",
  "George Burroughs, a former minister, recited the Lord’s Prayer without fault before his execution – something a witch supposedly could not do.",

  // Trial details
  "The “touch test” was used: if an afflicted person calmed when touched by the accused, it was taken as proof of guilt.",
  "Witch’s marks – unusual birthmarks or moles – were considered evidence of a pact with the Devil.",
  "The Court of Oyer and Terminer was created specifically to hear the witchcraft cases.",
  "Nineteen people were hanged – not burned at the stake, as the trials are often pictured.",
  "No accused witch in Salem was burned – burning was a European punishment, not an English one.",
  "Families had to pay for their relatives’ imprisonment, and some were ruined by the costs.",
  "Prisoners were charged for their own food and even for the chains that held them.",

  // Social context
  "Salem Village quarrelled for years over its ministers, which left the community unsettled.",
  "Historians have noted that many accused women stood to inherit property, unusual for the time.",
  "Boundary disputes between Salem Village and Salem Town fed the underlying tensions.",
  "A recent smallpox outbreak and the ongoing war on the northern frontier created fear and uncertainty.",
  "Puritan belief held that the Devil actively recruited witches to destroy God’s kingdom in New England.",
  "Confession was a way to avoid the gallows – a perverse incentive to lie.",
  "Some historians believe ergot poisoning from contaminated rye may have caused the girls’ fits.",
  "The winter of 1691–1692 was particularly harsh, adding to the community’s stress.",

  // Aftermath
  "In 1957, Massachusetts passed a resolution clearing some of those condemned in 1692.",
  "The last of the condemned to be cleared, Elizabeth Johnson Jr., was exonerated only in 2022 – 330 years later.",
  "Descendants of the accused still gather in Salem for memorial events.",
  "The Salem Witch Trials Memorial was dedicated in 1992, 300 years after the trials.",
  "Arthur Miller’s The Crucible, first staged in 1953, was an allegory for McCarthyism.",
  "Salem now embraces its witch trial history as a major tourist attraction.",
  "The Nurse Homestead, where Rebecca Nurse lived, still stands and is open to visitors.",

  // Belief and lore
  "In English folklore, a witch’s familiar often took the shape of a small animal such as a cat or a toad.",
  "The word “warlock” was rarely used in Salem – men accused were simply called witches.",
  "Witch bottles filled with pins and urine were buried as counter-magic against curses.",
  "The “swimming test” – throwing the accused into water – was not used in Salem.",
  "Familiars were believed to be demons in animal form that served witches.",
  "The Devil’s book was said to hold the signatures of all who had pledged their souls.",
  "Some accused claimed to have attended witches’ meetings in spectral form while their bodies slept.",
  "In European lore, witches were said to anoint their broomsticks with a flying ointment.",
  "Witch trials were already declining in Europe by the time Salem’s began.",

  // Colonial life
  "Puritans believed in predestination – that God had already chosen who would be saved.",
  "The average colonial house had only one or two rooms shared by the entire family.",
  "Candles were expensive – most colonists went to bed soon after dark.",
  "A constable’s primary duty was keeping the peace and making arrests.",
  "Town meetings were the centre of colonial self-government and dispute resolution.",
  "The pillory and stocks were common punishments for minor offences in colonial times.",
  "Colonial courts relied heavily on confessions and witness testimony.",
  "Many colonists could read but not write – signing with a mark was common.",
  "The meetinghouse served as both church and town hall in Puritan communities.",
  "Sunday in Puritan New England meant services that could fill most of the day.",
];

// Public record lines for a death. Plain, in-world, sentence case, no exclamation marks.
// {name} is replaced with the player's name. Game Over reads Player.deathCause, not these lines.
export const NIGHT_KILL_MESSAGES = [
  "{name} was found dead at first light.",
  "{name} did not wake. The witches came for them in the night.",
  "At dawn the town learns that {name} is dead.",
  "{name} was taken in the night.",
];

export const WITCH_FOUND_MESSAGES = [
  "{name} is found to be a witch and is taken to the gallows.",
  "The court finds {name} a witch, and the sentence is carried out.",
  "A Witch card lies face up before {name}. The court condemns them.",
];

export const ALL_CARDS_REVEALED_MESSAGES = [
  "{name} has no face-down card left. Proven innocent too late, they are gone.",
  "Every card of {name}’s is face up. They die innocent.",
  "{name}’s last card is turned. They die with a clean name.",
];

// Pick a random dramatic message
export const getRandomMessage = (messages: string[], name: string): string => {
  // Cosmetic only (which wording), never a secret: Math.random is fine here.
  const template = messages[Math.floor(Math.random() * messages.length)];
  return template.split('{name}').join(name);
};
