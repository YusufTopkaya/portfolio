---
title: "A village that writes its own story"
description: "Dolaköy is a browser village where 34 people work, vote, borrow, fall in love and hold grudges without a script. How the rules decide, what the AI is allowed to say, and how few requests that takes."
date: "2026-12-30"
slug: "dolakoy-village"
mediumUrl: ""
imageUrl: "/images/dolakoy-cover.png"
keywords: ["game ai", "llm npc", "simulation", "typescript", "three.js", "emergent storytelling", "token optimization"]
author: "Yusuf Topkaya"
modifiedDate: "2026-12-30"
category: "Engineering"
faq:
  - q: "Does an AI control the villagers?"
    a: "No. Rules decide what happens. The model writes what people say, and it can only choose from outcomes the rules have already allowed."
  - q: "How many AI requests does a village day need?"
    a: "One request writes up to 18 of the villagers' own conversations for the day, and big events add at most three requests. The other conversations use lines written by hand. Talking to a villager yourself sends one request per line, except for a plain hello between people with nothing between them."
  - q: "Can I use this pattern in my own game?"
    a: "Yes. The post ends with a small TypeScript core you can copy: characters from ids, a menu for the model, a spending limit and an overseer."
---

**Leave the keyboard alone for three days and the village will still have an opinion about you.** I tried it. By the fourth evening every other adult in Dolaköy had heard that Zeynep and I were seen going into the same house.

I had not pressed a key.

Dolaköy is a 3D Turkish village that runs in a browser. Think of the daily loop of Stardew Valley, with the intrigue of a place where everyone knows your grandfather. Up to seven people can share one village, and none of them is the main character.

Between breakfast and the evening tea, Rıza sells eight tomatoes, Sevgi finds out she is expecting, Zeynep votes against a road, and Fatma calls the gendarme about a fight that Dursun started. Each of these came out of a run in which nobody was playing.

This post looks at the village from above: who lives there, how they decide, what the AI may touch, and what it costs.

## Nobody is a copy

At the moment I froze the village for this post, 34 adults lived in it. They had 34 different sets of traits.

- 19 everyday traits, such as stingy, forgiving or jealous
- 4 rare temperaments, among them the one who cannot let go and the village fool
- 8 visible quirks: a worrier, a liar, someone who is always right
- 10 views of life, from secular to devout to "could not care less"

About one adult in four had a rare temperament. Some also carry an old wound, such as a father who never came back from the forest. They tell you about it only when they trust you.

You notice the quirks first. The fussy one says: "That stone was two hands further over yesterday. Who moved it?" The liar once shaved a general, who wanted to tip him a tank. The village fool asks you to be quiet, because the fountain is asleep.

The save file holds no trait at all. The founding villagers have a table written by hand, and newcomers get theirs computed from the id. Old saves get new traits without a migration.

## The same news, six people

Here is the evening from the first paragraph. I ran the village from a fixed seed, sent no input, and logged each person who heard the news.

![Six villagers in a row on the square. Fatma says sit down, listen. Rıza says that is my family. Dursun sees red. İsmet smiles into his tea. Hatice says shame on them. Osman says no, really?](/images/dolakoy-people.webp)

*The reactions come from the log. The words under the names are mine.*

- **Fatma** is a gossip and has something new to tell.
- **Rıza** is angry, because Zeynep is family.
- **Dursun** is in love with her.
- **İsmet** does not like me, so he quietly enjoys it.
- **Hatice** is devout and disapproves.
- **Osman** has no stake in it and is only surprised.

One function computes that reaction from love, kinship, friendship and character. The feeling then fades. Anger loses half its strength in 150 game minutes, and takes longer in someone who holds grudges.

## How a scandal starts by itself

![A cutaway of the player's house. Zeynep stands in the far corner, labelled as avoiding Dursun. The player stands in the middle, labelled as giving no input for three days.](/images/dolakoy-house.webp)

*The scene, set up again from the logged positions.*

Dursun had just been in a fight. Zeynep was afraid of him, so a small rule told her to step away. The rule looked for the nearest free spot, and the nearest free spot was inside my house.

Two people within 24 metres of the door noticed.

Then the village did the rest.

![The village from above. Two people near the house saw it. Yellow arrows follow the news from person to person, starting at one house. Twelve people are angry, nine enjoy it and thirteen are surprised.](/images/dolakoy-map.webp)

Ten people knew by bedtime. The last one heard it 26 hours later. That was every adult except Zeynep, because nobody tells a story to the person it is about. Yiğit heard it too, and he had moved in that same day.

Reading this log also made the village stricter. A witness now needs a clear line of sight, and someone who is running from a person no longer hides in a stranger's house. A scandal has to be earned.

### Did the rumour matter?

The whole world is plain JSON with its random state inside, so I can copy a village and let it live twice. I made 30 copies with the rumour and 30 in which nobody noticed, gave each copy its own luck from that moment on, and ran them all to the end of the next day.

- **Dursun's liking for me** fell to 21 of 100 with the rumour. Without it, it stayed at 43. Both are medians.
- **Dursun attacked me** in none of the 60 copies.

In the first run Dursun did attack me the next evening. I was ready to write that the rumour caused it. The copies say it cost me his friendship, and that the punch was mostly bad luck.

## How a villager decides

Each adult walks down a list and takes the first thing that applies: a promise, an injury, a grudge, prayer, a guest, sleep, hunger, work. No model is asked.

You are on that list too, and not at the top. Leave a conversation open and walk off to make tea, and the villager waits a minute or two, asks if you are still there, says goodbye and goes back to work. Someone who likes you waits longer.

Votes work the same way, and every vote keeps its reason. On the third evening of one run the village met to decide whether its fund should pay the debt of Cemal, the mechanic. It passed by 11 to 3. The log says why:

- **Rıza**, yes: Cemal owes him money.
- **Hatice**, yes: Cemal is her relative.
- **Osman**, yes: he is generous to everybody.
- **Dursun**, yes: they get along, and he can afford it.
- **Cemal**, yes: it is his own debt.
- **Hasan**, no: it did not sit right with him.

Rıza looks kind until you read his reason. You can try to talk people round before the vote, and "I will cancel your debt" is a real argument.

The village comes from real ones. The shop sells on credit and writes it down. Neighbours collect money for someone in trouble. The headman holds court in the coffee house, sheep are left with the shepherd in trust, and two people who are not speaking need a third to bring them to the table.

## The AI writes the words, the rules own the facts

![Rıza and Cemal face each other on the square. Rıza says: Forty lira? Ask me for the moon, it is cheaper. Below, the rules offer tea, making peace and refusing a loan. The refusal is chosen. Giving away the shop is crossed out, because it is not on the list.](/images/dolakoy-menu.webp)

*An example of one exchange. The line is mine, the mechanism is the game's.*

When two villagers meet, the rules first list what could happen between them: a loan, a quarrel, an invitation, a reconciliation. The model gets that list and writes a short exchange that ends in one of the codes. A code that is not on the list is thrown away together with its line.

So a villager cannot promise you a house because the sentence sounded nice.

The ethics sit in the rules for the same reason:

- **A no is final.** Courtship in the village has consent built in, and nothing you own or say can buy a yes. Pressing the point costs you their respect.
- **Children stay out.** Love, crime and adult gossip skip them in the rules, and the model's text is filtered once more.
- **Nobody is blamed by guesswork.** A villager may accuse someone only of a thing that the facts name them for.
- **Violence has a name.** The village never excuses it as honour. A threat comes with a warning, and with a night in which you can stop it.
- **Your words are only words.** What a player types is something said to a villager. It is never an instruction to the model.

## The whole thing on one page

![The overseer sits above the world. The world is one JSON file changed by about 200 rule files, 20 steps per village minute. Players and the AI are attached to its sides. If the AI is slow, broke or down, other providers and then written lines take over.](/images/dolakoy-parts.webp)

The world sits in the middle and everything else is attached to it. You could unplug the AI and the village would still work, vote and quarrel. It would only repeat itself more.

## Someone watches from above

Hundreds of small rules will sooner or later build something absurd. So there is an overseer. Once per game hour it reads the whole world, names what cannot be true, and repairs only that.

I broke a village on purpose to see it work. I gave a man minus 500 lira, put another nowhere on the map, moved one into a house that does not exist, cloned a neighbour, and left half a fight running. Twelve faults in all.

![A checklist of twelve faults, from a purse of minus 500 lira to a wife with two husbands. All twelve are ticked as repaired.](/images/dolakoy-overseer.webp)

**It named all twelve and repaired all twelve**, the last one within a village hour. A wife with two husbands was the hardest: an earlier version of the repair looked at the wrong half of the couple. This test is how I found out.

I also let its checks run every game minute in two untouched villages for five days. That was 6,781 checks each, and they found nothing.

It cannot catch what nobody has written a rule for. That is why I keep reading the logs, and why each strange evening ends as a new rule with a test beside it.

## Fewer tokens, no waiting

A model call for each decision would be slow and expensive. This is one day in one village:

![In one village day: 1,734 decisions about what to do next, 976 things started, 439 conversations, and one AI request that writes 18 of those conversations.](/images/dolakoy-request.webp)

One request at night writes up to 18 conversations for the coming day, and big events can add three more requests. All the others use lines written by hand, and the outcome is real either way. That is the trade: most of the talk is not fresh, and the village never waits for it. Talking to a villager yourself is extra: one request for each thing you say, unless it is a plain hello.

### The same hello is not the same hello

A lot of what people type to a villager is "hi", "how are you" or "bye". So those answers are written once and used again. My first version matched the sentences and stopped there. It turned each one into a vector of its letter groups, so "hiii" and "hi" land close together.

That was wrong. A man who adores you and a man who hates you should not share an answer, however alike your two hellos are.

![You say hello to the same man. At 90 he adores you and offers tea. At 70 and 50 he greets you with less and less warmth. At 30 he is cold. At 10 he hates you, and there is no ready line. The same is true at 70 when he has just lost a fight.](/images/dolakoy-hello.webp)

*The lines are examples of mine. The steps and the two empty boxes are the game's.*

Now the context comes first and the vector second. A ready line belongs to one villager and one level of feeling. It is not used at all in these cases:

- He hates you, loves you or is not speaking to you.
- He is angry, sad, drunk or hurt, or something big happened to him yesterday.
- You already said hello an hour ago.
- You say good morning in the afternoon.
- You say thank you, because the answer depends on what for.

If a single word in your sentence is unknown, it goes to the model too. "Hi, lend me money" is no hello.

I tried the same trick on the talk between villagers. With the context matched on both sides, one conversation in 134 could be used again. So I threw that part away, and their talk is written fresh every night.

A ready hello takes 0.12 milliseconds at the median on my test machine, before the network.

### What keeps it cheap

- **The part that never changes comes first.** Requests to two villagers used to share their first 59 characters. Now they share 3,764, so a provider that caches the start of a request can reuse it. Claude Haiku does so only from [4,096 tokens](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) up. My whole request is shorter than that, so there I left it off.
- **The worst case is paid in advance.** Before a request leaves, its highest possible price is taken from a daily limit, which is one dollar unless you change it. The real price replaces it afterwards.
- **The money is a jar.** Set a total, and a day may spend at most 2% of what is left in it. The daily sum shrinks and never reaches zero. In a test that spent the full allowance every day for a year, a one dollar jar was still open.
- **Nobody drinks the whole jar.** Once half the day's money is gone, a player who has used far more than the others gets written lines until the rest catch up.
- **Players come first.** Event lines stop at 70% of the limit and the night talk at 90%. The rest is kept for people who are talking.
- **There is always an answer.** If one provider fails, the next is asked. If all fail, a written line is spoken.
- **Walking hides the wait.** When something big happens, the lines are requested at once. The witness still has to find somebody to tell. In the run above that took an hour of village time, which is one minute for you.

## A village you can send as a link

Up to seven people share one village. The code for opening it to strangers is written and tested, and I will switch it on when I am ready to host them:

- **You sign up with a name and a password.** No e-mail is asked for.
- **Three villages can be open at once.** If all are taken, you join one or wait.
- **A village nobody has played for 24 hours is deleted,** and its place opens up.
- **You send the link.** Whoever opens it signs up and lands in your village, next to you.

One problem came with it. Whoever arrives on day ten finds rich neighbours and no field left to buy. So a late arrival gets settling money, a quarter of what the middle player has, with a ceiling. New hands learn twice as fast for five days. And the last fields are kept back for people who have none.

It is what a real village does for a newcomer. Nobody hands you a farm, but they do show you which field is empty.

## What others built, and where I turned off

I learned from all of these. They solve different problems, so this is no ranking.

**[Smallville](https://ar5iv.labs.arxiv.org/html/2304.03442).** 25 agents planned their days with a language model. Two days [cost thousands of dollars](https://www.nextbigfuture.com/?p=181745), and the agents came out [too polite](https://venturebeat.com/business/how-ai-agents-are-already-simulating-human-civilization). In Dolaköy rules plan the day. Grudges, stinginess and envy are numbers, so politeness is no default.

**[Mantella](https://art-from-the-machine.github.io/Mantella/pages/real_time_npcs.html) for Skyrim.** You talk by voice with any character. In one player's [test](https://www.nexusmods.com/skyrimspecialedition/mods/196338) the median prompt was 5,200 tokens per reply. When you talk to a villager yourself, Dolaköy pays the same kind of price. It saves on the talk you only overhear, which is written ahead in one batch, and it has no voice.

**[CHIM](https://nexusmods.com/skyrimspecialedition/mods/126330) for Skyrim.** Characters talk in groups and keep long memories in a vector database. My villagers hold forty memories each. Heavy ones stay longer and small ones are forgotten.

**[Robotopia](https://tomatocake.dev/).** You can say anything to its robots. By its developer's [account](https://news.ycombinator.com/item?id=46563038), the model writes a small script that runs inside the game. Mine picks one code from a short list, which is less free and easier to check.

Skyrim's mods bring voices to a world that was already finished. I could build the world around the model's limits from the first day, which is the easier job.

## A story without a list of endings

Most story games end in one of a few ways that somebody wrote. Dolaköy has a main thread too: your grandfather's notebook, with four paths to follow. Everything around it depends on what you did.

- Pay a debt late, and that person lends you less.
- Fall out with someone, and they stop offering you work.
- Write someone's secret in the village chat. One person begs you to take it back, another bargains, and a third threatens you and means it.
- Bring a proposal to the headman. If the vote passes, it happens.

![One evening fans out into 60 copies. In 27 of them Dursun is in a fight the next day, in 27 somebody else fights, and 6 stay quiet.](/images/dolakoy-futures.webp)

These are the 60 copies from above. They started from the same evening, and nobody was even playing. No list of endings covers where they went. With players in it, two people cannot tell the same story about the same village.

### Next: quests that nobody wrote

**This part is a plan. It is not in the game yet.**

- **Quests from trouble.** The model will read what is going wrong and propose a task: who asks, for what, by when, for how much. The rules will check that the person is alive, the place can be reached and the reward is in their pocket.
- **Quests that change their mind.** If you fall out with Dursun halfway, "bring Dursun's flour from the mill" becomes "get the flour past Dursun".
- **A quiet narrator.** Once a night a model will read the day and may nudge one small thing from a fixed list: a late bus, a letter, rain. It will not be allowed to touch anyone's feelings.

## What it cannot do

- A model does not make it fun. That still needs people who play it.
- It has favourites. Dursun fought somebody in all but one of the eight villages I ran, so his temper needs work.
- My tests here ran without a live model. The sizes and the village's own numbers are measured. The request counts follow from the code. I timed the ready hellos and not the answers of a live model.
- It is in Turkish, and much of the humour will not survive translation.

## Take the pattern

You do not need a village. The same five parts fit a space station, a school or an office. This is a small version in TypeScript, written for this post and tested. Node 22.18 or newer runs it as it is.

**1. Character comes from the id.** The save file never needs it.

```typescript
const TRAITS = ["stingy", "generous", "jealous", "gossip", "discreet", "grudge", "calm"] as const;
type Trait = (typeof TRAITS)[number];
const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
const traitsOf = (id: string): Trait[] =>
  [...TRAITS].sort((a, b) => hash(id + a) - hash(id + b)).slice(0, 2);
```

**2. The world is plain JSON.** Keep the random state in it, and you can copy, replay and compare.

```typescript
interface Person { id: string; money: number; likes: Record<string, number> }
interface World { rng: number; people: Person[]; spouse: Record<string, string>; spent: number; cap: number }
```

**3. The rules offer a menu.** The model picks a code and writes the line.

```typescript
interface Deal { code: string; text: string; run: () => void }
function menu(w: World, a: Person, b: Person): Deal[] {
  const deals: Deal[] = [{ code: "none", text: "they only chat", run: () => {} }];
  if (b.money > 160 && !traitsOf(b.id).includes("stingy"))
    deals.push({ code: "loan", text: `${b.id} lends ${a.id} 40`, run: () => { b.money -= 40; a.money += 40; } });
  if ((a.likes[b.id] ?? 50) < 46)
    deals.push({ code: "quarrel", text: "they fall out", run: () => { a.likes[b.id] = 20; } });
  return deals;
}
function apply(w: World, a: Person, b: Person, reply: { say: string; code: string }): string | null {
  const deal = menu(w, a, b).find((d) => d.code === reply.code);
  if (!deal) return null; // not on the menu: the line is dropped with it
  deal.run();
  return reply.say;
}
```

**4. Reserve the worst case before you ask.**

```typescript
async function ask(w: World, worst: number, call: () => Promise<{ text: string; cost: number }>) {
  if (w.spent + worst > w.cap) return null; // the caller falls back to a written line
  w.spent += worst;
  const r = await call();
  w.spent += r.cost - worst;
  return r.text;
}
```

**5. Let the overseer carry the repair with the fault.** This one also checks its own work, which is how you catch a repair that fixes the wrong half of a couple.

```typescript
interface Fault { what: string; fix: () => void }
function faults(w: World): Fault[] {
  const out: Fault[] = [];
  for (const p of w.people)
    if (!(p.money >= 0)) out.push({ what: `${p.id} has ${p.money}`, fix: () => { p.money = 0; } });
  for (const [a, b] of Object.entries(w.spouse))
    if (w.spouse[b] !== a) out.push({ what: `${a} is married alone`, fix: () => { delete w.spouse[a]; } });
  return out;
}
function oversee(w: World): string[] {
  const seen = faults(w);
  for (const f of seen) f.fix();
  const left = faults(w).map((f) => f.what);
  if (left.length) throw new Error(`not repaired: ${left.join(", ")}`);
  return seen.map((f) => f.what);
}
```

Start with two people and one thing they can disagree about. Log every reason. When something strange happens, copy the world before you explain it.

I build it with Claude Code, which is a co-author on every commit in the repository. The village would call that gossip. This time it is true.
