import type { ShadowingSentence } from './shadowingBank';
import { countShadowingLanguageUnits } from './shadowingLanguages';

/**
 * Offline IELTS Speaking Shadowing starter bank (English only): five sets of
 * twenty sentences. Each set follows the same layout as an AI-generated set:
 * three Part 1 questions (answer + reason), one Part 2 cue card (answer, reason,
 * three details, reflection) and two Part 3 questions (answer, reason, example,
 * reflection). Every sentence is an original practice sentence of 18-30 words,
 * written in one consistent first-person voice per question; none is an official
 * IELTS question or answer.
 */
type AnswerFunction = 'A' | 'R' | 'E' | 'W';
interface StarterQuestion { part: 1 | 2 | 3; seedId: string; topic: string; question: string }
interface StarterRow { q: number; fn: AnswerFunction; text: string; chunk: string; focus: string }
interface StarterSet { questions: readonly StarterQuestion[]; rows: readonly StarterRow[] }

const IELTS_SHADOWING_STARTER_DATA: readonly StarterSet[] = [
  {
    questions: [
      { part: 1, seedId: "p1-home-1", topic: "Home", question: "What do you like most about the place where you live?" },
      { part: 1, seedId: "p1-food-3", topic: "Food", question: "Would you rather cook at home or eat out?" },
      { part: 1, seedId: "p1-technology-3", topic: "Technology", question: "Do you think you rely on digital devices too much?" },
      { part: 2, seedId: "p2-person-helped", topic: "Helpful person", question: "Describe someone who helped you learn a useful skill." },
      { part: 3, seedId: "p3-education-1", topic: "Education", question: "How should schools balance practical abilities with academic knowledge?" },
      { part: 3, seedId: "p3-education-2", topic: "Education", question: "Why do some people continue learning long after formal education ends?" },
    ],
    rows: [
      { q: 0, fn: 'A', text: "What I like most about my neighbourhood is the strong sense of community, because people here genuinely look out for one another and greet each other in the street.", chunk: "strong sense of community", focus: "chunking and pausing" },
      { q: 0, fn: 'R', text: "Living near a small riverside park means I can clear my head after work without travelling anywhere, which has made a real difference to my daily stress levels.", chunk: "clear my head after work", focus: "content-word stress" },
      { q: 1, fn: 'A', text: "On balance I would rather cook at home, although I still enjoy eating out when friends visit or when there is something special to celebrate.", chunk: "cook at home", focus: "contrast intonation" },
      { q: 1, fn: 'R', text: "Cooking myself lets me control the ingredients and the portions, and it feels far more relaxing than rushing through a crowded restaurant on a weekday evening.", chunk: "control the ingredients", focus: "weak forms" },
      { q: 2, fn: 'A', text: "Honestly, yes, I probably do, since my phone is now my alarm clock, my map, my wallet and my main way of keeping in touch.", chunk: "main way of keeping in touch", focus: "list intonation" },
      { q: 2, fn: 'R', text: "The problem is that I have grown so used to instant answers that I sometimes reach for my phone before I have even tried to remember something.", chunk: "grown so used to instant answers", focus: "chunking and pausing" },
      { q: 3, fn: 'A', text: "The person I would like to describe is my uncle Karim, who patiently taught me how to repair bicycles when I was about fifteen years old.", chunk: "taught me how to repair bicycles", focus: "content-word stress" },
      { q: 3, fn: 'R', text: "I had never been good with tools before that summer, so his calm, step-by-step way of explaining things gave me a confidence I had really lacked.", chunk: "step-by-step way of explaining things", focus: "linking" },
      { q: 3, fn: 'E', text: "We started in his garage with a rusty old frame, and over several weekends I learned to adjust the brakes, replace the chain and true a wobbly wheel.", chunk: "true a wobbly wheel", focus: "list intonation" },
      { q: 3, fn: 'E', text: "He would always make me try each step on my own first, and only then would he step in to show me a quicker, cleaner method.", chunk: "step in to show me", focus: "collocation stress" },
      { q: 3, fn: 'E', text: "The proudest moment came when I fixed a neighbour's puncture in under ten minutes while he stood back and simply watched with a quiet smile.", chunk: "fixed a neighbour's puncture", focus: "chunking and pausing" },
      { q: 3, fn: 'W', text: "Looking back, I realise the skill itself mattered less than the patience he showed, which is something I try to copy whenever I teach a friend something new.", chunk: "the patience he showed", focus: "content-word stress" },
      { q: 4, fn: 'A', text: "In my view, schools should treat the two as equal partners, because students need theory to understand the world and practical skills to actually function in it.", chunk: "treat the two as equal partners", focus: "linking" },
      { q: 4, fn: 'R', text: "Academic subjects build analytical thinking, while practical lessons such as cooking, coding or first aid teach responsibility and teamwork, so removing either would leave young people noticeably less prepared.", chunk: "build analytical thinking", focus: "weak forms" },
      { q: 4, fn: 'E', text: "If a school ran a project where pupils budgeted and organised a real event, they would have to apply their maths and writing in a realistic setting.", chunk: "budgeted and organised a real event", focus: "collocation stress" },
      { q: 4, fn: 'W', text: "Of course, timetables are limited, so some compromise is inevitable, but I would argue that a slightly shorter exam syllabus is a fair price to pay.", chunk: "some compromise is inevitable", focus: "contrast intonation" },
      { q: 5, fn: 'A', text: "I suspect many adults keep learning because they are naturally curious, and because careers and technology change so quickly that standing still can feel risky.", chunk: "they are naturally curious", focus: "content-word stress" },
      { q: 5, fn: 'R', text: "Learning also gives people a sense of progress that routine jobs rarely provide, which can be surprisingly motivating, particularly for those who feel they have stopped growing.", chunk: "sense of progress", focus: "linking" },
      { q: 5, fn: 'E', text: "A colleague of mine started evening Spanish classes at fifty, and she says the weekly challenge has made her feel sharper and more adventurous than ever.", chunk: "evening Spanish classes", focus: "weak forms" },
      { q: 5, fn: 'W', text: "That said, not everyone has the time or money for further study, so employers and libraries could be doing far more to make learning accessible.", chunk: "make learning accessible", focus: "list intonation" },
    ]
  },
  {
    questions: [
      { part: 1, seedId: "p1-weekends-1", topic: "Weekends", question: "How do you normally spend your weekends?" },
      { part: 1, seedId: "p1-music-1", topic: "Music", question: "What sort of music do you usually listen to?" },
      { part: 1, seedId: "p1-transport-3", topic: "Public transport", question: "Would you use public transport more if it were cheaper?" },
      { part: 2, seedId: "p2-place-relax", topic: "Peaceful place", question: "Describe a place where you can relax away from daily noise." },
      { part: 3, seedId: "p3-workspace-1", topic: "Public spaces", question: "Why do shared public spaces matter in neighbourhoods?" },
      { part: 3, seedId: "p3-cities-3", topic: "Cities", question: "Should city governments give more space to pedestrians than cars?" },
    ],
    rows: [
      { q: 0, fn: 'A', text: "I usually split my weekends between catching up on household chores on Saturday morning and spending the rest of the time outdoors with friends or family.", chunk: "catching up on household chores", focus: "chunking and pausing" },
      { q: 0, fn: 'R', text: "Weekends are the only time I can really slow down, so I try to plan something active, like hiking or cycling, to balance my desk-based week.", chunk: "really slow down", focus: "content-word stress" },
      { q: 1, fn: 'A', text: "These days I mostly listen to indie folk and instrumental piano, partly because the calm melodies help me concentrate while I am studying or commuting.", chunk: "indie folk and instrumental piano", focus: "linking" },
      { q: 1, fn: 'R', text: "I used to prefer loud pop when I was a teenager, but my taste has gradually shifted towards quieter tracks that leave space for my own thoughts.", chunk: "leave space for my own thoughts", focus: "contrast intonation" },
      { q: 2, fn: 'A', text: "Yes, definitely, I would take the bus far more often if fares dropped, because at the moment a monthly pass costs almost as much as petrol.", chunk: "if fares dropped", focus: "collocation stress" },
      { q: 2, fn: 'R', text: "Cheaper tickets would also make me feel less guilty about leaving the car at home, since public transport is clearly better for congestion and the environment.", chunk: "leaving the car at home", focus: "chunking and pausing" },
      { q: 3, fn: 'A', text: "The place I want to talk about is a small lakeside bench on the edge of my town, which I discovered by accident about three years ago.", chunk: "small lakeside bench", focus: "content-word stress" },
      { q: 3, fn: 'R', text: "I had been feeling overwhelmed by work deadlines at the time, so stumbling across somewhere so still felt like finding a hidden room in a busy house.", chunk: "stumbling across somewhere so still", focus: "linking" },
      { q: 3, fn: 'E', text: "Whenever I go there, I usually bring a flask of tea and a paperback, and I sit facing the water while the ducks drift slowly past.", chunk: "flask of tea and a paperback", focus: "list intonation" },
      { q: 3, fn: 'E', text: "In autumn the trees along the shore turn gold and orange, and the reflection on the surface makes the whole scene look like a painting.", chunk: "turn gold and orange", focus: "collocation stress" },
      { q: 3, fn: 'E', text: "The only sounds are birdsong and the occasional rustle of leaves, which is a remarkable contrast to the traffic and sirens I hear all day.", chunk: "birdsong and the occasional rustle", focus: "chunking and pausing" },
      { q: 3, fn: 'W', text: "It is not a famous spot and the path can be muddy, but perhaps that is exactly why it has stayed so peaceful.", chunk: "stayed so peaceful", focus: "contrast intonation" },
      { q: 4, fn: 'A', text: "I would say shared spaces matter because they give people a natural reason to meet, and without them neighbours may never talk to one another at all.", chunk: "a natural reason to meet", focus: "linking" },
      { q: 4, fn: 'R', text: "Parks, squares and libraries are open to everyone regardless of income, so they help reduce the sense of division that often builds up in large cities.", chunk: "regardless of income", focus: "list intonation" },
      { q: 4, fn: 'E', text: "When my district turned an empty car park into a weekend market, strangers started chatting at the stalls and several local businesses were launched from there.", chunk: "empty car park", focus: "collocation stress" },
      { q: 4, fn: 'W', text: "However, public spaces need regular funding and care, otherwise they can quickly become neglected and even unsafe, which would defeat the whole purpose.", chunk: "regular funding and care", focus: "chunking and pausing" },
      { q: 5, fn: 'A', text: "On the whole, I think they should, particularly in crowded city centres, where wide roads often take up space that people could use far more productively.", chunk: "crowded city centres", focus: "content-word stress" },
      { q: 5, fn: 'R', text: "Walking is healthier, cleaner and cheaper than driving, and streets designed for pedestrians tend to attract more shoppers, which in turn supports local shops.", chunk: "healthier, cleaner and cheaper", focus: "list intonation" },
      { q: 5, fn: 'E', text: "Several European cities have closed central streets to traffic on weekends, and shop owners there report that footfall has risen while noise and pollution have fallen.", chunk: "closed central streets to traffic", focus: "weak forms" },
      { q: 5, fn: 'W', text: "Naturally, delivery drivers and people with limited mobility must still be able to reach the centre, so any plan would need flexible exceptions.", chunk: "people with limited mobility", focus: "list intonation" },
    ]
  },
  {
    questions: [
      { part: 1, seedId: "p1-reading-3", topic: "Reading", question: "Do you prefer reading on paper or on a screen?" },
      { part: 1, seedId: "p1-friends-1", topic: "Friends", question: "What qualities do you value most in a friend?" },
      { part: 1, seedId: "p1-weather-3", topic: "Weather", question: "Does the weather affect the activities you choose?" },
      { part: 2, seedId: "p2-journey", topic: "Journey", question: "Describe a journey that did not go exactly as planned." },
      { part: 3, seedId: "p3-transport-1", topic: "Transport", question: "What would persuade more people to use public transport regularly?" },
      { part: 3, seedId: "p3-tourism-1", topic: "Tourism", question: "How can popular destinations benefit from visitors without harming local life?" },
    ],
    rows: [
      { q: 0, fn: 'A', text: "I definitely prefer paper, because turning real pages helps me focus, whereas a screen always tempts me to check messages or open another tab.", chunk: "turning real pages", focus: "contrast intonation" },
      { q: 0, fn: 'R', text: "Another reason is that I remember where things are on a printed page, so I can flip back to a favourite passage much more quickly.", chunk: "flip back to a favourite passage", focus: "content-word stress" },
      { q: 1, fn: 'A', text: "Above all, I value honesty in a friend, meaning someone who will tell me the truth kindly even when it is not what I want to hear.", chunk: "tell me the truth kindly", focus: "linking" },
      { q: 1, fn: 'R', text: "Over the years I have found that friends who are reliable and open stay close for decades, whereas shared hobbies alone rarely hold a friendship together.", chunk: "reliable and open", focus: "contrast intonation" },
      { q: 2, fn: 'A', text: "It certainly does, because on dry, bright days I tend to go running or meet friends outdoors, but when it pours I stay in and read.", chunk: "when it pours I stay in", focus: "contrast intonation" },
      { q: 2, fn: 'R', text: "Having grown up somewhere with long winters, I have learned to plan flexible weekends, so a rainy forecast simply sends me towards museums, cafés or the cinema.", chunk: "plan flexible weekends", focus: "chunking and pausing" },
      { q: 3, fn: 'A', text: "I would like to describe a train journey to the coast two summers ago, which was supposed to take three hours but ended up lasting nearly eight.", chunk: "supposed to take three hours", focus: "contrast intonation" },
      { q: 3, fn: 'R', text: "A signalling fault had stopped all services further up the line, so our train waited in an open field for almost two hours without any announcement.", chunk: "waited in an open field", focus: "linking" },
      { q: 3, fn: 'E', text: "Eventually we were asked to leave the train, and a rescue bus drove us along winding country roads to a small town I had never heard of.", chunk: "winding country roads", focus: "weak forms" },
      { q: 3, fn: 'E', text: "While we queued for tea in a tiny station café, a retired couple shared their sandwiches with us and we ended up chatting like old friends.", chunk: "shared their sandwiches with us", focus: "collocation stress" },
      { q: 3, fn: 'E', text: "By the time we reached the seaside it was dark, so we simply walked along the empty beach and watched the lights of the fishing boats.", chunk: "walked along the empty beach", focus: "chunking and pausing" },
      { q: 3, fn: 'W', text: "It was frustrating at the time, yet in hindsight the delay gave me one of my favourite travel memories, which no perfect timetable could have produced.", chunk: "in hindsight the delay", focus: "contrast intonation" },
      { q: 4, fn: 'A', text: "I believe reliability matters most, since people will only leave their cars at home if buses and trains arrive on time and run frequently.", chunk: "reliability matters most", focus: "linking" },
      { q: 4, fn: 'R', text: "Fares and comfort also play a part, because commuters compare the total cost and convenience of each option before deciding how to travel each morning.", chunk: "total cost and convenience", focus: "weak forms" },
      { q: 4, fn: 'E', text: "If a city introduced a single smart card covering buses, trams and bikes, passengers could change between them effortlessly and might feel far more inclined to switch.", chunk: "single smart card covering buses", focus: "list intonation" },
      { q: 4, fn: 'W', text: "Even so, rural areas will always be harder to serve, so public transport alone is unlikely to replace private cars everywhere.", chunk: "always be harder to serve", focus: "chunking and pausing" },
      { q: 5, fn: 'A', text: "In my opinion, the key is to manage visitor numbers carefully, so that tourism supports the economy without overwhelming the people who actually live there.", chunk: "manage visitor numbers carefully", focus: "content-word stress" },
      { q: 5, fn: 'R', text: "Limits on daily entries, higher fees in peak season and promotion of quieter districts can spread the benefits more evenly across the whole area.", chunk: "spread the benefits more evenly", focus: "linking" },
      { q: 5, fn: 'E', text: "Some island communities have introduced tourist taxes that are reinvested in clean beaches and local housing, and residents there generally feel the system is more balanced.", chunk: "reinvested in clean beaches", focus: "weak forms" },
      { q: 5, fn: 'W', text: "Of course, businesses that depend on crowds may object to restrictions, so authorities would have to explain the long-term gains clearly and listen to complaints.", chunk: "businesses that depend on crowds", focus: "collocation stress" },
    ]
  },
  {
    questions: [
      { part: 1, seedId: "p1-work-study-1", topic: "Work or study", question: "What part of your work or studies do you find most interesting?" },
      { part: 1, seedId: "p1-shopping-3", topic: "Shopping", question: "Do you prefer shopping in small shops or large stores?" },
      { part: 1, seedId: "p1-exercise-3", topic: "Exercise", question: "Would you be more active if you had extra free time?" },
      { part: 2, seedId: "p2-skill", topic: "New skill", question: "Describe a practical skill you learned through repeated practice." },
      { part: 3, seedId: "p3-work-1", topic: "Work", question: "How have expectations about work-life balance changed?" },
      { part: 3, seedId: "p3-consumption-1", topic: "Consumer choices", question: "What influences people to repair products rather than replace them?" },
    ],
    rows: [
      { q: 0, fn: 'A', text: "The part of my job I find most interesting is analysing customer feedback, because every comment hides a small story about how real people use our products.", chunk: "analysing customer feedback", focus: "chunking and pausing" },
      { q: 0, fn: 'R', text: "I enjoy spotting patterns that nobody else has noticed, and it is rewarding when a suggestion I make leads to an actual improvement for users.", chunk: "spotting patterns that nobody else has noticed", focus: "content-word stress" },
      { q: 1, fn: 'A', text: "I would rather shop in small independent stores, since the owners usually know their products well and are happy to offer honest advice.", chunk: "small independent stores", focus: "linking" },
      { q: 1, fn: 'R', text: "Large supermarkets are certainly convenient, but I find them tiring and impersonal, whereas a neighbourhood shop feels relaxed and gives me a reason to chat.", chunk: "tiring and impersonal", focus: "contrast intonation" },
      { q: 2, fn: 'A', text: "I think I would, because at the moment my exercise depends on whatever energy is left after work, and that is rarely enough for a proper session.", chunk: "enough for a proper session", focus: "list intonation" },
      { q: 2, fn: 'R', text: "With another free hour each day, I would probably join a swimming club, as having a fixed time and other people would keep me motivated.", chunk: "join a swimming club", focus: "chunking and pausing" },
      { q: 3, fn: 'A', text: "The skill I want to describe is making bread from scratch, which I started learning about four years ago during a particularly quiet winter.", chunk: "making bread from scratch", focus: "content-word stress" },
      { q: 3, fn: 'R', text: "I had bought bread every week without ever wondering how it was made, but one evening a friend's homemade loaf made me determined to try it myself.", chunk: "determined to try it myself", focus: "contrast intonation" },
      { q: 3, fn: 'E', text: "My first attempts were embarrassing, because the dough was either too sticky to handle or so dense that it could have been used as a doorstop.", chunk: "too sticky to handle", focus: "weak forms" },
      { q: 3, fn: 'E', text: "I used to follow recipes word for word, but gradually I learned to judge the dough by touch and by how it smelled while it rose.", chunk: "judge the dough by touch", focus: "contrast intonation" },
      { q: 3, fn: 'E', text: "After roughly fifty loaves, I finally baked one with a crisp crust and an airy centre, and my whole family asked for a second slice.", chunk: "crisp crust and an airy centre", focus: "list intonation" },
      { q: 3, fn: 'W', text: "What I value most is not the bread itself but the patience that repeated practice demands, which has spilled over into other areas of my life.", chunk: "the patience that repeated practice demands", focus: "contrast intonation" },
      { q: 4, fn: 'A', text: "These days people expect much more flexibility than previous generations did, and many employees would now choose a manageable schedule over a slightly higher salary.", chunk: "much more flexibility", focus: "linking" },
      { q: 4, fn: 'R', text: "This shift has been driven partly by technology, which allows many tasks to be done from home, and partly by growing awareness of burnout and mental health.", chunk: "growing awareness of burnout", focus: "list intonation" },
      { q: 4, fn: 'E', text: "A number of companies have trialled four-day weeks recently, and several reported that productivity stayed stable while staff took fewer sick days and left more satisfied.", chunk: "trialled four-day weeks", focus: "collocation stress" },
      { q: 4, fn: 'W', text: "Nevertheless, flexibility can blur boundaries, because workers who are always reachable may find it harder to switch off, so clear rules are important.", chunk: "harder to switch off", focus: "chunking and pausing" },
      { q: 5, fn: 'A', text: "I think cost is the biggest factor, since people will only bother repairing something if it is clearly cheaper and quicker than buying a brand-new one.", chunk: "clearly cheaper and quicker", focus: "content-word stress" },
      { q: 5, fn: 'R', text: "Attitudes matter as well, because those who feel an emotional attachment to an item, or who worry about waste, are far more willing to give it a second life.", chunk: "give it a second life", focus: "linking" },
      { q: 5, fn: 'E', text: "Repair cafés, where volunteers help neighbours mend toasters and bicycles for free, have shown that many people are keen to fix things when support is available.", chunk: "mend toasters and bicycles", focus: "weak forms" },
      { q: 5, fn: 'W', text: "Unfortunately, modern devices are often sealed shut or need specialised parts, which makes repair far less practical than it was for my grandparents' generation.", chunk: "sealed shut or need specialised parts", focus: "collocation stress" },
    ]
  },
  {
    questions: [
      { part: 1, seedId: "p1-hometown-1", topic: "Hometown", question: "What is the most distinctive thing about your hometown?" },
      { part: 1, seedId: "p1-photos-3", topic: "Photography", question: "Do you prefer taking photos or looking at them later?" },
      { part: 1, seedId: "p1-celebrations-3", topic: "Celebrations", question: "Do you prefer large celebrations or small gatherings?" },
      { part: 2, seedId: "p2-tradition", topic: "Tradition", question: "Describe a tradition that people in your family or community value." },
      { part: 3, seedId: "p3-culture-1", topic: "Culture", question: "Why do some traditions remain important while others gradually disappear?" },
      { part: 3, seedId: "p3-culture-2", topic: "Culture", question: "How can communities welcome new influences without losing local identity?" },
    ],
    rows: [
      { q: 0, fn: 'A', text: "The most distinctive thing about my hometown is its old stone bridge, which has stood over the river for centuries and appears on almost every postcard.", chunk: "old stone bridge", focus: "chunking and pausing" },
      { q: 0, fn: 'R', text: "It matters to residents because the whole town gathers there for festivals, so the bridge has become a symbol of shared memories rather than just a crossing.", chunk: "symbol of shared memories", focus: "content-word stress" },
      { q: 1, fn: 'A', text: "To be honest, I enjoy looking at photos later more than taking them, because browsing old pictures takes me back to moments I might otherwise forget.", chunk: "browsing old pictures", focus: "linking" },
      { q: 1, fn: 'R', text: "When I am busy photographing everything, I feel as if I am watching an event through a screen, so these days I take only a few carefully chosen shots.", chunk: "a few carefully chosen shots", focus: "weak forms" },
      { q: 2, fn: 'A', text: "Personally, I favour small gatherings, ideally a dozen close friends around a table, since that way everyone can actually talk and nobody feels lost in the crowd.", chunk: "favour small gatherings", focus: "collocation stress" },
      { q: 2, fn: 'R', text: "Big parties can be exciting, but they usually leave me exhausted, whereas an intimate dinner gives me the chance to enjoy every conversation properly.", chunk: "enjoy every conversation properly", focus: "contrast intonation" },
      { q: 3, fn: 'A', text: "I would like to describe our family tradition of cooking a huge pot of soup together on the first cold evening of every winter.", chunk: "huge pot of soup", focus: "content-word stress" },
      { q: 3, fn: 'R', text: "It began with my grandmother, who believed that sharing warm food was the best way to welcome the cold season and bring relatives under one roof.", chunk: "bring relatives under one roof", focus: "linking" },
      { q: 3, fn: 'E', text: "Everybody has a task: my cousins chop the vegetables, my father stirs the pot, and the younger children are in charge of setting the table.", chunk: "chop the vegetables", focus: "list intonation" },
      { q: 3, fn: 'E', text: "While the soup simmers, we usually listen to my grandmother's old stories about her village, and some of them I have heard so often that I can recite them.", chunk: "old stories about her village", focus: "list intonation" },
      { q: 3, fn: 'E', text: "Last year my sister, who now lives abroad, joined us by video call and cooked the same recipe in her kitchen, which made everybody smile.", chunk: "joined us by video call", focus: "chunking and pausing" },
      { q: 3, fn: 'W', text: "The tradition has survived because it is simple and flexible, and I hope that one day I can pass it on to my own children.", chunk: "pass it on to my own children", focus: "content-word stress" },
      { q: 4, fn: 'A', text: "In my view, traditions survive when they still serve a purpose for people, whether that is bringing families together or expressing a shared identity.", chunk: "serve a purpose for people", focus: "linking" },
      { q: 4, fn: 'R', text: "Those that require a lot of time, money or special knowledge are harder to maintain, so they tend to fade when daily life becomes busier.", chunk: "harder to maintain", focus: "weak forms" },
      { q: 4, fn: 'E', text: "The custom of writing letters by hand has largely vanished because messaging is quicker, whereas festivals with food and music continue to attract every generation.", chunk: "festivals with food and music", focus: "contrast intonation" },
      { q: 4, fn: 'W', text: "Having said that, a tradition that seems to be disappearing can be revived if young people find a fresh and meaningful way to take part.", chunk: "find a fresh and meaningful way", focus: "chunking and pausing" },
      { q: 5, fn: 'A', text: "I think the secret is to treat new influences as additions rather than replacements, so that residents keep their own customs while remaining open to fresh ideas.", chunk: "additions rather than replacements", focus: "content-word stress" },
      { q: 5, fn: 'R', text: "When local people take part in decisions about festivals and public spaces, they feel ownership of their culture and are less anxious about change.", chunk: "feel ownership of their culture", focus: "linking" },
      { q: 5, fn: 'E', text: "In some coastal towns, immigrant chefs now cook traditional local fish dishes with new spices, and residents say the result has strengthened rather than weakened the town's reputation.", chunk: "cook traditional local fish dishes", focus: "list intonation" },
      { q: 5, fn: 'W', text: "Of course, there will always be disagreements about how fast change should happen, so patient dialogue is more useful than rigid rules.", chunk: "patient dialogue is more useful", focus: "collocation stress" },
    ]
  },
];

export const IELTS_SHADOWING_STARTER_SET_COUNT = IELTS_SHADOWING_STARTER_DATA.length;

/** Returns fresh copies so callers can attach translations without mutating the bank. */
export function getInitialIeltsShadowingSets(): ShadowingSentence[][] {
  return IELTS_SHADOWING_STARTER_DATA.map((set, setIndex) => set.rows.map((row, rowIndex) => {
    const question = set.questions[row.q];
    return {
      id: `builtin-en-ielts-set-${setIndex + 1}-${rowIndex + 1}`,
      difficulty: 'ielts' as const,
      topic: question.topic,
      text: row.text,
      phoneticFocus: row.focus,
      expectedTotalDurationMs: Math.max(1800, Math.round(countShadowingLanguageUnits(row.text, 'en') * 430)),
      part: question.part,
      question: question.question,
      answerFunction: row.fn,
      chunk: row.chunk,
      seedId: question.seedId
    };
  }));
}
