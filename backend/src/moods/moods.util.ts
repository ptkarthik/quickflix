import { wikiToText } from '../extras/critics.util';

/**
 * Weekday moods: "Monday blues", "Friday fright"… Each mood = a kind of film (genres) + the words reviewers use for it.
 * A title joins a mood only when its ratings agree AND several different reviewers described it with those words —
 * nothing is guessed from the genre alone, and no AI is involved.
 */
export interface Mood {
  id: string;
  /** 0 = Sunday … 6 = Saturday */
  day: number;
  emoji: string;
  /** small line on top of the cover */
  kicker: string;
  /** {n} = number of titles */
  heading: string;
  sub: string;
  kind: 'movie' | 'tv';
  genre: RegExp;
  notGenre?: RegExp;
  /** word families: the word shown on the post → how reviewers write it */
  tone: Array<[string, RegExp]>;
  /** at least one reviewer must use one of these words (the mood's own idea, not just a nearby compliment)… */
  must?: string[];
  /** how many reviewers must use them (default 1) */
  mustBy?: number;
  /** …unless the film is of this kind anyway */
  mustUnless?: RegExp;
  yearTo?: number;
  maxSeasons?: number;
  minSeasons?: number;
  /** how the reason starts: "6 reviewers found it haunting" (default) or "6 reviewers praised the villain" */
  say?: string;
}

const t = (label: string, re: string): [string, RegExp] => [label, new RegExp(`\\b(?:${re})\\b`, 'gi')];
const FUNNY = [t('hilarious', 'hilarious(?:ly)?|hilarity|laugh[- ]out[- ]loud|uproarious(?:ly)?'), t('funny', 'funny|funniest|very amusing|comic gem|laughs|laugh riot'), t('witty', 'witty|wit')];
const WARM = [t('heart-warming', 'heart[- ]?warming|warm[- ]?hearted|warmth|big[- ]hearted'), t('uplifting', 'uplifting|feel[- ]?good|joyous|joyful|life[- ]affirming'), t('charming', 'charming|charm|delightful|delight|sweet')];
const PERFORM = '(?:powerful|brilliant|superb|outstanding|excellent|terrific|remarkable|extraordinary|magnificent|stunning|great|strong|wonderful|compelling|mesmeri[sz]ing|riveting|impressive|exceptional|nuanced|towering|phenomenal|fine|incredible|amazing|solid|convincing|best|captivating|heartfelt|stellar|standout|award[- ]worthy|career[- ]best|tour[- ]de[- ]force)[\\w ,’\'-]{0,25} (?:performances?|acting|portrayals?|turns?)|(?:performances?|acting) (?:is|are|was|were) (?:\\w+ )?(?:powerful|brilliant|superb|outstanding|excellent|terrific|remarkable|great|strong|wonderful|impressive|exceptional|phenomenal|incredible|amazing|solid|top[- ]notch|perfect)|well[- ]acted|superbly acted|beautifully acted';
const LEAD = '(?:steals? the (?:show|film|scene)|shines?|carries the (?:film|movie|series|show)|perfectly cast|at (?:his|her|their) best|commanding|magnetic|charismatic|charisma|screen presence)';

/** Films: every weekday. Used where the pool is large (World, Trending, On this day). */
export const MOODS: Mood[] = [
  // Monday — tired, first day back
  { id: 'monday-blues', day: 1, emoji: '😌', kicker: 'Monday mood', heading: 'Monday Blues? Watch These', sub: 'feel-good films to fix your day', kind: 'movie', genre: /comedy|drama|family|romance|animation|music/i, notGenre: /horror|thriller|crime|war|action/i, tone: WARM },
  { id: 'monday-tired', day: 1, emoji: '😂', kicker: 'Tired after work?', heading: '{n} Comedies That Really Make You Laugh', sub: 'switch off and laugh', kind: 'movie', genre: /comedy/i, notGenre: /horror|war|thriller/i, tone: FUNNY },
  { id: 'monday-family', day: 1, emoji: '👨‍👩‍👧', kicker: 'Monday with family', heading: '{n} Films the Whole Family Will Love', sub: 'good for every age', kind: 'movie', genre: /family/i, notGenre: /horror/i, tone: [...WARM, t('magical', 'magical|enchanting|wonder|wondrous'), t('moving', 'moving|touching|emotional')] },
  // Tuesday — get going
  { id: 'tuesday-push', day: 2, emoji: '💪', kicker: 'Tuesday motivation', heading: 'Need a Push? Watch These', sub: 'true grit, big inspiration', kind: 'movie', genre: /drama|history|music|sport|documentary/i, notGenre: /horror/i, tone: [t('inspiring', 'inspiring|inspirational|inspires|inspired performance'), t('rousing', 'rousing|stirring|triumphant|triumph|crowd[- ]pleas(?:er|ing)'), t('uplifting', 'uplifting|life[- ]affirming|empowering')] },
  { id: 'tuesday-edge', day: 2, emoji: '😱', kicker: 'Tuesday tension', heading: '{n} Edge-of-Your-Seat Thrillers', sub: 'you won’t touch your phone', kind: 'movie', genre: /thriller/i, tone: [t('gripping', 'gripping|riveting|gripped'), t('tense', 'tense|tension|nail[- ]biting|nerve[- ](?:wracking|racking|shredding)|white[- ]knuckle'), t('suspenseful', 'suspense|suspenseful|edge[- ]of[- ](?:the|your)[- ]seat')] },
  { id: 'tuesday-clever', day: 2, emoji: '🧩', kicker: 'Can you solve it?', heading: '{n} Clever Mysteries With Great Twists', sub: 'trust nobody', kind: 'movie', genre: /mystery|crime/i, notGenre: /horror|animation|family|action/i, must: ['clever', 'twisty'], tone: [t('clever', 'clever|cleverly|ingenious|intricate|intricately'), t('twisty', 'twists?|twisty|surprises|unpredictable'), t('smart', 'smart|intelligent|sharp')] },
  // Wednesday — escape the middle of the week
  { id: 'wednesday-fantasy', day: 3, emoji: '🪄', kicker: 'Midweek escape', heading: '{n} Wonderful Fantasy Movies', sub: 'leave this world for two hours', kind: 'movie', genre: /fantasy/i, notGenre: /horror/i, tone: [t('magical', 'magic(?:al)?|enchanting|enchantment|spellbinding|wondrous|sense of wonder|wonderful'), t('imaginative', 'imaginative|imagination|inventive|visionary'), t('beautiful', 'beautiful(?:ly)?|gorgeous|breathtaking|stunning')] },
  { id: 'wednesday-mind', day: 3, emoji: '🌀', kicker: 'Midweek brain workout', heading: '{n} Mind-Bending Movies', sub: 'you’ll want to watch twice', kind: 'movie', genre: /science fiction|mystery|thriller|fantasy/i, notGenre: /family/i, must: ['mind-bending'], mustBy: 2, tone: [t('mind-bending', 'mind[- ]?(?:bending|blowing|boggling|bender)|cerebral|labyrinthine|dizzying|surreal|puzzles?|puzzling|brain[- ]?teas(?:er|ing)|dream[- ]?like|disorient(?:ing|ating)|non[- ]?linear'), t('thought-provoking', 'thought[- ]provoking|intelligent|philosophical|complex|complexity'), t('inventive', 'inventive|ingenious|audacious|originality|visionary')] },
  { id: 'wednesday-adventure', day: 3, emoji: '🗺️', kicker: 'Midweek adventure', heading: '{n} Great Adventures to Get Lost In', sub: 'no leave needed', kind: 'movie', genre: /adventure/i, notGenre: /horror/i, must: ['thrilling', 'spectacular'], tone: [t('thrilling', 'thrilling|exhilarating|exciting|rousing'), t('spectacular', 'spectacular|spectacle|breathtaking|epic|stunning'), t('fun', 'great fun|fun|entertaining|delight(?:ful)?')] },
  // Thursday — throwback & thoughtful
  { id: 'thursday-classic', day: 4, emoji: '🎞️', kicker: 'Throwback Thursday', heading: '{n} Timeless Classics Still Worth It', sub: 'old is gold', kind: 'movie', genre: /./, yearTo: 1996, tone: [t('a masterpiece', 'masterpiece|masterwork|greatest films?|one of the (?:best|greatest)'), t('a classic', 'classic|timeless|landmark|influential'), t('brilliant', 'brilliant(?:ly)?|superb(?:ly)?|perfect(?:ly)?')] },
  { id: 'thursday-stay', day: 4, emoji: '💭', kicker: 'Thursday thoughts', heading: '{n} Films That Stay With You', sub: 'you’ll think about them for days', kind: 'movie', genre: /drama/i, notGenre: /horror|comedy/i, tone: [t('powerful', 'powerful(?:ly)?|devastating(?:ly)?|shattering'), t('unforgettable', 'unforgettable|haunting(?:ly)?|lingers?|indelible'), t('profound', 'profound(?:ly)?|thought[- ]provoking|humane|humanity')] },
  { id: 'thursday-slowburn', day: 4, emoji: '🕯️', kicker: 'Lights off tonight', heading: '{n} Atmospheric Slow Burns', sub: 'patience pays off', kind: 'movie', genre: /thriller|mystery|horror|crime/i, tone: [t('atmospheric', 'atmospheric|atmosphere|moody|brooding'), t('slow-burning', 'slow[- ]burn(?:ing)?|simmering|deliberate(?:ly)? pac(?:ed|ing)'), t('unsettling', 'unsettling|unnerving|eerie|dread|ominous')] },
  // Friday — the weekend starts
  { id: 'friday-fright', day: 5, emoji: '👻', kicker: 'Friday fright night', heading: 'The {n} Most Haunting Thrillers', sub: 'don’t watch alone', kind: 'movie', genre: /horror|thriller|mystery/i, notGenre: /action|science fiction|comedy|animation|adventure/i, must: ['haunting'], mustUnless: /horror/i, tone: [t('haunting', 'haunting(?:ly)?|haunted me|haunts'), t('terrifying', 'terrifying(?:ly)?|scary|scariest|frightening|scares|terror'), t('chilling', 'chilling(?:ly)?|creepy|disturbing(?:ly)?|eerie|unsettling|unnerving')] },
  { id: 'friday-adrenaline', day: 5, emoji: '💥', kicker: 'Weekend starts now', heading: '{n} Pure Adrenaline Action Movies', sub: 'turn the volume up', kind: 'movie', genre: /action/i, tone: [t('thrilling', 'thrilling|exhilarating|electrifying|adrenaline'), t('relentless', 'relentless(?:ly)?|breakneck|non[- ]?stop|kinetic|propulsive'), t('spectacular', 'spectacular(?:ly)?|spectacle|stunning|action sequences|stunts|choreograph(?:y|ed)')] },
  { id: 'friday-crime', day: 5, emoji: '🔫', kicker: 'Friday night crime', heading: '{n} Gritty Crime Stories', sub: 'no heroes here', kind: 'movie', genre: /crime/i, notGenre: /comedy|animation/i, tone: [t('gritty', 'gritty|grit|raw|brutal(?:ly)?|visceral'), t('gripping', 'gripping|riveting|compelling|taut'), t('dark', 'dark|darkly|bleak|grim')] },
  // Saturday — company
  { id: 'saturday-date', day: 6, emoji: '💞', kicker: 'Saturday date night', heading: '{n} Romantic Movies for Date Night', sub: 'one blanket, two people', kind: 'movie', genre: /romance/i, notGenre: /horror|war/i, tone: [t('romantic', 'romantic|love story|romance'), t('full of chemistry', 'chemistry'), t('charming', 'charming|charm|tender(?:ness)?|sweet|delightful')] },
  { id: 'saturday-epic', day: 6, emoji: '🏔️', kicker: 'Big Saturday night', heading: '{n} Epic Movies for a Big Night', sub: 'biggest screen you have', kind: 'movie', genre: /history|war|adventure|action|science fiction/i, notGenre: /comedy/i, tone: [t('epic', 'epic|sweeping|grand(?:eur)?|monumental'), t('spectacular', 'spectacular(?:ly)?|spectacle|awe[- ]inspiring|majestic'), t('breathtaking', 'breathtaking(?:ly)?|stunning(?:ly)?|immersive')] },
  { id: 'saturday-animation', day: 6, emoji: '🎨', kicker: 'Saturday movie night', heading: '{n} Animated Films Adults Love Too', sub: 'not just for kids', kind: 'movie', genre: /animation/i, tone: [t('beautiful', 'beautiful(?:ly)?|gorgeous|stunning|breathtaking'), t('moving', 'moving|touching|poignant|emotional|heartfelt'), t('imaginative', 'imaginative|imagination|inventive|magical|charming')] },
  // Sunday — slow down
  { id: 'sunday-cry', day: 0, emoji: '🥹', kicker: 'Sunday feelings', heading: 'Need a Good Cry? Watch These', sub: 'keep tissues ready', kind: 'movie', genre: /drama|romance/i, notGenre: /horror|action/i, tone: [t('heartbreaking', 'heart[- ]?(?:breaking|rending|wrenching)|tear[- ]?jerker|tears|devastating'), t('moving', 'moving|touching|affecting|poignant|poignancy'), t('emotional', 'emotional(?:ly)?|tender(?:ness)?|bittersweet')] },
  { id: 'sunday-beautiful', day: 0, emoji: '🌅', kicker: 'Slow Sunday', heading: '{n} Beautiful Films for a Quiet Sunday', sub: 'slow down and look', kind: 'movie', genre: /drama|romance|animation|fantasy/i, notGenre: /horror|thriller|action|crime/i, tone: [t('beautiful', 'beautiful(?:ly)?|gorgeous|visually (?:stunning|striking)|exquisite(?:ly)?'), t('poetic', 'poetic|lyrical|dreamlike|meditative|graceful'), t('gentle', 'gentle|quiet(?:ly)?|tender(?:ness)?|delicate')] },
  { id: 'sunday-true', day: 0, emoji: '🎥', kicker: 'True story Sunday', heading: '{n} Documentaries That Open Your Eyes', sub: 'real life, better than fiction', kind: 'movie', genre: /documentary/i, tone: [t('fascinating', 'fascinating|eye[- ]opening|illuminating|insightful|informative'), t('gripping', 'gripping|riveting|compelling|engrossing'), t('powerful', 'powerful|moving|stunning|devastating|important')] },
  { id: 'sunday-binge', day: 0, emoji: '📺', kicker: 'Sunday binge', heading: '{n} Series You Can Finish This Sunday', sub: 'one season each', kind: 'tv', genre: /./, maxSeasons: 1, tone: [t('gripping', 'gripping|riveting|compelling|addictive|tense'), t('powerful', 'powerful|devastating|moving|emotional|harrowing'), t('brilliant', 'brilliant(?:ly)?|superb|masterpiece|outstanding|excellent')] },
];

// ───────────────────────── words that several moods share ─────────────────────────
const GRIP = [t('gripping', 'gripping|riveting|gripped|compelling'), t('tense', 'tense|tension|nail[- ]biting|nerve[- ](?:wracking|racking|shredding)|suspense|suspenseful|taut'), t('addictive', 'addictive|binge[- ]?(?:worthy|able)|hooked|page[- ]turner|edge[- ]of[- ](?:the|your)[- ]seat')];
const MOVING = [t('moving', 'moving|touching|affecting|poignant|poignancy|heartfelt'), t('heartbreaking', 'heart[- ]?(?:breaking|rending|wrenching)|tears|devastating(?:ly)?'), t('emotional', 'emotional(?:ly)?|tender(?:ness)?|bittersweet')];
const PRAISE = [t('brilliant', 'brilliant(?:ly)?|superb(?:ly)?|outstanding|exceptional'), t('one of the best', 'one of the (?:best|finest|greatest)|best (?:films?|series|shows?|movies?) (?:of|in)|masterpiece|must[- ]watch'), t('excellent', 'excellent|terrific|remarkable|impressive')];
const DARK = [t('dark', 'dark|darkly|bleak|grim'), t('gritty', 'gritty|grit|raw|brutal(?:ly)?|visceral'), t('chilling', 'chilling(?:ly)?|creepy|disturbing(?:ly)?|eerie|unsettling|unnerving|scary|terrifying')];
const ACTION = [t('thrilling', 'thrilling|exhilarating|electrifying|adrenaline|exciting'), t('action-packed', 'action[- ]packed|relentless(?:ly)?|breakneck|non[- ]?stop|fast[- ]paced|propulsive|stunts|choreograph(?:y|ed)'), t('spectacular', 'spectacular(?:ly)?|spectacle|stunning|breathtaking|epic')];
const WORLDS = [t('imaginative', 'imaginative|imagination|inventive|visionary|world[- ]building|ambitious'), t('spectacular', 'spectacular(?:ly)?|spectacle|stunning|gorgeous|breathtaking|epic|visually (?:striking|impressive)'), t('magical', 'magic(?:al)?|enchanting|wondrous|sense of wonder|immersive')];
const MIND = MOODS.find(m => m.id === 'wednesday-mind')!.tone;
const CLEVER = MOODS.find(m => m.id === 'tuesday-clever')!.tone;
const CLASSIC = MOODS.find(m => m.id === 'thursday-classic')!.tone;
const STAY = MOODS.find(m => m.id === 'thursday-stay')!.tone;
const SLOW = MOODS.find(m => m.id === 'thursday-slowburn')!.tone;
/** programmes that aren't stories */
const NOT_STORY = /reality|talk|news|soap|documentary/i;
const NOT_STORY_KIDS = /reality|talk|news|soap|documentary|kids/i;

/** Series, for every section that has both. TMDB has no "thriller", "horror" or "romance" for series, so there the reviewers' own word is a must. */
export const SERIES_MOODS: Mood[] = [
  { id: 'tv-monday-laugh', day: 1, emoji: '😂', kicker: 'Tired after work?', heading: '{n} Easy Comedy Series for After Work', sub: 'one episode, one smile', kind: 'tv', genre: /comedy/i, notGenre: /reality|talk|news|crime|documentary/i, must: ['hilarious', 'funny'], tone: FUNNY },
  { id: 'tv-monday-warm', day: 1, emoji: '😌', kicker: 'Monday mood', heading: 'Monday Blues? Start One of These', sub: 'feel-good series to fix your day', kind: 'tv', genre: /comedy|drama|family|animation/i, notGenre: /reality|talk|news|soap|crime|war|mystery|action/i, tone: WARM },
  { id: 'tv-monday-family', day: 1, emoji: '👨‍👩‍👧', kicker: 'Monday with family', heading: '{n} Series to Watch With the Family', sub: 'one sofa, everybody', kind: 'tv', genre: /family|kids/i, notGenre: /reality|talk|news|crime/i, tone: [...WARM, t('fun', 'great fun|fun|entertaining|funny'), t('moving', 'moving|touching|emotional')] },
  { id: 'tv-tuesday-grip', day: 2, emoji: '😱', kicker: 'Tuesday tension', heading: '{n} Thriller Series You Can’t Pause', sub: 'just one more episode', kind: 'tv', genre: /mystery|crime/i, notGenre: /comedy|animation|kids|reality|talk|news|documentary/i, tone: GRIP },
  { id: 'tv-tuesday-clever', day: 2, emoji: '🧩', kicker: 'Can you solve it?', heading: '{n} Clever Mystery Series With Great Twists', sub: 'trust nobody', kind: 'tv', genre: /mystery|crime/i, notGenre: NOT_STORY_KIDS, must: ['clever', 'twisty'], tone: CLEVER },
  { id: 'tv-tuesday-true', day: 2, emoji: '🎥', kicker: 'True story Tuesday', heading: '{n} Documentary Series That Open Your Eyes', sub: 'real life, better than fiction', kind: 'tv', genre: /documentary/i, tone: [t('fascinating', 'fascinating|eye[- ]opening|illuminating|insightful|informative'), t('gripping', 'gripping|riveting|compelling|engrossing'), t('powerful', 'powerful|moving|stunning|breathtaking|spectacular')] },
  { id: 'tv-wednesday-worlds', day: 3, emoji: '🪄', kicker: 'Midweek escape', heading: '{n} Fantasy & Sci-Fi Series to Get Lost In', sub: 'leave this world for a while', kind: 'tv', genre: /sci-fi|fantasy/i, notGenre: NOT_STORY_KIDS, tone: WORLDS },
  { id: 'tv-wednesday-mind', day: 3, emoji: '🌀', kicker: 'Midweek brain workout', heading: '{n} Mind-Bending Series', sub: 'watch closely', kind: 'tv', genre: /sci-fi|mystery|drama/i, notGenre: NOT_STORY_KIDS, must: ['mind-bending'], mustBy: 2, tone: MIND },
  { id: 'tv-wednesday-adventure', day: 3, emoji: '🗺️', kicker: 'Midweek adventure', heading: '{n} Great Adventure Series', sub: 'no leave needed', kind: 'tv', genre: /adventure|western/i, notGenre: NOT_STORY_KIDS, tone: [t('thrilling', 'thrilling|exhilarating|exciting|rousing'), t('epic', 'epic|spectacular|spectacle|breathtaking|sweeping'), t('fun', 'great fun|fun|entertaining|delight(?:ful)?')] },
  { id: 'tv-thursday-classic', day: 4, emoji: '🎞️', kicker: 'Throwback Thursday', heading: '{n} Classic Series Still Worth It', sub: 'old is gold', kind: 'tv', genre: /./, notGenre: /reality|talk|news|kids/i, yearTo: 2006, tone: [...CLASSIC.slice(1), t('one of the best', 'masterpiece|masterwork|one of the (?:best|greatest|finest)|greatest (?:television )?(?:series|shows?)')] },
  { id: 'tv-thursday-stay', day: 4, emoji: '💭', kicker: 'Thursday thoughts', heading: '{n} Series That Stay With You', sub: 'you’ll think about them for days', kind: 'tv', genre: /drama/i, notGenre: /reality|talk|news|soap|comedy|kids/i, tone: STAY },
  { id: 'tv-thursday-slowburn', day: 4, emoji: '🕯️', kicker: 'Lights off tonight', heading: '{n} Atmospheric Slow-Burn Series', sub: 'patience pays off', kind: 'tv', genre: /mystery|crime|sci-fi/i, notGenre: /reality|talk|news|comedy|documentary|kids/i, must: ['atmospheric', 'slow-burning'], tone: SLOW },
  { id: 'tv-friday-crime', day: 5, emoji: '🔫', kicker: 'Friday night crime', heading: '{n} Dark Crime Series for the Weekend', sub: 'no heroes here', kind: 'tv', genre: /crime/i, notGenre: /comedy|animation|reality|talk|news|documentary/i, tone: [t('gritty', 'gritty|grit|raw|brutal(?:ly)?|visceral'), t('gripping', 'gripping|riveting|compelling|taut'), t('dark', 'dark|darkly|bleak|grim')] },
  { id: 'tv-friday-fright', day: 5, emoji: '👻', kicker: 'Friday fright night', heading: '{n} Series That Will Haunt You', sub: 'don’t watch alone', kind: 'tv', genre: /mystery|sci-fi|drama/i, notGenre: /comedy|animation|reality|talk|news|documentary|kids/i, must: ['terrifying'], mustBy: 2, tone: [t('terrifying', 'terrifying(?:ly)?|scary|scariest|frightening|scares|horror|creepy'), t('haunting', 'haunting(?:ly)?|haunts'), t('chilling', 'chilling(?:ly)?|disturbing(?:ly)?|eerie|unsettling|unnerving|dread')] },
  { id: 'tv-friday-action', day: 5, emoji: '💥', kicker: 'Weekend starts now', heading: '{n} Action Series to Start the Weekend', sub: 'turn the volume up', kind: 'tv', genre: /action/i, notGenre: NOT_STORY_KIDS, tone: ACTION },
  { id: 'tv-saturday-weekend', day: 6, emoji: '🍿', kicker: 'One weekend is enough', heading: '{n} Series to Finish This Weekend', sub: 'one season each', kind: 'tv', genre: /crime|mystery|action|sci-fi|war/i, notGenre: NOT_STORY_KIDS, maxSeasons: 1, tone: GRIP },
  { id: 'tv-saturday-date', day: 6, emoji: '💞', kicker: 'Saturday date night', heading: '{n} Love Stories to Watch Together', sub: 'one blanket, two people', kind: 'tv', genre: /drama|comedy|romance/i, notGenre: /reality|talk|news|crime|action|war|kids|documentary/i, must: ['romantic'], mustBy: 2, tone: [t('romantic', 'romantic|love story|love stories|romance'), t('full of chemistry', 'chemistry'), t('charming', 'charming|charm|tender(?:ness)?|sweet|delightful')] },
  { id: 'tv-saturday-animation', day: 6, emoji: '🎨', kicker: 'Saturday animation', heading: '{n} Animated Series Adults Love', sub: 'not just for kids', kind: 'tv', genre: /animation/i, notGenre: /kids/i, tone: [t('beautiful', 'beautiful(?:ly)?|gorgeous|stunning|breathtaking'), t('funny', 'funny|hilarious|witty|humou?r'), t('imaginative', 'imaginative|imagination|inventive|original(?:ity)?|creative|brilliant')] },
  { id: 'tv-sunday-cry', day: 0, emoji: '🥹', kicker: 'Sunday feelings', heading: '{n} Series That Will Move You', sub: 'keep tissues ready', kind: 'tv', genre: /drama/i, notGenre: /reality|talk|news|soap|action|kids/i, tone: MOVING },
  { id: 'tv-sunday-long', day: 0, emoji: '🛋️', kicker: 'Start something big', heading: '{n} Long Series to Live In', sub: 'at least four seasons each', kind: 'tv', genre: /drama|comedy|crime|sci-fi|action/i, notGenre: NOT_STORY_KIDS, minSeasons: 4, tone: PRAISE },
];

/** New on OTT: a small pool with few reviews yet, so fewer and wider moods, made for new titles (no "timeless classics"). */
export const OTT_MOODS: Mood[] = [
  { id: 'ott-monday-easy', day: 1, emoji: '😌', kicker: 'New on OTT · Monday', heading: '{n} Easy New Films for After Work', sub: 'switch off and smile', kind: 'movie', genre: /comedy|romance|family|animation|music/i, notGenre: /horror|war/i, tone: [...FUNNY, ...WARM] },
  { id: 'ott-tuesday-grip', day: 2, emoji: '😱', kicker: 'New on OTT · Tuesday', heading: '{n} New Thrillers You Can’t Pause', sub: 'keep your phone away', kind: 'movie', genre: /thriller|mystery|crime/i, tone: [...GRIP, t('twisty', 'twists?|twisty|clever|unpredictable')] },
  { id: 'ott-wednesday-worlds', day: 3, emoji: '🪄', kicker: 'New on OTT · Midweek', heading: '{n} New Films to Escape Into', sub: 'leave the week behind', kind: 'movie', genre: /fantasy|science fiction|adventure|animation/i, tone: WORLDS },
  { id: 'ott-thursday-praised', day: 4, emoji: '👏', kicker: 'New on OTT · Thursday', heading: '{n} New Films Worth All the Praise', sub: 'don’t miss these', kind: 'movie', genre: /./, tone: PRAISE },
  { id: 'ott-thursday-stay', day: 4, emoji: '💭', kicker: 'New on OTT · Thursday', heading: '{n} New Films That Stay With You', sub: 'you’ll think about them for days', kind: 'movie', genre: /drama/i, tone: STAY },
  { id: 'ott-friday-action', day: 5, emoji: '💥', kicker: 'New on OTT · Friday', heading: '{n} New Action Films for the Weekend', sub: 'turn the volume up', kind: 'movie', genre: /action/i, tone: ACTION },
  { id: 'ott-friday-dark', day: 5, emoji: '🌑', kicker: 'New on OTT · Friday', heading: '{n} New Dark Stories for Friday Night', sub: 'lights off', kind: 'movie', genre: /crime|thriller|horror|mystery/i, tone: DARK },
  { id: 'ott-saturday-love', day: 6, emoji: '💞', kicker: 'New on OTT · Saturday', heading: '{n} New Love Stories for Date Night', sub: 'one blanket, two people', kind: 'movie', genre: /romance/i, notGenre: /horror/i, tone: [t('romantic', 'romantic|love story|romance'), t('full of chemistry', 'chemistry'), t('charming', 'charming|charm|tender(?:ness)?|sweet|delightful|breezy')] },
  { id: 'ott-sunday-heart', day: 0, emoji: '🥹', kicker: 'New on OTT · Sunday', heading: '{n} New Films With a Lot of Heart', sub: 'keep tissues ready', kind: 'movie', genre: /drama|romance|family/i, notGenre: /horror/i, tone: MOVING },
  { id: 'ott-tv-monday', day: 1, emoji: '😂', kicker: 'Now on OTT · Monday', heading: '{n} Light Series for After Work', sub: 'one episode, one smile', kind: 'tv', genre: /comedy|family/i, notGenre: /talk|news|reality/i, tone: [...FUNNY, ...WARM] },
  { id: 'ott-tv-tuesday', day: 2, emoji: '😱', kicker: 'Now on OTT · Tuesday', heading: '{n} Series You Can’t Pause', sub: 'just one more episode', kind: 'tv', genre: /mystery|crime|action/i, notGenre: NOT_STORY_KIDS, tone: GRIP },
  { id: 'ott-tv-wednesday', day: 3, emoji: '🪄', kicker: 'Now on OTT · Midweek', heading: '{n} Other Worlds to Get Lost In', sub: 'fantasy and sci-fi', kind: 'tv', genre: /sci-fi|fantasy|animation/i, notGenre: NOT_STORY_KIDS, tone: WORLDS },
  { id: 'ott-tv-thursday', day: 4, emoji: '👏', kicker: 'Now on OTT · Thursday', heading: '{n} Series Worth All the Praise', sub: 'don’t miss these', kind: 'tv', genre: /./, notGenre: /talk|news/i, tone: PRAISE },
  { id: 'ott-tv-friday', day: 5, emoji: '🔫', kicker: 'Now on OTT · Friday', heading: '{n} Dark Series for the Weekend', sub: 'lights off', kind: 'tv', genre: /crime|mystery|sci-fi|drama/i, notGenre: NOT_STORY_KIDS, must: ['dark', 'gritty'], tone: DARK },
  { id: 'ott-tv-saturday', day: 6, emoji: '💥', kicker: 'Now on OTT · Saturday', heading: '{n} Big Series for Saturday Night', sub: 'turn the volume up', kind: 'tv', genre: /action|sci-fi|war|adventure/i, notGenre: NOT_STORY_KIDS, tone: ACTION },
  { id: 'ott-tv-sunday', day: 0, emoji: '🥹', kicker: 'Now on OTT · Sunday', heading: '{n} Series With a Lot of Heart', sub: 'a slow Sunday, well spent', kind: 'tv', genre: /drama|family/i, notGenre: /talk|news|reality|soap/i, tone: MOVING },
];

/** In cinemas: is it worth going out for? Films only. */
export const CINEMA_MOODS: Mood[] = [
  { id: 'cinema-monday-laugh', day: 1, emoji: '😂', kicker: 'In cinemas · Monday', heading: '{n} Films to Laugh at With a Full Hall', sub: 'comedy is better together', kind: 'movie', genre: /comedy/i, tone: [...FUNNY, t('fun', 'great fun|fun|entertaining|entertainer')] },
  { id: 'cinema-tuesday-edge', day: 2, emoji: '😱', kicker: 'In cinemas · Tuesday', heading: '{n} Films to Watch From the Edge of Your Seat', sub: 'phones off, lights off', kind: 'movie', genre: /thriller|mystery|crime|horror/i, tone: GRIP },
  { id: 'cinema-wednesday-screen', day: 3, emoji: '🎬', kicker: 'In cinemas · Midweek', heading: '{n} Films Made for the Big Screen', sub: 'your TV is too small', kind: 'movie', genre: /action|adventure|fantasy|science fiction|war|history|animation/i, tone: [t('spectacular', 'spectacular(?:ly)?|spectacle|grand(?:eur)?|epic|scale'), t('visually stunning', 'stunning|breathtaking|visually|visuals|gorgeous'), t('immersive', 'immersive|big[- ]screen|awe[- ]inspiring|majestic')] },
  { id: 'cinema-thursday-acting', day: 4, emoji: '🎭', kicker: 'In cinemas · Thursday', heading: '{n} Films With Acting Worth the Ticket', sub: 'go for the performances', kind: 'movie', genre: /./, say: 'praised', tone: [t('the performances', PERFORM), t('the lead', LEAD)] },
  { id: 'cinema-friday-action', day: 5, emoji: '💥', kicker: 'In cinemas · Friday', heading: '{n} Action Films for a Loud Friday', sub: 'whistles allowed', kind: 'movie', genre: /action/i, tone: ACTION },
  { id: 'cinema-saturday-praised', day: 6, emoji: '👏', kicker: 'In cinemas · Saturday', heading: '{n} Films That Are Worth It', sub: 'worth the ticket', kind: 'movie', genre: /./, tone: PRAISE },
  { id: 'cinema-sunday-family', day: 0, emoji: '👨‍👩‍👧', kicker: 'In cinemas · Sunday', heading: '{n} Films to Take the Family To', sub: 'one row, everybody', kind: 'movie', genre: /family|animation|comedy/i, notGenre: /horror|thriller|crime/i, tone: [...WARM, t('fun', 'great fun|fun|entertaining|entertainer')] },
  { id: 'cinema-sunday-heart', day: 0, emoji: '🥹', kicker: 'In cinemas · Sunday', heading: '{n} Films With a Lot of Heart', sub: 'keep tissues ready', kind: 'movie', genre: /drama|romance|family/i, notGenre: /horror/i, tone: MOVING },
];

const GOOD = '(?:excellent|strong|superb|terrific|stellar|great|impressive|brilliant|outstanding|fine|wonderful|memorable|unforgettable|compelling|perfect|fantastic|remarkable|amazing|good|best|lovely|delightful|winning|charming|exceptional)';
/** Characters: picked by what reviewers praise about the people in it, not by genre. The same seven ideas for films and for series. */
const CHARACTER_IDEAS: Array<Omit<Mood, 'kind' | 'genre' | 'heading'> & { film: string; series: string }> = [
  { id: 'monday-duo', day: 1, emoji: '🤝', kicker: 'Better together', film: '{n} Films With Duos You’ll Love', series: '{n} Series With Duos You’ll Love', sub: 'two people, one spark', say: 'praised', tone: [t('the chemistry', `(?:${GOOD}|real|natural|easy|sizzling|crackling|palpable|undeniable|electric) (?:[\\w-]+ )?(?:chemistry|camaraderie|rapport|banter)|(?:chemistry|camaraderie|rapport|banter) (?:between|of|with|among|is|makes|works)`), t('the friendship', `(?:${GOOD}|touching|moving|tender|warm|genuine|sweet|heart-?warming|unlikely) (?:friendships?|bromance|bond|partnership|double act|odd couple|pairing)`)] },
  { id: 'tuesday-hero', day: 2, emoji: '💪', kicker: 'Need a hero?', film: '{n} Films With Heroes to Root For', series: '{n} Series With Heroes to Root For', sub: 'they get up every time', say: 'praised', tone: [t('the hero', `(?:${GOOD}|likea?ble|charismatic|iconic|sympathetic|relatable|resourceful|unlikely|inspiring|fierce|badass) (?:female )?(?:hero(?:ine)?|protagonist|lead(?:ing (?:man|lady))?|lead character)|(?:root(?:ing)?|cheer(?:ing)?) for`), t('the strong lead', `strong (?:female|woman|women)[\\w ]{0,12}|strong[- ]willed|commanding (?:lead|presence)|courageous|indomitable`)] },
  { id: 'wednesday-mind', day: 3, emoji: '🧠', kicker: 'Inside their head', film: '{n} Films With Fascinating Minds', series: '{n} Series With Fascinating Minds', sub: 'you’ll want to understand them', say: 'praised', tone: [t('the character study', 'character[- ](?:study|studies|driven|development)|psychological(?:ly)? (?:complex|rich|portrait|depth|study|drama)'), t('the complex characters', '(?:complex|complicated|nuanced|layered|flawed|multi[- ]?(?:faceted|dimensional|layered)|three[- ]dimensional|well[- ](?:drawn|written|developed|rounded)|richly drawn|fascinating) (?:and [\\w-]+ )?(?:characters?|protagonists?|people|women|men|man|woman|portrait|portrayal)|characterizations?')] },
  { id: 'thursday-iconic', day: 4, emoji: '⭐', kicker: 'Never forgotten', film: '{n} Films With Iconic Characters', series: '{n} Series With Iconic Characters', sub: 'you know them by name', say: 'praised', tone: [t('the memorable characters', '(?:memorable|unforgettable|iconic|colou?rful|beloved|endearing|lovable|vivid|quirky|eccentric|great|wonderful) (?:and [\\w-]+ )?(?:characters?|roles?|creations?|figures?|supporting (?:characters|cast))'), t('the iconic roles', 'iconic|career[- ](?:best|defining)|role of (?:a|his|her) (?:lifetime|career)')] },
  { id: 'friday-villain', day: 5, emoji: '😈', kicker: 'Friday villains', film: '{n} Films With Villains You Can’t Forget', series: '{n} Series With Villains You Can’t Forget', sub: 'so bad, so good', say: 'praised', must: ['the villain'], tone: [t('the villain', `(?:${GOOD}|menacing|chilling|terrifying|scary|frightening|charismatic|iconic|sinister|formidable|scene[- ]stealing|fascinating|complex|deliciously \\w+) (?:and [\\w-]+ )?(?:screen |movie |film |central |main )?(?:villain(?:s|y)?|antagonists?|baddies?|bad guys?|psychopath|nemesis|monster)|(?:villain|antagonist|nemesis) (?:is|was|are) (?:\\w+ )?(?:${GOOD}|menacing|chilling|terrifying|scary|charismatic)|(?:best|greatest) (?:[\\w-]+ )?villains?`), t('the menace', 'menacing(?:ly)?|(?:real|quiet|genuine|palpable|pure) menace|sinister|chilling (?:performance|portrayal|turn)|terrifying (?:performance|portrayal|turn)')] },
  { id: 'saturday-team', day: 6, emoji: '🎉', kicker: 'The whole gang', film: '{n} Films With a Cast That Clicks', series: '{n} Series With a Cast That Clicks', sub: 'everybody gets a moment', say: 'praised', tone: [t('the ensemble', `(?:${GOOD}|all[- ]star|well[- ]chosen) (?:and [\\w-]+ )?(?:ensemble|supporting (?:cast|players|performances|roles|turns))(?: cast)?|(?:entire|whole) cast`), t('the cast', `(?:${GOOD}|talented|top[- ]notch|likea?ble) cast|cast (?:is|are) (?:\\w+ )?(?:${GOOD}|top[- ]notch)`)] },
  { id: 'sunday-acting', day: 0, emoji: '🎭', kicker: 'Sunday acting class', film: '{n} Films With Performances to Remember', series: '{n} Series With Performances to Remember', sub: 'watch their faces', say: 'praised', tone: [t('the performances', PERFORM), t('the lead', LEAD)] },
];
export const CHARACTER_MOODS: Mood[] = (['movie', 'tv'] as const).flatMap(kind => CHARACTER_IDEAS.map(({ film, series, ...x }) => ({ ...x, id: `${kind === 'tv' ? 'char-tv' : 'char'}-${x.id}`, kind, heading: kind === 'tv' ? series : film, genre: /./, notGenre: kind === 'tv' ? /talk|news|reality|documentary/i : /documentary/i })));

/** the moods a section shows */
export function moodsFor(section: string): Mood[] {
  if (section === 'ott') return OTT_MOODS;
  if (section === 'cinema') return CINEMA_MOODS;
  if (section === 'characters') return CHARACTER_MOODS;
  return [...MOODS, ...SERIES_MOODS];
}
export const ALL_MOODS: Mood[] = [...MOODS, ...SERIES_MOODS, ...OTT_MOODS, ...CINEMA_MOODS, ...CHARACTER_MOODS];

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// ───────────────────────── what reviewers wrote ─────────────────────────

/** one reviewer's words about a title ("who" = the outlet, or a numbered viewer review) */
export interface Voice { who: string; critic: boolean; text: string }

const OUTLET = /\b(times|post|guardian|variety|reporter|empire|herald|tribune|telegraph|independent|newspaper|news|observer|magazine|rolling stone|newsweek|express|hindu|chronicle|today|journal|globe|entertainment weekly|indiewire|ign|screen rant|collider|slant|sight (?:&|and) sound|new yorker|vulture|wire|quint|rediff|firstpost|scroll|film companion|village voice|total film|time out|time|slate|salon|vox|a\.?v\.? club|polygon|the verge|little white lies|rogerebert)\b/i;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** the article's "Critical response" / "Reception" section (with its sub-sections) as wikitext */
export function receptionSection(wikitext: string): string {
  const heads = [...wikitext.matchAll(/^(={2,5})\s*(.+?)\s*\1\s*$/gm)].map(m => ({ level: m[1].length, name: m[2], at: m.index, end: m.index + m[0].length }));
  const pick = heads.find(h => /^critical (response|reception|reviews?|reaction|analysis)|^critics/i.test(h.name)) || heads.find(h => /^(critical )?(reception|reviews?|response)\b/i.test(h.name));
  if (!pick) return '';
  const next = heads.find(h => h.at > pick.at && h.level <= pick.level);
  return wikitext.slice(pick.end, next ? next.at : undefined);
}

/** Each sentence of the section, filed under the outlet it quotes ("He added…" stays with the outlet before it). */
export function criticVoices(wikitext: string, title: string): Voice[] {
  const sec = receptionSection(wikitext);
  if (!sec) return [];
  const out = new Map<string, string[]>();
  const put = (who: string, s: string) => out.set(who, [...(out.get(who) || []), s]);
  const text = wikiToText(sec);
  const sentences = text.replace(/^=+.*=+$/gm, '\n').split(/\n+|(?<!\b[A-Z]\.)(?<!\b(?:Dr|Mr|Mrs|Ms|St|Jr|Sr)\.)(?<=[.!?]["”]?)\s+(?=[A-Z"“])/);
  let last: string | null = null;
  for (const raw of sentences) {
    const s = raw.trim();
    if (!s) { last = null; continue; }
    const plain = s.replace(/''/g, '').replace(/\s+/g, ' ');
    if (/consensus/i.test(s)) { put('Rotten Tomatoes consensus', plain); last = null; continue; }
    const named = [...s.matchAll(/''([^']{2,50})''/g)].map(m => m[1].trim()).filter(x => x.toLowerCase() !== title.toLowerCase());
    const byline = s.match(/[A-Z][\w.’'-]+,? (?:of|from|for|writing (?:for|in)|in|at) (?:the )?''([^']{2,50})''/)?.[1]?.trim();
    const outlet = named.find(x => OUTLET.test(x)) || (byline && byline.toLowerCase() !== title.toLowerCase() ? byline : null) || s.match(/\b(Roger Ebert|IGN|IndieWire|RogerEbert\.com|BBC|NPR|CNN|Rediff(?:\.com)?|Sify|Firstpost|Film Companion|Bollywood Hungama)\b/)?.[1] || null;
    if (outlet) { last = outlet; put(outlet, plain); } else if (last && /^(he|she|they|the (?:reviewer|critic)|however|but|also|further)\b/i.test(s)) put(last, plain);
    else last = null;
  }
  return [...out].map(([who, xs]) => ({ who, critic: true, text: xs.join(' ').slice(0, 900) }));
}

const NEGATED = /\b(?:not|never|isn['’]t|wasn['’]t|doesn['’]t|aren['’]t|hardly|barely|lacks?|lacking|lacked|without|fails?|failed|failing|less|least|neither|nor|no|devoid|rather than|supposed(?:ly)?|trying to be|tries to be|attempts? at)\s+(?:[\w’'-]+\s+){0,3}$/i;

/** the mood's words one reviewer used — skipping "not funny", "lacks charm" and words that are in the film's own title */
export function toneIn(text: string, mood: Pick<Mood, 'tone'>, title: string): string[] {
  const body = title.length > 2 ? text.replace(new RegExp(esc(title), 'gi'), '—') : text;
  return mood.tone.filter(([, re]) => [...body.matchAll(re)].some(m => !NEGATED.test(body.slice(Math.max(0, m.index - 60), m.index)))).map(([label]) => label);
}

/** the outlet's name for the small print — not aggregators, summaries or film titles that look like one */
function creditName(v: Voice): string | null {
  const n = v.who.replace(/[\s,;:.]+$/, '').trim();
  return v.critic && n.length > 2 && !/consensus|strikes back|greatest films|^48 hrs|^(msn|yahoo|aol|dailymotion|youtube|imdb)\b/i.test(n) ? n : null;
}

export interface Agreement { reviewers: number; critics: string[]; words: string[] }
/** how many different reviewers describe the title in this mood's words */
export function agreementOf(voices: Voice[], mood: Pick<Mood, 'tone' | 'must' | 'mustBy' | 'mustUnless'>, title: string, genres = ''): Agreement {
  const words = new Map<string, number>();
  const critics: string[] = [];
  let reviewers = 0;
  for (const v of voices) {
    const hit = toneIn(v.text, mood, title);
    if (!hit.length) continue;
    reviewers++;
    const name = creditName(v);
    if (name && !critics.includes(name)) critics.push(name);
    hit.forEach(w => words.set(w, (words.get(w) || 0) + 1));
  }
  if (mood.must && !(mood.mustUnless && mood.mustUnless.test(genres)) && !mood.must.some(w => (words.get(w) || 0) >= (mood.mustBy || 1))) return { reviewers: 0, critics: [], words: [] };
  return { reviewers, critics, words: [...words].filter(([, n]) => n >= 2 || reviewers < 3).sort((a, b) => b[1] - a[1]).map(([w]) => w) };
}

// ───────────────────────── ratings that agree ─────────────────────────

export interface Scores { imdbRating: number | null; imdbVotes: number | null; tmdbRating: number | null; tmdbVotes: number | null; rtCritics: number | null; metascore: number | null }
export const INDIAN = new Set(['ta', 'te', 'ml', 'kn', 'hi', 'mr', 'bn', 'pa', 'gu', 'or', 'as', 'ur']);

/**
 * How people took a title, from its IMDb rating (null = too few votes to say). Series are rated higher than films in general
 * (half of the known ones have 7.8 or more), and Indian titles have their own fans voting.
 */
export function levelOf(kind: string, language: string | null, imdb: number | null, votes: number | null): 'loved' | 'liked' | 'mixed' | null {
  const indian = INDIAN.has(language || '');
  if (imdb == null || (votes || 0) < (indian ? 1000 : 10000)) return null;
  const loved = kind === 'tv' ? 8 : indian ? 7.8 : 7.6; const liked = kind === 'tv' ? 7.4 : 6.8;
  return imdb >= loved ? 'loved' : imdb >= liked ? 'liked' : 'mixed';
}
/** good enough to recommend in a list by the app: a series people love (not just "fine"), a film people clearly like */
/** `agreed`: several reviewers praise it too, so the audience's number may be a little lower */
export function peopleLove(t: { kind: string; language: string | null; imdb: number | null }, agreed = false): boolean {
  if (t.imdb == null) return false;
  return t.imdb >= (t.kind === 'tv' ? (agreed ? 7.7 : 8) : agreed ? 7 : 7.2);
}

/** Every rating we hold is good, from at least two independent sources (a missing one doesn't count either way). */
export function ratingsAgree(s: Scores, indian: boolean): boolean {
  const checks: boolean[] = [];
  if (s.imdbRating != null && (s.imdbVotes || 0) >= (indian ? 2000 : 15000)) checks.push(s.imdbRating >= 7);
  if (s.tmdbRating != null && (s.tmdbVotes || 0) >= (indian ? 15 : 150)) checks.push(s.tmdbRating >= 6.6);
  if (s.rtCritics != null) checks.push(s.rtCritics >= 70);
  if (s.metascore != null) checks.push(s.metascore >= 58);
  return checks.length >= 2 && checks.every(Boolean);
}

export const fitsKind = (m: Mood, w: { kind: string; genres: string | null; year: number | null; seasons?: number | null }) =>
  w.kind === m.kind && m.genre.test(w.genres || '') && !(m.notGenre && m.notGenre.test(w.genres || '')) && !(m.yearTo && (w.year || 9999) > m.yearTo) && !(m.maxSeasons && (w.seasons || 99) > m.maxSeasons) && !(m.minSeasons && (w.seasons || 0) < m.minSeasons);

// ───────────────────────── the words on the post ─────────────────────────

/** "6 reviewers found it haunting or chilling" — the reason on the slide, no names; counts only those two words */
export function whyLine(voices: Voice[], mood: Pick<Mood, 'tone' | 'say'>, a: Agreement, title: string): string {
  const w = a.words.slice(0, 2);
  const n = voices.filter(v => toneIn(v.text, mood, title).some(x => w.includes(x))).length;
  // two is enough to agree, but the number itself only impresses from three
  return w.length && n >= 2 ? `${n >= 3 ? `${n} reviewers` : 'Reviewers'} ${mood.say || 'found it'} ${w.join(' or ')}` : '';
}

/** the story in one or two sentences, never cut in the middle of a word */
export function shortStory(overview: string | null, max = 170): string {
  const o = (overview || '').replace(/\s+/g, ' ').trim();
  if (o.length <= max) return o;
  let s = '';
  for (const x of o.split(/(?<!\b(?:Dr|Mr|Mrs|Ms|St|Jr|Sr|Lt|Sgt|Capt|Col|Gen|Prof|No|vs|[A-Z])\.)(?<=[.!?])\s+/)) { if ((s ? s.length + 1 : 0) + x.length > max) break; s = s ? `${s} ${x}` : x; }
  return s.length >= 40 ? s : `${o.slice(0, max - 1).replace(/[\s,;:–—-]+\S*$/, '')}…`;
}

/** stable shuffle: the same week always gives the same list, a new week a new one */
export function weekMix(id: string, week: string): number {
  let h = 2166136261;
  for (const c of `${week}|${id}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h / 4294967296;
}
